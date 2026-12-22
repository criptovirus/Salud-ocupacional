import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Chart, registerables } from 'chart.js';
import { EditableText } from './EditableText';
import { SegmentedTabs } from './SegmentedTabs';
import {
  AlarmClock,
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  Bell,
  BellPlus,
  Briefcase,
  BriefcaseMedical,
  CalendarClock,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronRight,
  ChevronsDown,
  ChevronsUp,
  Clock,
  Cpu,
  Download,
  ExternalLink,
  EyeOff,
  FileJson,
  FileSpreadsheet,
  FolderKanban,
  FolderPlus,
  GraduationCap,
  HeartPulse,
  Layers,
  ListTodo,
  Lock,
  Package,
  Pencil,
  PieChart,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  Square,
  Stethoscope,
  StickyNote,
  Syringe,
  Target,
  Trash2,
  TrendingUp,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  Volume2,
  Wallet,
  X,
} from 'lucide-react';
import {
  type AppTab,
  type BotiquinInspection,
  type InventoryItem,
  type PendActivity,
  type PendColor,
  type PendPriority,
  type PendQuickNote,
  type PendResponsible,
  type PendSection,
  type PendSubsection,
  type PriorityWorkerRecord,
  type TeamMemberDirectoryItem,
  type UserAccount,
  type VaccineCatalogItem,
  type VaccineWorkerRecord,
  type WorkerProfile,
} from '../types/sso';
import {
  buildDefaultPendSections,
  normalizePendQuickNote,
  normalizePendSection,
} from '../utils/clinicalCloudSync';
import {
  buildClinicalReminders,
  buildRetiredPersonnelLookup,
  DISMISSED_REMINDERS_EVENT,
  DISMISSED_REMINDERS_STORAGE_KEY,
  dismissReminderKey,
  dismissReminderKeys,
  restoreAllDismissedReminders,
  restoreReminderKey,
  type ClinicalReminderItem,
} from '../utils/clinicalReminders';
import { AlertsShareModal } from './AlertsShareModal';

Chart.register(...registerables);

const BUBBLE_TOP_KEY = 'progresohub_notes_bubble_top_v1';

type PendFilter =
  | 'all'
  | 'mine'
  | 'inprogress'
  | 'pending'
  | 'upcoming'
  | 'overdue'
  | 'completed';

type ClinicalFilter =
  | 'all'
  | 'cita-medica'
  | 'vacuna'
  | 'unstarted'
  | 'emo'
  | 'botiquin'
  | 'inventario'
  | 'recommendations'
  | 'urgent'
  | 'dismissed';

function normalizePersonKey(raw?: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

function isUserInResponsibles(
  responsibles: PendResponsible[] | undefined,
  user: UserAccount
): boolean {
  if (!responsibles || responsibles.length === 0) return false;
  const userEmail = (user.email || '').trim().toLowerCase();
  const userNameNorm = normalizePersonKey(user.fullName);
  const userHandleNorm = normalizePersonKey(user.username);

  return responsibles.some((r) => {
    if (r.uid && user.uid && r.uid.trim() === user.uid.trim()) return true;
    if (r.email && userEmail && r.email.trim().toLowerCase() === userEmail) {
      return true;
    }
    const respNameNorm = normalizePersonKey(r.name);
    if (!respNameNorm) return false;
    if (userNameNorm && respNameNorm === userNameNorm) return true;
    if (userHandleNorm && respNameNorm === userHandleNorm) return true;
    if (userEmail && respNameNorm === userEmail) return true;
    return false;
  });
}

interface PendingTasksViewProps {
  sections: PendSection[];
  quickNotes: PendQuickNote[];
  priorityWorkers: PriorityWorkerRecord[];
  immunizationWorkers: VaccineWorkerRecord[];
  sharedWorkers?: WorkerProfile[];
  botiquinInspections?: BotiquinInspection[];
  inventoryItems?: InventoryItem[];
  vaccineScheme?: VaccineCatalogItem[];
  currentUser: UserAccount;
  teamUsers: TeamMemberDirectoryItem[];
  canEdit: boolean;
  isDark: boolean;
  onSaveSections: (next: PendSection[]) => Promise<void> | void;
  onSaveQuickNotes: (next: PendQuickNote[]) => Promise<void> | void;
  onSyncBotiquinesSection?: () => void;
  onNavigateTab: (
    tab: AppTab,
    workerTarget?: {
      workerId?: string;
      cedula?: string;
      workerName?: string;
    }
  ) => void;
  onRequestConfirm: (
    title: string,
    message: string,
    onConfirm: () => void,
    confirmLabel?: string
  ) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const COLOR_MAP: Record<
  PendColor,
  {
    bg: string;
    border: string;
    text: string;
    badge: string;
    hex: string;
  }
> = {
  blue: {
    bg: 'bg-blue-50 dark:bg-blue-950/30',
    border: 'border-blue-200 dark:border-blue-900',
    text: 'text-blue-600 dark:text-blue-400',
    badge: 'bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300',
    hex: '#2563eb',
  },
  emerald: {
    bg: 'bg-emerald-50 dark:bg-emerald-950/30',
    border: 'border-emerald-200 dark:border-emerald-900',
    text: 'text-emerald-600 dark:text-emerald-400',
    badge:
      'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300',
    hex: '#10b981',
  },
  indigo: {
    bg: 'bg-indigo-50 dark:bg-indigo-950/30',
    border: 'border-indigo-200 dark:border-indigo-900',
    text: 'text-indigo-600 dark:text-indigo-400',
    badge:
      'bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300',
    hex: '#4f46e5',
  },
  amber: {
    bg: 'bg-amber-50 dark:bg-amber-950/30',
    border: 'border-amber-200 dark:border-amber-900',
    text: 'text-amber-600 dark:text-amber-400',
    badge:
      'bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300',
    hex: '#f59e0b',
  },
  rose: {
    bg: 'bg-rose-50 dark:bg-rose-950/30',
    border: 'border-rose-200 dark:border-rose-900',
    text: 'text-rose-600 dark:text-rose-400',
    badge: 'bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-300',
    hex: '#e11d48',
  },
  purple: {
    bg: 'bg-purple-50 dark:bg-purple-950/30',
    border: 'border-purple-200 dark:border-purple-900',
    text: 'text-purple-600 dark:text-purple-400',
    badge:
      'bg-purple-100 dark:bg-purple-900/60 text-purple-700 dark:text-purple-300',
    hex: '#9333ea',
  },
  cyan: {
    bg: 'bg-cyan-50 dark:bg-cyan-950/30',
    border: 'border-cyan-200 dark:border-cyan-900',
    text: 'text-cyan-600 dark:text-cyan-400',
    badge: 'bg-cyan-100 dark:bg-cyan-900/60 text-cyan-700 dark:text-cyan-300',
    hex: '#0891b2',
  },
};

const PRIORITY_BADGES: Record<PendPriority, string> = {
  Baja: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  Media: 'bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300',
  Alta: 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300',
  Crítica:
    'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300 font-bold',
};

function renderSectionIcon(iconName: string, className = 'w-5 h-5') {
  switch (iconName) {
    case 'briefcase':
      return <Briefcase className={className} />;
    case 'shield-check':
      return <ShieldCheck className={className} />;
    case 'graduation-cap':
      return <GraduationCap className={className} />;
    case 'wallet':
      return <Wallet className={className} />;
    case 'cpu':
      return <Cpu className={className} />;
    case 'heart-pulse':
      return <HeartPulse className={className} />;
    case 'briefcase-medical':
      return <BriefcaseMedical className={className} />;
    case 'target':
      return <Target className={className} />;
    case 'folder-kanban':
    default:
      return <FolderKanban className={className} />;
  }
}

function uid(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function getSubProgress(sub: PendSubsection): number {
  if (!sub.activities || sub.activities.length === 0) return 0;
  const sum = sub.activities.reduce((acc, a) => acc + Number(a.progress || 0), 0);
  return Math.round(sum / sub.activities.length);
}

function getSecProgress(sec: PendSection): number {
  if (!sec.subsections || sec.subsections.length === 0) return 0;
  const activeSubs = sec.subsections.filter(
    (s) => s.activities && s.activities.length > 0
  );
  if (activeSubs.length === 0) return 0;
  const sum = activeSubs.reduce((acc, s) => acc + getSubProgress(s), 0);
  return Math.round(sum / activeSubs.length);
}

function getGlobalProgress(sections: PendSection[]): number {
  const activeSecs = sections.filter(
    (sec) =>
      sec.subsections &&
      sec.subsections.some((s) => s.activities && s.activities.length > 0)
  );
  if (activeSecs.length === 0) return 0;
  const sum = activeSecs.reduce((acc, sec) => acc + getSecProgress(sec), 0);
  return Math.round(sum / activeSecs.length);
}

function getProgressBarColor(pct: number): string {
  if (pct < 30) return 'bg-rose-500';
  if (pct < 80) return 'bg-amber-500';
  return 'bg-emerald-500';
}

function getProgressTextColor(pct: number): string {
  if (pct < 30) return 'text-rose-600 dark:text-rose-400';
  if (pct < 80) return 'text-amber-600 dark:text-amber-400';
  return 'text-emerald-600 dark:text-emerald-400';
}

function getActivityStatusInfo(act: PendActivity) {
  const pct = Number(act.progress || 0);
  const now = new Date();
  let isOverdue = false;
  let isUpcoming = false;
  let timeLabel = 'Sin fecha límite';

  if (act.dueDate) {
    const due = new Date(act.dueDate);
    if (!Number.isNaN(due.getTime())) {
      const diffMs = due.getTime() - now.getTime();
      const diffHours = diffMs / 3600000;
      const dateFormatted = due.toLocaleString('es-ES', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });

      if (pct < 100 && diffMs < 0) {
        isOverdue = true;
        const hrsAgo = Math.abs(Math.round(diffHours));
        timeLabel =
          hrsAgo < 24
            ? `Venció hace ${hrsAgo}h (${dateFormatted})`
            : `Vencida (${dateFormatted})`;
      } else if (pct < 100 && diffHours <= 24) {
        isUpcoming = true;
        const hrsLeft = Math.max(1, Math.round(diffHours));
        timeLabel = `Vence en ${hrsLeft}h (${dateFormatted})`;
      } else {
        timeLabel = dateFormatted;
      }
    }
  }

  let state: 'pending' | 'completed' | 'overdue' | 'inprogress' = 'pending';
  let stateText = 'Pendiente';
  if (pct >= 100) {
    state = 'completed';
    stateText = 'Completada';
  } else if (isOverdue) {
    state = 'overdue';
    stateText = 'Vencida';
  } else if (pct > 0) {
    state = 'inprogress';
    stateText = 'En Progreso';
  }

  return { pct, isOverdue, isUpcoming, state, stateText, timeLabel };
}

function getQuickNoteAlarmInfo(note: PendQuickNote) {
  if (!note.alarmDate) {
    return {
      hasAlarm: false,
      isTriggered: false,
      isUpcoming: false,
      label: '',
    };
  }
  const target = new Date(note.alarmDate);
  if (Number.isNaN(target.getTime())) {
    return {
      hasAlarm: false,
      isTriggered: false,
      isUpcoming: false,
      label: '',
    };
  }
  const now = new Date();
  const diffMs = target.getTime() - now.getTime();
  const diffMins = diffMs / 60000;
  const formatted = target.toLocaleString('es-ES', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

  if (note.done) {
    return {
      hasAlarm: true,
      isTriggered: false,
      isUpcoming: false,
      label: formatted,
    };
  }
  if (diffMs <= 0) {
    return {
      hasAlarm: true,
      isTriggered: true,
      isUpcoming: false,
      label: `Hora alcanzada (${formatted})`,
    };
  }
  if (diffMins <= 30) {
    return {
      hasAlarm: true,
      isTriggered: false,
      isUpcoming: true,
      label: `En ${Math.max(1, Math.round(diffMins))} min (${formatted})`,
    };
  }
  return {
    hasAlarm: true,
    isTriggered: false,
    isUpcoming: false,
    label: formatted,
  };
}

function playSoftChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.4);
  } catch {
    // ignore Web Audio block before user gesture
  }
}

export function PendingTasksView({
  sections,
  quickNotes,
  priorityWorkers,
  immunizationWorkers,
  sharedWorkers = [],
  botiquinInspections = [],
  inventoryItems = [],
  vaccineScheme,
  currentUser,
  teamUsers,
  canEdit,
  isDark,
  onSaveSections,
  onSaveQuickNotes,
  onSyncBotiquinesSection,
  onNavigateTab,
  onRequestConfirm,
  onNotify,
}: PendingTasksViewProps) {
  const [currentFilter, setCurrentFilter] = useState<PendFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [clinicalFilter, setClinicalFilter] = useState<ClinicalFilter>('all');
  const [clinicalSearch, setClinicalSearch] = useState('');
  const [clinicalCollapsed, setClinicalCollapsed] = useState(true);
  const [expandedSecIds, setExpandedSecIds] = useState<Record<string, boolean>>({});
  const [expandedSubKeys, setExpandedSubKeys] = useState<Record<string, boolean>>({});

  const [alertMenuOpen, setAlertMenuOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );

  // Quick notes bubble & popover
  const [notesPopoverOpen, setNotesPopoverOpen] = useState(false);
  const [newNoteText, setNewNoteText] = useState('');
  const [newNoteAlarm, setNewNoteAlarm] = useState('');
  const [newNoteUrgent, setNewNoteUrgent] = useState(false);
  const [showClinicalInDrawer, setShowClinicalInDrawer] = useState(false);
  const [highlightedNoteId, setHighlightedNoteId] = useState<string | null>(null);
  const [bubbleTop, setBubbleTop] = useState<number | null>(() => {
    try {
      const saved = localStorage.getItem(BUBBLE_TOP_KEY);
      if (saved !== null && !Number.isNaN(Number(saved))) {
        return Number(saved);
      }
    } catch {
      // ignore
    }
    return null;
  });

  // Modals
  const [sectionModalOpen, setSectionModalOpen] = useState(false);
  const [secEditId, setSecEditId] = useState<string | null>(null);
  const [secName, setSecName] = useState('');
  const [secColor, setSecColor] = useState<PendColor>('blue');
  const [secIcon, setSecIcon] = useState('folder-kanban');

  const [subModalOpen, setSubModalOpen] = useState(false);
  const [subParentSecId, setSubParentSecId] = useState<string>('');
  const [subEditId, setSubEditId] = useState<string | null>(null);
  const [subName, setSubName] = useState('');

  const [actModalOpen, setActModalOpen] = useState(false);
  const [actSecId, setActSecId] = useState('');
  const [actSubId, setActSubId] = useState('');
  const [actEditId, setActEditId] = useState<string | null>(null);
  const [actTitle, setActTitle] = useState('');
  const [actDesc, setActDesc] = useState('');
  const [actDue, setActDue] = useState('');
  const [actPriority, setActPriority] = useState<PendPriority>('Media');
  const [actProgress, setActProgress] = useState(0);
  const [actResponsibles, setActResponsibles] = useState<PendResponsible[]>([]);
  const [actOriginalResponsibles, setActOriginalResponsibles] = useState<PendResponsible[]>([]);
  const [actOriginalProgress, setActOriginalProgress] = useState(0);
  const [customRespInput, setCustomRespInput] = useState('');

  const availableTeamDirectory = useMemo(() => {
    const map = new Map<string, TeamMemberDirectoryItem>();
    teamUsers.forEach((m) => {
      const key = m.uid || m.email.toLowerCase() || normalizePersonKey(m.fullName);
      if (key) map.set(key, m);
    });
    const selfKey =
      currentUser.uid ||
      currentUser.email.toLowerCase() ||
      normalizePersonKey(currentUser.fullName);
    if (selfKey && !map.has(selfKey)) {
      map.set(selfKey, {
        uid: currentUser.uid,
        email: currentUser.email,
        username: currentUser.username,
        fullName: currentUser.fullName,
        roleLabel: currentUser.roleLabel,
      });
    }
    return Array.from(map.values()).sort((a, b) =>
      a.fullName.localeCompare(b.fullName)
    );
  }, [teamUsers, currentUser]);

  // Refs
  const sectionsChartRef = useRef<HTMLCanvasElement | null>(null);
  const statusChartRef = useRef<HTMLCanvasElement | null>(null);
  const sectionsChartInstance = useRef<Chart | null>(null);
  const statusChartInstance = useRef<Chart | null>(null);
  const alertBoxRef = useRef<HTMLDivElement | null>(null);
  const exportBoxRef = useRef<HTMLDivElement | null>(null);
  const bubbleWrapperRef = useRef<HTMLDivElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);

  const notifiedActivityIds = useRef<Set<string>>(new Set());
  const notifiedNoteIds = useRef<Set<string>>(new Set());
  const bubbleDragRef = useRef({
    isPointerDown: false,
    hasMoved: false,
    startY: 0,
    startTop: 0,
    suppressNextClick: false,
  });

  const retiredLookup = useMemo(
    () =>
      buildRetiredPersonnelLookup(
        sharedWorkers,
        priorityWorkers,
        immunizationWorkers
      ),
    [sharedWorkers, priorityWorkers, immunizationWorkers]
  );

  // Recordatorios unificados en tiempo real: Citas, Vacunas, EMO, Botiquines e Inventario (sin certificados alto riesgo)
  const [dismissedVersion, setDismissedVersion] = useState(0);
  const [shareAlertsOpen, setShareAlertsOpen] = useState(false);

  useEffect(() => {
    const refresh = () => setDismissedVersion((v) => v + 1);
    const onStorage = (e: StorageEvent) => {
      if (e.key === DISMISSED_REMINDERS_STORAGE_KEY) refresh();
    };
    window.addEventListener(DISMISSED_REMINDERS_EVENT, refresh);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(DISMISSED_REMINDERS_EVENT, refresh);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const clinicalData = useMemo(
    () =>
      buildClinicalReminders(
        priorityWorkers,
        immunizationWorkers,
        30,
        sharedWorkers,
        botiquinInspections,
        inventoryItems,
        vaccineScheme
      ),
    [
      priorityWorkers,
      immunizationWorkers,
      sharedWorkers,
      botiquinInspections,
      inventoryItems,
      vaccineScheme,
      dismissedVersion,
    ]
  );

  useEffect(() => {
    if (clinicalFilter === 'dismissed' && clinicalData.dismissedCount === 0) {
      setClinicalFilter('all');
    }
  }, [clinicalFilter, clinicalData.dismissedCount]);

  const handleDismissBoosterReminder = useCallback(
    (item: ClinicalReminderItem) => {
      if (!item.dismissKey) return;
      dismissReminderKey(item.dismissKey);
      const label = item.vaccineName
        ? `${item.vaccineName}${item.vaccineDose ? ` (${item.vaccineDose})` : ''}`
        : 'refuerzo recomendado';
      onNotify(
        `Recomendación de ${label} omitida para ${item.workerName}.`,
        'info'
      );
    },
    [onNotify]
  );

  const handleRestoreBoosterReminder = useCallback(
    (item: ClinicalReminderItem) => {
      if (!item.dismissKey) return;
      restoreReminderKey(item.dismissKey);
      onNotify(
        `Notificación restaurada para ${item.workerName}.`,
        'success'
      );
    },
    [onNotify]
  );

  const handleRestoreAllDismissed = useCallback(() => {
    restoreAllDismissedReminders();
    onNotify('Se restauraron todas las notificaciones omitidas.', 'success');
  }, [onNotify]);

  const [expandedVaccineGroups, setExpandedVaccineGroups] = useState<Record<string, boolean>>({});

  const repeatedVaccineGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        groupKey: string;
        vaccineName: string;
        vaccineDose: string;
        isBooster: boolean;
        keys: string[];
        items: ClinicalReminderItem[];
        count: number;
      }
    >();
    clinicalData.reminders.forEach((item) => {
      if (item.source !== 'vacuna' || !item.vaccineName || !item.dismissKey) return;
      const dose = item.vaccineDose || 'Dosis';
      const isBooster = Boolean(item.isBooster || item.isYellowFeverBooster || item.urgency === 'recommendation');
      const groupKey = `${item.vaccineName}||${dose}`;
      const existing = map.get(groupKey);
      if (existing) {
        existing.count += 1;
        existing.keys.push(item.dismissKey);
        existing.items.push(item);
        if (!isBooster) existing.isBooster = false;
      } else {
        map.set(groupKey, {
          groupKey,
          vaccineName: item.vaccineName,
          vaccineDose: dose,
          isBooster,
          keys: [item.dismissKey],
          items: [item],
          count: 1,
        });
      }
    });
    return Array.from(map.values())
      .filter((g) => g.count > 5)
      .map((g) => ({
        ...g,
        items: [...g.items].sort(
          (a, b) => a.diffDays - b.diffDays || a.workerName.localeCompare(b.workerName)
        ),
      }))
      .sort((a, b) => b.count - a.count || a.vaccineName.localeCompare(b.vaccineName));
  }, [clinicalData.reminders]);

  const filteredUnstartedVaccines = useMemo(() => {
    const q = clinicalSearch.trim().toLowerCase();
    return clinicalData.unstartedVaccines.filter((item) => {
      if (!q) return true;
      const hay =
        `${item.workerName} ${item.cedula} ${item.cargo} ${item.area} ${item.vaccineName} ${item.doseLabel}`.toLowerCase();
      return hay.includes(q);
    });
  }, [clinicalData.unstartedVaccines, clinicalSearch]);

  const handleDismissVaccineGroup = useCallback(
    (group: { vaccineName: string; vaccineDose: string; keys: string[]; count: number }) => {
      dismissReminderKeys(group.keys);
      onNotify(
        `Se omitieron ${group.count} notificaciones repetidas de ${group.vaccineName} — ${group.vaccineDose}.`,
        'info'
      );
    },
    [onNotify]
  );

  const filteredClinicalReminders = useMemo(() => {
    const q = clinicalSearch.trim().toLowerCase();
    const baseList =
      clinicalFilter === 'dismissed'
        ? clinicalData.dismissedReminders
        : clinicalData.reminders;
    return baseList.filter((item) => {
      if (clinicalFilter === 'cita-medica' && item.source !== 'cita-medica') {
        return false;
      }
      if (clinicalFilter === 'vacuna' && item.source !== 'vacuna') {
        return false;
      }
      if (clinicalFilter === 'emo' && item.source !== 'emo') {
        return false;
      }
      if (clinicalFilter === 'botiquin' && item.source !== 'botiquin') {
        return false;
      }
      if (clinicalFilter === 'inventario' && item.source !== 'inventario') {
        return false;
      }
      if (clinicalFilter === 'recommendations' && item.urgency !== 'recommendation') {
        return false;
      }
      if (
        clinicalFilter === 'urgent' &&
        item.urgency !== 'overdue' &&
        item.urgency !== 'today' &&
        item.urgency !== 'upcoming'
      ) {
        return false;
      }
      if (q) {
        const hay =
          `${item.workerName} ${item.cedula} ${item.cargo} ${item.area} ${item.title} ${item.subtitle} ${item.vaccineName || ''} ${item.vaccineDose || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    clinicalData.reminders,
    clinicalData.dismissedReminders,
    clinicalFilter,
    clinicalSearch,
  ]);

  // Manual activities KPI calculation
  const kpis = useMemo(() => {
    const globalPct = getGlobalProgress(sections);
    const totalSecs = sections.length;
    let totalSubs = 0;
    let totalActs = 0;
    let completedCount = 0;
    let inProgressOrPendingCount = 0;
    const overdueList: Array<{
      sec: PendSection;
      sub: PendSubsection;
      act: PendActivity;
      info: ReturnType<typeof getActivityStatusInfo>;
    }> = [];
    const upcomingList: Array<{
      sec: PendSection;
      sub: PendSubsection;
      act: PendActivity;
      info: ReturnType<typeof getActivityStatusInfo>;
    }> = [];

    sections.forEach((sec) => {
      totalSubs += sec.subsections.length;
      sec.subsections.forEach((sub) => {
        sub.activities.forEach((act) => {
          totalActs += 1;
          const info = getActivityStatusInfo(act);
          if (info.pct >= 100) {
            completedCount += 1;
          } else {
            inProgressOrPendingCount += 1;
            if (!retiredLookup.isActivityForRetiredPersonnel(act)) {
              if (info.isOverdue) overdueList.push({ sec, sub, act, info });
              else if (info.isUpcoming) upcomingList.push({ sec, sub, act, info });
            }
          }
        });
      });
    });

    const compRatio =
      totalActs > 0 ? Math.round((completedCount / totalActs) * 100) : 0;

    return {
      globalPct,
      totalSecs,
      totalSubs,
      totalActs,
      completedCount,
      compRatio,
      inProgressOrPendingCount,
      overdueList,
      upcomingList,
    };
  }, [sections, retiredLookup]);

  const urgentClinicalReminders = useMemo(
    () =>
      clinicalData.reminders.filter(
        (r) =>
          r.urgency === 'overdue' || r.urgency === 'today' || r.urgency === 'upcoming'
      ),
    [clinicalData.reminders]
  );

  const totalAlertsCount =
    kpis.overdueList.length +
    kpis.upcomingList.length +
    urgentClinicalReminders.length;

  const activeNotesCount = useMemo(
    () => quickNotes.filter((n) => !n.done).length,
    [quickNotes]
  );

  const hasTriggeredQuickAlarm = useMemo(
    () =>
      quickNotes.some(
        (n) =>
          !n.done &&
          !retiredLookup.isQuickNoteForRetiredPersonnel(n) &&
          getQuickNoteAlarmInfo(n).isTriggered
      ) ||
      clinicalData.overdueCount > 0 ||
      clinicalData.reminders.some((r) => r.urgency === 'today'),
    [quickNotes, clinicalData, retiredLookup]
  );

  // Close dropdowns on outside click
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (alertBoxRef.current && !alertBoxRef.current.contains(target)) {
        setAlertMenuOpen(false);
      }
      if (exportBoxRef.current && !exportBoxRef.current.contains(target)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Keep bubble clamped on window resize
  const clampBubbleTop = useCallback((topPx: number) => {
    const minTop = 76;
    const maxTop = Math.max(minTop, window.innerHeight - 76);
    return Math.max(minTop, Math.min(maxTop, topPx));
  }, []);

  useEffect(() => {
    const onResize = () => {
      setBubbleTop((prev) => (prev !== null ? clampBubbleTop(prev) : null));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [clampBubbleTop]);

  // Alarms & desktop reminder check intervals
  const checkRemindersAndNotify = useCallback(
    (force = false) => {
      const urgentItems: Array<{
        title: string;
        progress: number;
        timeLabel: string;
      }> = [];

      sections.forEach((sec) =>
        sec.subsections.forEach((sub) =>
          sub.activities.forEach((act) => {
            if (retiredLookup.isActivityForRetiredPersonnel(act)) return;
            const info = getActivityStatusInfo(act);
            if (
              (info.isOverdue || info.isUpcoming) &&
              (force || !notifiedActivityIds.current.has(act.id))
            ) {
              urgentItems.push({
                title: act.title,
                progress: act.progress,
                timeLabel: info.timeLabel,
              });
              notifiedActivityIds.current.add(act.id);
            }
          })
        )
      );

      if (
        urgentItems.length > 0 &&
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        playSoftChime();
        const first = urgentItems[0];
        try {
          new Notification(`Pendientes SSO: ${urgentItems.length} recordatorio(s)`, {
            body: `${first.title} (${first.progress}%) - ${first.timeLabel}`,
          });
        } catch {
          // ignore
        }
      }
    },
    [sections, retiredLookup]
  );

  const checkQuickNoteAlarms = useCallback(
    (silentOnInit = false) => {
      let triggeredAny = false;
      let shouldOpen = false;
      let lastTriggeredId: string | null = null;

      quickNotes.forEach((note) => {
        if (note.done || !note.alarmDate) return;
        if (retiredLookup.isQuickNoteForRetiredPersonnel(note)) return;
        const info = getQuickNoteAlarmInfo(note);
        if (info.isTriggered && !notifiedNoteIds.current.has(note.id)) {
          notifiedNoteIds.current.add(note.id);
          triggeredAny = true;
          lastTriggeredId = note.id;
          if (!silentOnInit) {
            shouldOpen = true;
            if (
              typeof window !== 'undefined' &&
              'Notification' in window &&
              Notification.permission === 'granted'
            ) {
              try {
                new Notification('Recordatorio de Nota Rápida', {
                  body: `${note.text} (${info.label})`,
                });
              } catch {
                // ignore
              }
            }
          }
        }
      });

      if (shouldOpen) {
        setNotesPopoverOpen(true);
      }
      if (lastTriggeredId) {
        setHighlightedNoteId(lastTriggeredId);
        window.setTimeout(() => setHighlightedNoteId(null), 4500);
      }
      if (triggeredAny && !silentOnInit) {
        playSoftChime();
      }
    },
    [quickNotes, retiredLookup]
  );

  useEffect(() => {
    checkQuickNoteAlarms(true);
    const actTimer = window.setInterval(() => checkRemindersAndNotify(false), 60000);
    const noteTimer = window.setInterval(() => checkQuickNoteAlarms(false), 30000);
    const initTimer = window.setTimeout(() => checkRemindersAndNotify(false), 2000);
    return () => {
      window.clearInterval(actTimer);
      window.clearInterval(noteTimer);
      window.clearTimeout(initTimer);
    };
  }, [checkQuickNoteAlarms, checkRemindersAndNotify]);

  // Charts lifecycle
  useEffect(() => {
    const textColor = isDark ? '#94a3b8' : '#475569';
    const gridColor = isDark ? 'rgba(148, 163, 184, 0.1)' : 'rgba(15, 23, 42, 0.06)';

    if (sectionsChartRef.current) {
      if (sectionsChartInstance.current) sectionsChartInstance.current.destroy();
      const secLabels = sections.map((s) => s.name);
      const secValues = sections.map((s) => getSecProgress(s));
      const secColors = sections.map(
        (s) => (COLOR_MAP[s.color] || COLOR_MAP.blue).hex
      );

      sectionsChartInstance.current = new Chart(sectionsChartRef.current, {
        type: 'bar',
        data: {
          labels: secLabels.length ? secLabels : ['Sin secciones'],
          datasets: [
            {
              label: '% de Avance',
              data: secValues.length ? secValues : [0],
              backgroundColor: secColors.length ? secColors : ['#cbd5e1'],
              borderRadius: 6,
              barThickness: 22,
            },
          ],
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                label: (ctx) => ` Avance: ${ctx.raw}%`,
              },
            },
          },
          scales: {
            x: {
              min: 0,
              max: 100,
              ticks: { color: textColor, callback: (v) => `${v}%` },
              grid: { color: gridColor },
            },
            y: {
              ticks: { color: textColor, font: { weight: 600, size: 11 } },
              grid: { display: false },
            },
          },
        },
      });
    }

    if (statusChartRef.current) {
      if (statusChartInstance.current) statusChartInstance.current.destroy();
      let cCompleted = 0;
      let cInProgress = 0;
      let cPending = 0;
      let cOverdue = 0;
      sections.forEach((sec) =>
        sec.subsections.forEach((sub) =>
          sub.activities.forEach((act) => {
            const info = getActivityStatusInfo(act);
            if (info.state === 'completed') cCompleted += 1;
            else if (info.state === 'overdue') cOverdue += 1;
            else if (info.state === 'inprogress') cInProgress += 1;
            else cPending += 1;
          })
        )
      );

      statusChartInstance.current = new Chart(statusChartRef.current, {
        type: 'doughnut',
        data: {
          labels: ['Completadas', 'En Progreso', 'Pendientes', 'Vencidas'],
          datasets: [
            {
              data: [cCompleted, cInProgress, cPending, cOverdue],
              backgroundColor: ['#10b981', '#3b82f6', '#94a3b8', '#e11d48'],
              borderWidth: 0,
              hoverOffset: 4,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '68%',
          plugins: {
            legend: {
              position: 'bottom',
              labels: {
                color: textColor,
                boxWidth: 10,
                padding: 12,
                font: { size: 11 },
              },
            },
          },
        },
      });
    }

    return () => {
      sectionsChartInstance.current?.destroy();
      statusChartInstance.current?.destroy();
    };
  }, [sections, isDark]);

  // Handlers
  const requestNotificationPermission = async () => {
    playSoftChime();
    if (typeof window === 'undefined' || !('Notification' in window)) {
      onNotify(
        'Tu navegador no soporta notificaciones de escritorio; las alertas visuales y sonoras están activas.',
        'info'
      );
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      setNotifPermission(perm);
      if (perm === 'granted') {
        onNotify('Alertas de escritorio y sonido activadas.', 'success');
      } else {
        onNotify('Permiso de notificaciones de escritorio no otorgado.', 'info');
      }
      checkRemindersAndNotify(true);
      checkQuickNoteAlarms(false);
    } catch {
      onNotify('No se pudo solicitar permiso de notificaciones.', 'info');
    }
  };

  // Bubble pointer drag
  const handleBubblePointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') {
      return;
    }
    const wrapper = bubbleWrapperRef.current;
    if (!wrapper) return;
    const rect = wrapper.getBoundingClientRect();
    bubbleDragRef.current = {
      isPointerDown: true,
      hasMoved: false,
      startY: e.clientY,
      startTop: rect.top,
      suppressNextClick: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleBubblePointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!bubbleDragRef.current.isPointerDown) return;
    const deltaY = e.clientY - bubbleDragRef.current.startY;
    if (Math.abs(deltaY) > 5) {
      bubbleDragRef.current.hasMoved = true;
    }
    if (bubbleDragRef.current.hasMoved) {
      setBubbleTop(clampBubbleTop(bubbleDragRef.current.startTop + deltaY));
    }
  };

  const handleBubblePointerFinish = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!bubbleDragRef.current.isPointerDown) return;
    bubbleDragRef.current.isPointerDown = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (bubbleDragRef.current.hasMoved) {
      bubbleDragRef.current.suppressNextClick = true;
      if (bubbleTop !== null) {
        try {
          localStorage.setItem(BUBBLE_TOP_KEY, String(Math.round(bubbleTop)));
        } catch {
          // ignore
        }
      }
      window.setTimeout(() => {
        bubbleDragRef.current.suppressNextClick = false;
      }, 60);
    }
  };

  const handleBubbleClick = () => {
    if (bubbleDragRef.current.suppressNextClick) {
      bubbleDragRef.current.suppressNextClick = false;
      return;
    }
    setNotesPopoverOpen((prev) => !prev);
  };

  // Sections CRUD
  const openSectionModal = (sec?: PendSection) => {
    if (!canEdit) return;
    if (sec) {
      setSecEditId(sec.id);
      setSecName(sec.name);
      setSecColor(sec.color);
      setSecIcon(sec.icon);
    } else {
      setSecEditId(null);
      setSecName('');
      setSecColor('blue');
      setSecIcon('folder-kanban');
    }
    setSectionModalOpen(true);
  };

  const saveSection = (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit || !secName.trim()) return;
    const next = secEditId
      ? sections.map((s) =>
          s.id === secEditId
            ? { ...s, name: secName.trim(), color: secColor, icon: secIcon }
            : s
        )
      : [
          ...sections,
          {
            id: uid('sec'),
            name: secName.trim(),
            color: secColor,
            icon: secIcon,
            collapsed: true,
            subsections: [],
          },
        ];
    void onSaveSections(next);
    setSectionModalOpen(false);
    onNotify(secEditId ? 'Sección actualizada.' : 'Sección creada.', 'success');
  };

  const deleteSection = (sec: PendSection) => {
    if (!canEdit) return;
    onRequestConfirm(
      'Eliminar sección',
      `¿Eliminar la sección "${sec.name}" y todas sus subsecciones y actividades?`,
      () => {
        void onSaveSections(sections.filter((s) => s.id !== sec.id));
        onNotify('Sección eliminada.', 'info');
      },
      'Eliminar'
    );
  };

  const moveSection = (index: number, direction: -1 | 1) => {
    if (!canEdit) return;
    const target = index + direction;
    if (target < 0 || target >= sections.length) return;
    const next = [...sections];
    const tmp = next[index];
    next[index] = next[target];
    next[target] = tmp;
    void onSaveSections(next);
  };

  // Subsections CRUD
  const openSubsectionModal = (secId: string, sub?: PendSubsection) => {
    if (!canEdit) return;
    setSubParentSecId(secId);
    if (sub) {
      setSubEditId(sub.id);
      setSubName(sub.name);
    } else {
      setSubEditId(null);
      setSubName('');
    }
    setSubModalOpen(true);
  };

  const saveSubsection = (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit || !subName.trim()) return;
    const next = sections.map((sec) => {
      if (sec.id !== subParentSecId) return sec;
      if (subEditId) {
        return {
          ...sec,
          subsections: sec.subsections.map((sb) =>
            sb.id === subEditId ? { ...sb, name: subName.trim() } : sb
          ),
        };
      }
      return {
        ...sec,
        collapsed: true,
        subsections: [
          ...sec.subsections,
          {
            id: uid('sub'),
            name: subName.trim(),
            collapsed: true,
            activities: [],
          },
        ],
      };
    });
    if (!subEditId) {
      setExpandedSecIds((prev) => ({ ...prev, [subParentSecId]: true }));
    }
    void onSaveSections(next);
    setSubModalOpen(false);
    onNotify(
      subEditId ? 'Subsección actualizada.' : 'Subsección creada.',
      'success'
    );
  };

  const deleteSubsection = (secId: string, sub: PendSubsection) => {
    if (!canEdit) return;
    onRequestConfirm(
      'Eliminar subsección',
      `¿Eliminar la subsección "${sub.name}" y sus actividades?`,
      () => {
        const next = sections.map((sec) =>
          sec.id === secId
            ? {
                ...sec,
                subsections: sec.subsections.filter((sb) => sb.id !== sub.id),
              }
            : sec
        );
        void onSaveSections(next);
        onNotify('Subsección eliminada.', 'info');
      },
      'Eliminar'
    );
  };

  // Activities CRUD
  const openActivityModal = (
    secId: string,
    subId: string,
    act?: PendActivity
  ) => {
    if (!canEdit) return;
    setActSecId(secId);
    setActSubId(subId);
    setCustomRespInput('');
    if (act) {
      const existingResps = Array.isArray(act.responsibles) ? [...act.responsibles] : [];
      const existingProg = Number(act.progress || 0);
      setActEditId(act.id);
      setActTitle(act.title);
      setActDesc(act.desc || '');
      setActDue(act.dueDate || '');
      setActPriority(act.priority || 'Media');
      setActProgress(existingProg);
      setActResponsibles(existingResps);
      setActOriginalResponsibles(existingResps);
      setActOriginalProgress(existingProg);
    } else {
      setActEditId(null);
      setActTitle('');
      setActDesc('');
      const tomorrow = new Date(Date.now() + 86400000);
      tomorrow.setHours(17, 0, 0, 0);
      tomorrow.setMinutes(tomorrow.getMinutes() - tomorrow.getTimezoneOffset());
      setActDue(tomorrow.toISOString().slice(0, 16));
      setActPriority('Media');
      setActProgress(0);
      setActResponsibles([]);
      setActOriginalResponsibles([]);
      setActOriginalProgress(0);
    }
    setActModalOpen(true);
  };

  const isMemberSelected = (member: TeamMemberDirectoryItem): boolean =>
    actResponsibles.some(
      (r) =>
        (r.uid && member.uid && r.uid === member.uid) ||
        (r.email && member.email && r.email.toLowerCase() === member.email.toLowerCase()) ||
        normalizePersonKey(r.name) === normalizePersonKey(member.fullName)
    );

  const toggleTeamResponsible = (member: TeamMemberDirectoryItem) => {
    if (isMemberSelected(member)) {
      setActResponsibles((prev) =>
        prev.filter(
          (r) =>
            !(
              (r.uid && member.uid && r.uid === member.uid) ||
              (r.email && member.email && r.email.toLowerCase() === member.email.toLowerCase()) ||
              normalizePersonKey(r.name) === normalizePersonKey(member.fullName)
            )
        )
      );
    } else {
      setActResponsibles((prev) => [
        ...prev,
        {
          uid: member.uid,
          email: member.email,
          name: member.fullName,
        },
      ]);
    }
  };

  const addCustomResponsible = () => {
    const raw = customRespInput.trim();
    if (!raw) return;
    const norm = normalizePersonKey(raw);
    const matchedMember = availableTeamDirectory.find(
      (m) =>
        normalizePersonKey(m.fullName) === norm ||
        m.email.toLowerCase() === raw.toLowerCase() ||
        (m.username && normalizePersonKey(m.username) === norm)
    );
    const entry: PendResponsible = matchedMember
      ? { uid: matchedMember.uid, email: matchedMember.email, name: matchedMember.fullName }
      : { name: raw };

    const already = actResponsibles.some(
      (r) =>
        (entry.uid && r.uid === entry.uid) ||
        (entry.email && r.email?.toLowerCase() === entry.email.toLowerCase()) ||
        normalizePersonKey(r.name) === normalizePersonKey(entry.name)
    );
    if (!already) {
      setActResponsibles((prev) => [...prev, entry]);
    }
    setCustomRespInput('');
  };

  const removeResponsibleAt = (idx: number) => {
    setActResponsibles((prev) => prev.filter((_, i) => i !== idx));
  };

  const effectiveLockResponsibles =
    actEditId && actOriginalResponsibles.length > 0
      ? actOriginalResponsibles
      : actResponsibles;

  const isModalCloseLocked =
    effectiveLockResponsibles.length > 0 &&
    !isUserInResponsibles(effectiveLockResponsibles, currentUser);

  const saveActivity = (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit || !actTitle.trim()) return;
    const clampedPct = Math.max(0, Math.min(100, Number(actProgress) || 0));

    if (isModalCloseLocked) {
      if (actEditId && actOriginalProgress >= 100 && clampedPct < 100) {
        onNotify(
          'Solo el o los responsables asignados pueden reabrir una actividad cerrada.',
          'error'
        );
        return;
      }
      if (clampedPct >= 100) {
        const names = effectiveLockResponsibles.map((r) => r.name).join(', ');
        onNotify(
          `Solo el o los responsables asignados (${names}) pueden cerrar esta actividad al 100%.`,
          'error'
        );
        return;
      }
    }

    const nowIso = new Date().toISOString();
    const isNowComplete = clampedPct >= 100;

    const next = sections.map((sec) => {
      if (sec.id !== actSecId) return sec;
      return {
        ...sec,
        subsections: sec.subsections.map((sb) => {
          if (sb.id !== actSubId) return sb;
          if (actEditId) {
            return {
              ...sb,
              activities: sb.activities.map((a) => {
                if (a.id !== actEditId) return a;
                const closedBy = isNowComplete
                  ? a.closedBy || currentUser.fullName
                  : undefined;
                const closedAt = isNowComplete ? a.closedAt || nowIso : undefined;
                return {
                  ...a,
                  title: actTitle.trim(),
                  desc: actDesc.trim(),
                  dueDate: actDue,
                  priority: actPriority,
                  progress: clampedPct,
                  responsibles: actResponsibles.length > 0 ? actResponsibles : undefined,
                  closedBy,
                  closedAt,
                };
              }),
            };
          }
          const newAct: PendActivity = {
            id: uid('act'),
            title: actTitle.trim(),
            desc: actDesc.trim(),
            dueDate: actDue,
            priority: actPriority,
            progress: clampedPct,
            ...(actResponsibles.length > 0 ? { responsibles: actResponsibles } : {}),
            ...(isNowComplete
              ? { closedBy: currentUser.fullName, closedAt: nowIso }
              : {}),
          };
          return {
            ...sb,
            collapsed: true,
            activities: [...sb.activities, newAct],
          };
        }),
      };
    });
    if (!actEditId) {
      setExpandedSecIds((prev) => ({ ...prev, [actSecId]: true }));
      setExpandedSubKeys((prev) => ({
        ...prev,
        [`${actSecId}::${actSubId}`]: true,
      }));
    }

    const isRetiredDraft = retiredLookup.isActivityForRetiredPersonnel({
      id: actEditId || 'draft',
      title: actTitle.trim(),
      desc: actDesc.trim(),
      dueDate: actDue,
      priority: actPriority,
      progress: clampedPct,
      responsibles: actResponsibles.length > 0 ? actResponsibles : undefined,
    });

    void onSaveSections(next);
    setActModalOpen(false);
    if (isRetiredDraft) {
      onNotify(
        actEditId
          ? 'Actividad actualizada (sin notificaciones por personal retirado).'
          : 'Actividad creada (sin notificaciones por personal retirado).',
        'info'
      );
    } else {
      onNotify(actEditId ? 'Actividad actualizada.' : 'Actividad creada.', 'success');
    }
  };

  const updateActivityProgress = (
    secId: string,
    subId: string,
    actId: string,
    val: number
  ) => {
    if (!canEdit) return;
    let targetAct: PendActivity | undefined;
    for (const sec of sections) {
      if (sec.id !== secId) continue;
      for (const sb of sec.subsections) {
        if (sb.id !== subId) continue;
        targetAct = sb.activities.find((a) => a.id === actId);
        break;
      }
    }
    if (!targetAct) return;

    const clamped = Math.max(0, Math.min(100, Number(val) || 0));
    const hasResponsibles = Boolean(
      targetAct.responsibles && targetAct.responsibles.length > 0
    );
    const userCanClose =
      !hasResponsibles || isUserInResponsibles(targetAct.responsibles, currentUser);

    if (!userCanClose) {
      const names = targetAct.responsibles!.map((r) => r.name).join(', ');
      if (targetAct.progress >= 100 && clamped < 100) {
        onNotify(
          `Actividad cerrada. Solo ${names} puede(n) reabrirla.`,
          'error'
        );
        return;
      }
      if (clamped >= 100) {
        onNotify(
          `Bloqueado: solo ${names} puede(n) cerrar esta actividad al 100%.`,
          'error'
        );
        return;
      }
    }

    const nowIso = new Date().toISOString();
    const isNowComplete = clamped >= 100;
    const next = sections.map((sec) =>
      sec.id !== secId
        ? sec
        : {
            ...sec,
            subsections: sec.subsections.map((sb) =>
              sb.id !== subId
                ? sb
                : {
                    ...sb,
                    activities: sb.activities.map((a) => {
                      if (a.id !== actId) return a;
                      return {
                        ...a,
                        progress: clamped,
                        closedBy: isNowComplete
                          ? a.closedBy || currentUser.fullName
                          : undefined,
                        closedAt: isNowComplete ? a.closedAt || nowIso : undefined,
                      };
                    }),
                  }
            ),
          }
    );
    void onSaveSections(next);
  };

  const deleteActivity = (secId: string, subId: string, act: PendActivity) => {
    if (!canEdit) return;
    onRequestConfirm(
      'Eliminar actividad',
      `¿Eliminar la actividad "${act.title}"?`,
      () => {
        const next = sections.map((sec) =>
          sec.id !== secId
            ? sec
            : {
                ...sec,
                subsections: sec.subsections.map((sb) =>
                  sb.id !== subId
                    ? sb
                    : {
                        ...sb,
                        activities: sb.activities.filter((a) => a.id !== act.id),
                      }
                ),
              }
        );
        void onSaveSections(next);
        onNotify('Actividad eliminada.', 'info');
      },
      'Eliminar'
    );
  };

  // Collapse toggles (todas las pestañas inician recogidas sin escribir en Firebase)
  const toggleSecCollapse = (secId: string) => {
    setExpandedSecIds((prev) => ({ ...prev, [secId]: !prev[secId] }));
  };

  const toggleSubCollapse = (secId: string, subId: string) => {
    const subKey = `${secId}::${subId}`;
    setExpandedSubKeys((prev) => ({ ...prev, [subKey]: !prev[subKey] }));
  };

  const toggleAllCollapse = (expand: boolean) => {
    setClinicalCollapsed(!expand);
    if (expand) {
      const nextSecs: Record<string, boolean> = {};
      const nextSubs: Record<string, boolean> = {};
      sections.forEach((s) => {
        nextSecs[s.id] = true;
        s.subsections.forEach((sb) => {
          nextSubs[`${s.id}::${sb.id}`] = true;
        });
      });
      setExpandedSecIds(nextSecs);
      setExpandedSubKeys(nextSubs);
    } else {
      setExpandedSecIds({});
      setExpandedSubKeys({});
    }
  };

  // Quick notes handlers
  const handleAddQuickNote = (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    const text = newNoteText.trim();
    if (!text) return;
    const note: PendQuickNote = {
      id: uid('note'),
      text,
      alarmDate: newNoteAlarm || '',
      urgent: newNoteUrgent,
      done: false,
      createdAt: new Date().toISOString(),
    };
    const next = [note, ...quickNotes];
    setNewNoteText('');
    setNewNoteAlarm('');
    setNewNoteUrgent(false);
    void onSaveQuickNotes(next);
  };

  const toggleQuickNoteDone = (noteId: string) => {
    if (!canEdit) return;
    const next = quickNotes.map((n) => {
      if (n.id !== noteId) return n;
      const done = !n.done;
      if (done) notifiedNoteIds.current.delete(n.id);
      return { ...n, done };
    });
    void onSaveQuickNotes(next);
  };

  const deleteQuickNote = (noteId: string) => {
    if (!canEdit) return;
    notifiedNoteIds.current.delete(noteId);
    void onSaveQuickNotes(quickNotes.filter((n) => n.id !== noteId));
  };

  const clearCompletedNotes = () => {
    if (!canEdit) return;
    quickNotes
      .filter((n) => n.done)
      .forEach((n) => notifiedNoteIds.current.delete(n.id));
    void onSaveQuickNotes(quickNotes.filter((n) => !n.done));
  };

  // Export & Backup
  const handleExportExcel = async () => {
    const rows: Record<string, string>[] = [];
    sections.forEach((sec) => {
      const secPct = getSecProgress(sec);
      sec.subsections.forEach((sub) => {
        const subPct = getSubProgress(sub);
        sub.activities.forEach((act) => {
          const info = getActivityStatusInfo(act);
          rows.push({
            Sección: sec.name,
            '% Sección': `${secPct}%`,
            Subsección: sub.name,
            '% Subsección': `${subPct}%`,
            Actividad: act.title,
            Descripción: act.desc || '',
            'Responsable(s)':
              act.responsibles && act.responsibles.length > 0
                ? act.responsibles.map((r) => r.name).join(', ')
                : 'Sin asignar',
            Prioridad: act.priority,
            'Fecha Límite': act.dueDate
              ? new Date(act.dueDate).toLocaleString('es-ES')
              : 'Sin fecha',
            '% Actividad': `${info.pct}%`,
            Estado: info.stateText,
            'Cerrada Por': act.closedBy || '',
          });
        });
      });
    });

    const clinicalRows = clinicalData.reminders.map((r) => ({
      Tipo: r.source === 'cita-medica' ? 'Cita Médica' : 'Vacuna',
      Urgencia:
        r.urgency === 'overdue'
          ? 'Vencida'
          : r.urgency === 'today'
            ? 'Hoy'
            : r.urgency === 'upcoming'
              ? 'Próxima (≤7d)'
              : 'Programada',
      Fecha: r.dueDate,
      Plazo: r.timeLabel,
      Trabajador: r.workerName,
      Cédula: r.cedula,
      Cargo: r.cargo,
      Área: r.area,
      Detalle: r.subtitle,
    }));

    if (rows.length === 0 && clinicalRows.length === 0) {
      onNotify('No hay actividades ni recordatorios clínicos para exportar.', 'info');
      return;
    }

    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    if (rows.length > 0) {
      const ws = XLSX.utils.json_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, 'Actividades');
    }
    if (clinicalRows.length > 0) {
      const wsClin = XLSX.utils.json_to_sheet(clinicalRows);
      XLSX.utils.book_append_sheet(wb, wsClin, 'Recordatorios_Clinicos');
    }
    const dateStr = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `Reporte_Pendientes_SSO_${dateStr}.xlsx`);
    setExportMenuOpen(false);
    onNotify('Archivo Excel generado correctamente.', 'success');
  };

  const handleExportJSON = () => {
    const payload = { sections, quickNotes };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Respaldo_Pendientes_SSO_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setExportMenuOpen(false);
    onNotify('Respaldo JSON descargado.', 'success');
  };

  const handleImportJSON = (e: ChangeEvent<HTMLInputElement>) => {
    if (!canEdit) return;
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const parsed = JSON.parse(String(ev.target?.result || ''));
        if (Array.isArray(parsed)) {
          const normSecs = parsed.map((s, i) => normalizePendSection(s, i));
          void onSaveSections(normSecs);
        } else if (parsed && Array.isArray(parsed.sections)) {
          const normSecs = parsed.sections.map((s: unknown, i: number) =>
            normalizePendSection(s, i)
          );
          const normNotes = Array.isArray(parsed.quickNotes)
            ? parsed.quickNotes.map((n: unknown, i: number) =>
                normalizePendQuickNote(n, i)
              )
            : [];
          void onSaveSections(normSecs);
          void onSaveQuickNotes(normNotes);
        } else {
          throw new Error('Formato inválido');
        }
        onNotify('Respaldo JSON restaurado en el tablero.', 'success');
      } catch {
        onNotify(
          'Error al leer el archivo JSON. Verifica que sea un respaldo válido.',
          'error'
        );
      }
    };
    reader.readAsText(file);
    e.target.value = '';
    setExportMenuOpen(false);
  };

  const handleLoadDemo = () => {
    if (!canEdit) return;
    setExportMenuOpen(false);
    const run = () => {
      void onSaveSections(buildDefaultPendSections());
      onNotify('Datos base SSO cargados.', 'success');
    };
    if (sections.length > 0) {
      onRequestConfirm(
        'Cargar datos base SSO',
        'Esto reemplazará tus secciones y actividades actuales por la plantilla base SSO. ¿Continuar?',
        run,
        'Reemplazar'
      );
    } else {
      run();
    }
  };

  const handleClearAll = () => {
    if (!canEdit) return;
    setExportMenuOpen(false);
    onRequestConfirm(
      'Vaciar tablero de pendientes',
      '¿Estás seguro de vaciar todas las secciones y actividades? Esta acción no se puede deshacer.',
      () => {
        void onSaveSections([]);
        onNotify('Tablero de pendientes vaciado.', 'info');
      },
      'Vaciar Todo'
    );
  };

  const matchesFilterAndSearch = useCallback(
    (sec: PendSection, sub: PendSubsection, act: PendActivity) => {
      const info = getActivityStatusInfo(act);
      if (
        currentFilter === 'mine' &&
        !isUserInResponsibles(act.responsibles, currentUser)
      ) {
        return false;
      }
      if (currentFilter === 'completed' && info.pct < 100) return false;
      if (
        currentFilter === 'inprogress' &&
        (info.pct === 0 || info.pct >= 100)
      ) {
        return false;
      }
      if (currentFilter === 'pending' && info.pct !== 0) return false;
      const isRetiredAct = retiredLookup.isActivityForRetiredPersonnel(act);
      if (currentFilter === 'overdue' && (!info.isOverdue || isRetiredAct)) return false;
      if (currentFilter === 'upcoming' && (!info.isUpcoming || isRetiredAct)) return false;

      if (searchQuery.trim() !== '') {
        const q = searchQuery.toLowerCase();
        const respText = (act.responsibles || [])
          .map((r) => `${r.name} ${r.email || ''}`)
          .join(' ');
        const text = `${sec.name} ${sub.name} ${act.title} ${act.desc || ''} ${respText}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    },
    [currentFilter, searchQuery, currentUser, retiredLookup]
  );

  const isFiltering = currentFilter !== 'all' || searchQuery.trim() !== '';

  const visibleSections = useMemo(() => {
    if (!isFiltering) return sections;
    return sections.filter((sec) =>
      sec.subsections.some((sub) =>
        sub.activities.some((act) => matchesFilterAndSearch(sec, sub, act))
      )
    );
  }, [sections, isFiltering, matchesFilterAndSearch]);

  return (
    <div className="space-y-6 pb-8">
      {/* CABECERA DEL MÓDULO */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-sm shrink-0">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <EditableText
                id="pending.title"
                defaultText="Pendientes — ProgresoHub SSO"
                as="h1"
                className="font-bold text-base sm:text-lg leading-tight tracking-tight text-slate-900 dark:text-white"
              />
              <EditableText
                id="pending.subtitle"
                defaultText="Control Jerárquico, Citas Médicas y Próximas Vacunas"
                as="p"
                className="text-[11px] text-slate-500 dark:text-slate-400"
              />
            </div>
          </div>

          <div className="hidden md:flex items-center gap-3 pl-4 border-l border-slate-200 dark:border-slate-800">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Avance Global:
            </span>
            <div className="w-32 h-2.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${getProgressBarColor(
                  kpis.globalPct
                )}`}
                style={{ width: `${kpis.globalPct}%` }}
              />
            </div>
            <span className="text-xs font-bold text-blue-600 dark:text-blue-400 tabular-nums">
              {kpis.globalPct}%
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          {canEdit && onSyncBotiquinesSection && (
            <button
              type="button"
              onClick={onSyncBotiquinesSection}
              title="Actualizar sección Botiquines con las subsecciones por placa y alertas vigentes"
              className="px-2.5 py-2 rounded-lg border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 transition flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
            >
              <BriefcaseMedical className="w-4 h-4" />
              <span className="hidden xl:inline">Sincronizar Botiquines</span>
            </button>
          )}
          {/* Alertas de escritorio */}
          <button
            type="button"
            onClick={() => void requestNotificationPermission()}
            title="Activar alertas de escritorio y sonido"
            className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition flex items-center gap-1.5 text-xs font-medium cursor-pointer"
          >
            <Volume2 className="w-4 h-4" />
            <span className="hidden lg:inline">
              {notifPermission === 'granted' ? 'Notificaciones ON' : 'Activar Alertas'}
            </span>
          </button>

          {/* Centro de Alertas */}
          <div className="relative" ref={alertBoxRef}>
            <button
              type="button"
              onClick={() => {
                setExportMenuOpen(false);
                setAlertMenuOpen((prev) => !prev);
              }}
              title="Centro de Recordatorios y Citas"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition relative cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {totalAlertsCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {totalAlertsCount}
                </span>
              )}
            </button>

            {alertMenuOpen && (
              <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white dark:bg-slate-900 rounded-xl shadow-xl border border-slate-200 dark:border-slate-800 z-50 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-800/50">
                  <span className="font-semibold text-sm flex items-center gap-2 text-slate-900 dark:text-white">
                    <AlarmClock className="w-4 h-4 text-rose-500" />
                    Alertas Clínicas, EMO y Suministros
                  </span>
                  <button
                    type="button"
                    onClick={() => setAlertMenuOpen(false)}
                    className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="max-h-80 overflow-y-auto custom-scroll divide-y divide-slate-100 dark:divide-slate-800 p-2 text-sm">
                  {totalAlertsCount === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-400">
                      No tienes actividades vencidas ni alertas médicas/suministros urgentes.
                    </div>
                  ) : (
                    <>
                      {urgentClinicalReminders.map((item) => {
                        const targetTab: AppTab =
                          item.source === 'cita-medica'
                            ? 'priority-groups'
                            : item.source === 'vacuna'
                              ? 'immunizations'
                              : item.source === 'emo'
                                ? 'clinical-history'
                                : item.source === 'botiquin'
                                  ? 'botiquines'
                                  : 'inventory';
                        const sourceLabel =
                          item.source === 'cita-medica'
                            ? 'Grupos Prioritarios'
                            : item.source === 'vacuna'
                              ? 'Inmunizaciones'
                              : item.source === 'emo'
                                ? 'Historia Clínica (EMO)'
                                : item.source === 'botiquin'
                                  ? 'Botiquines'
                                  : 'Inventario';
                        return (
                          <div
                            key={item.id}
                            className="p-2.5 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/60 flex items-start gap-2"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setAlertMenuOpen(false);
                                onNavigateTab(
                                  targetTab,
                                  item.workerId || item.cedula || item.workerName
                                    ? {
                                        workerId: item.workerId,
                                        cedula: item.cedula,
                                        workerName: item.workerName,
                                      }
                                    : undefined
                                );
                              }}
                              className="flex-1 min-w-0 text-left flex items-start gap-2.5 cursor-pointer"
                            >
                              <span
                                className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                                  item.urgency === 'overdue'
                                    ? 'bg-rose-600'
                                    : item.urgency === 'today'
                                      ? 'bg-orange-500'
                                      : 'bg-amber-500'
                                }`}
                              />
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                                  {item.title}
                                </p>
                                {item.source === 'vacuna' && (item.vaccineName || item.vaccineDose) ? (
                                  <p className="text-[11px] text-slate-700 dark:text-slate-200 leading-snug">
                                    <span>Requiere: </span>
                                    <strong className="font-extrabold text-amber-800 dark:text-amber-300">
                                      {item.vaccineName || 'Vacuna'}
                                    </strong>
                                    {item.vaccineDose ? (
                                      <>
                                        {' — '}
                                        <strong className="font-extrabold text-slate-900 dark:text-white">
                                          {item.vaccineDose}
                                        </strong>
                                      </>
                                    ) : null}
                                  </p>
                                ) : (
                                  <p className="text-[11px] text-slate-500 truncate">
                                    {item.subtitle}
                                  </p>
                                )}
                                <p
                                  className={`text-[10px] font-semibold mt-0.5 ${
                                    item.urgency === 'overdue'
                                      ? 'text-rose-600 dark:text-rose-400'
                                      : 'text-amber-600 dark:text-amber-400'
                                  }`}
                                >
                                  {item.timeLabel} · {sourceLabel}
                                </p>
                              </div>
                            </button>
                            {(item.isBooster || item.isYellowFeverBooster) && item.dismissKey && (
                              <button
                                type="button"
                                onClick={() => handleDismissBoosterReminder(item)}
                                title="Omitir recomendación de dosis de refuerzo"
                                className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                              >
                                <EyeOff className="w-3 h-3" />
                                <span>Omitir</span>
                              </button>
                            )}
                          </div>
                        );
                      })}
                      {kpis.overdueList.map((item) => (
                        <div
                          key={item.act.id}
                          className="p-2.5 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/60 flex items-start gap-2.5"
                        >
                          <span className="w-2 h-2 rounded-full bg-rose-600 mt-1.5 shrink-0" />
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-bold text-rose-600 dark:text-rose-400 truncate">
                              {item.act.title}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {item.sec.name} › {item.sub.name}
                            </p>
                            <p className="text-[10px] font-medium text-rose-500 mt-0.5">
                              {item.info.timeLabel} • Avance: {item.act.progress}%
                            </p>
                          </div>
                        </div>
                      ))}
                      {kpis.upcomingList.map((item) => (
                        <div
                          key={item.act.id}
                          className="p-2.5 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/60 flex items-start gap-2.5"
                        >
                          <span className="w-2 h-2 rounded-full bg-amber-500 mt-1.5 shrink-0" />
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-bold text-amber-600 dark:text-amber-400 truncate">
                              {item.act.title}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {item.sec.name} › {item.sub.name}
                            </p>
                            <p className="text-[10px] font-medium text-amber-600 mt-0.5">
                              {item.info.timeLabel} • Avance: {item.act.progress}%
                            </p>
                          </div>
                        </div>
                      ))}
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setAlertMenuOpen(false);
              setExportMenuOpen(false);
              setShareAlertsOpen(true);
            }}
            title="Compartir resumen de alertas por WhatsApp o correo"
            className="px-2.5 py-2 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 transition flex items-center gap-1.5 text-xs font-bold cursor-pointer"
          >
            <Share2 className="w-4 h-4" />
            <span className="hidden sm:inline">Compartir</span>
          </button>

          {/* Exportar / Importar */}
          <div className="relative" ref={exportBoxRef}>
            <button
              type="button"
              onClick={() => {
                setAlertMenuOpen(false);
                setExportMenuOpen((prev) => !prev);
              }}
              title="Exportar e Importar"
              className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition flex items-center gap-1.5 text-xs font-medium cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span className="hidden sm:inline">Datos</span>
            </button>

            {exportMenuOpen && (
              <div className="absolute right-0 mt-2 w-60 bg-white dark:bg-slate-900 rounded-xl shadow-xl border border-slate-200 dark:border-slate-800 z-50 py-1.5 text-sm">
                <button
                  type="button"
                  onClick={() => void handleExportExcel()}
                  className="w-full px-4 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 text-emerald-600 dark:text-emerald-400 font-medium cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Exportar Excel (.xlsx)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    window.print();
                  }}
                  className="w-full px-4 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 text-rose-600 dark:text-rose-400 font-medium cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Imprimir / Guardar PDF</span>
                </button>
                <div className="my-1 border-t border-slate-200 dark:border-slate-800" />
                <button
                  type="button"
                  onClick={handleExportJSON}
                  className="w-full px-4 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <FileJson className="w-4 h-4 text-blue-500" />
                  <span>Respaldo JSON</span>
                </button>
                {canEdit && (
                  <>
                    <button
                      type="button"
                      onClick={() => jsonInputRef.current?.click()}
                      className="w-full px-4 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <Upload className="w-4 h-4 text-amber-500" />
                      <span>Restaurar JSON</span>
                    </button>
                    <input
                      ref={jsonInputRef}
                      type="file"
                      accept=".json"
                      onChange={handleImportJSON}
                      className="hidden"
                    />
                    <div className="my-1 border-t border-slate-200 dark:border-slate-800" />
                    <button
                      type="button"
                      onClick={handleLoadDemo}
                      className="w-full px-4 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 text-slate-600 dark:text-slate-300 cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4 text-purple-500" />
                      <span>Cargar Datos Base SSO</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleClearAll}
                      className="w-full px-4 py-2 text-left hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2.5 text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Vaciar Todo</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {canEdit && (
            <button
              type="button"
              onClick={() => openSectionModal()}
              className="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold shadow-sm transition flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Nueva Sección</span>
            </button>
          )}
        </div>
      </section>

      {/* BARRA DE FILTROS Y BÚSQUEDA */}
      <section className="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: 'Todas' },
              { id: 'mine', label: 'Mis asignadas' },
              { id: 'inprogress', label: 'En Progreso' },
              { id: 'pending', label: 'Pendientes (0%)' },
              { id: 'upcoming', label: 'Próximas 24h' },
              { id: 'overdue', label: 'Vencidas' },
              { id: 'completed', label: 'Completadas' },
            ] as Array<{ id: PendFilter; label: string }>
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setCurrentFilter(f.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                currentFilter === f.id
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 md:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar sección, tarea..."
              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <button
            type="button"
            onClick={() => toggleAllCollapse(true)}
            title="Expandir todo"
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
          >
            <ChevronsDown className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => toggleAllCollapse(false)}
            title="Colapsar todo"
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
          >
            <ChevronsUp className="w-4 h-4" />
          </button>
        </div>
      </section>

      {/* ÁRBOL JERÁRQUICO (SECCIONES EN PRIMER LUGAR) */}
      <section className="space-y-5">
        {sections.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 mx-auto flex items-center justify-center">
              <FolderPlus className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-base text-slate-900 dark:text-white">
              Tu tablero está vacío
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Comienza creando una Sección Principal (ej. Operaciones SSO, Vigilancia de Salud) y organiza tus subsecciones y actividades con seguimiento porcentual.
            </p>
            {canEdit && (
              <div className="pt-2 flex justify-center gap-2">
                <button
                  type="button"
                  onClick={() => openSectionModal()}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                >
                  + Crear Primera Sección
                </button>
                <button
                  type="button"
                  onClick={handleLoadDemo}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Cargar Datos Base SSO
                </button>
              </div>
            )}
          </div>
        ) : visibleSections.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center">
            <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
              No se encontraron actividades con los filtros actuales.
            </p>
            <button
              type="button"
              onClick={() => {
                setCurrentFilter('all');
                setSearchQuery('');
              }}
              className="mt-2 text-xs text-blue-600 font-semibold hover:underline cursor-pointer"
            >
              Restablecer filtros
            </button>
          </div>
        ) : (
          visibleSections.map((sec) => {
            const secIdx = sections.findIndex((s) => s.id === sec.id);
            const secPct = getSecProgress(sec);
            const c = COLOR_MAP[sec.color] || COLOR_MAP.blue;

            const filteredSubs = sec.subsections
              .map((sub) => ({
                sub,
                acts: sub.activities.filter((act) =>
                  matchesFilterAndSearch(sec, sub, act)
                ),
              }))
              .filter(({ acts }) => !isFiltering || acts.length > 0);

            const isSecExpanded = isFiltering || Boolean(expandedSecIds[sec.id]);

            return (
              <div
                key={sec.id}
                className={`bg-white dark:bg-slate-900 rounded-2xl border ${c.border} shadow-sm overflow-hidden`}
              >
                <div
                  data-collapsible-tab="true"
                  className={`collapsible-tab-trigger px-4 sm:px-5 py-3.5 ${c.bg} ${
                    isSecExpanded
                      ? `border-b ${c.border}`
                      : 'collapsible-tab-collapsed rounded-2xl'
                  } flex flex-wrap items-center justify-between gap-3`}
                >
                  <button
                    type="button"
                    aria-expanded={isSecExpanded}
                    onClick={() => toggleSecCollapse(sec.id)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer select-none group"
                    title={isSecExpanded ? 'Contraer sección' : 'Desplegar sección'}
                  >
                    <span
                      className={`p-1 rounded-lg group-hover:bg-white/60 dark:group-hover:bg-slate-800/60 ${c.text} no-print shrink-0`}
                    >
                      <ChevronRight
                        className={`w-5 h-5 collapsible-chevron ${
                          isSecExpanded ? 'rotate-90' : ''
                        }`}
                      />
                    </span>
                    <div
                      className={`w-9 h-9 rounded-xl bg-white dark:bg-slate-900 shadow-sm flex items-center justify-center ${c.text} shrink-0`}
                    >
                      {renderSectionIcon(sec.icon || 'folder-kanban')}
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-extrabold text-sm sm:text-base text-slate-900 dark:text-white truncate">
                        {sec.name}
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {sec.subsections.length}{' '}
                        {sec.subsections.length === 1
                          ? 'subsección'
                          : 'subsecciones'}
                      </p>
                    </div>
                  </button>

                  <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                    <div className="flex items-center gap-2.5 bg-white/80 dark:bg-slate-900/80 px-3 py-1.5 rounded-xl border border-slate-200/60 dark:border-slate-800">
                      <span className="text-[11px] font-semibold text-slate-500 hidden sm:inline">
                        Avance Sección:
                      </span>
                      <div className="w-24 sm:w-32 h-2.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all duration-300 ${getProgressBarColor(
                            secPct
                          )}`}
                          style={{ width: `${secPct}%` }}
                        />
                      </div>
                      <span
                        className={`text-xs sm:text-sm font-extrabold tabular-nums ${getProgressTextColor(
                          secPct
                        )}`}
                      >
                        {secPct}%
                      </span>
                    </div>

                    {canEdit && (
                      <div className="flex items-center gap-1 no-print">
                        <button
                          type="button"
                          onClick={() => openSubsectionModal(sec.id)}
                          className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90 text-xs font-semibold flex items-center gap-1 shadow-sm transition cursor-pointer"
                        >
                          <FolderPlus className="w-3.5 h-3.5" />
                          <span>+ Subsección</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => moveSection(secIdx, -1)}
                          disabled={secIdx === 0}
                          title="Subir sección"
                          className="p-1.5 rounded-lg hover:bg-white/70 dark:hover:bg-slate-800 text-slate-500 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveSection(secIdx, 1)}
                          disabled={secIdx === sections.length - 1}
                          title="Bajar sección"
                          className="p-1.5 rounded-lg hover:bg-white/70 dark:hover:bg-slate-800 text-slate-500 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openSectionModal(sec)}
                          title="Editar sección"
                          className="p-1.5 rounded-lg hover:bg-white/70 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteSection(sec)}
                          title="Eliminar sección"
                          className="p-1.5 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950 text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div
                  className="collapsible-panel-shell"
                  data-open={isSecExpanded}
                  aria-hidden={!isSecExpanded}
                >
                  <div className="collapsible-panel-inner">
                  <div className="p-4 sm:p-5 space-y-4">
                    {filteredSubs.length === 0 ? (
                      <div className="text-center py-6 text-xs text-slate-400">
                        Esta sección aún no tiene subsecciones. Haz clic en{' '}
                        <strong>+ Subsección</strong> para estructurar tus actividades.
                      </div>
                    ) : (
                      filteredSubs.map(({ sub, acts }) => {
                        const subPct = getSubProgress(sub);
                        const isSubExpanded =
                          isFiltering || Boolean(expandedSubKeys[`${sec.id}::${sub.id}`]);
                        return (
                          <div
                            key={sub.id}
                            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30 overflow-hidden print-break-inside"
                          >
                            <div
                              data-collapsible-tab="true"
                              className={`collapsible-tab-trigger px-4 py-2.5 bg-slate-100/80 dark:bg-slate-800/70 ${
                                isSubExpanded
                                  ? 'border-b border-slate-200 dark:border-slate-800'
                                  : 'collapsible-tab-collapsed rounded-xl'
                              } flex flex-wrap items-center justify-between gap-2`}
                            >
                              <button
                                type="button"
                                aria-expanded={isSubExpanded}
                                onClick={() => toggleSubCollapse(sec.id, sub.id)}
                                className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer select-none group"
                                title={
                                  isSubExpanded
                                    ? 'Contraer subsección'
                                    : 'Desplegar subsección'
                                }
                              >
                                <span className="text-slate-500 group-hover:text-slate-800 dark:group-hover:text-white no-print shrink-0">
                                  <ChevronRight
                                    className={`w-4 h-4 collapsible-chevron ${
                                      isSubExpanded ? 'rotate-90' : ''
                                    }`}
                                  />
                                </span>
                                <span className="font-bold text-xs sm:text-sm text-slate-700 dark:text-slate-200 truncate">
                                  {sub.name}
                                </span>
                                <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                                  ({sub.activities.length})
                                </span>
                              </button>

                              <div className="flex items-center gap-3">
                                <div className="flex items-center gap-2">
                                  <div className="w-20 sm:w-28 h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                                    <div
                                      className={`h-full transition-all duration-300 ${getProgressBarColor(
                                        subPct
                                      )}`}
                                      style={{ width: `${subPct}%` }}
                                    />
                                  </div>
                                  <span
                                    className={`text-xs font-extrabold w-9 text-right tabular-nums ${getProgressTextColor(
                                      subPct
                                    )}`}
                                  >
                                    {subPct}%
                                  </span>
                                </div>

                                {canEdit && (
                                  <div className="flex items-center gap-1 no-print">
                                    <button
                                      type="button"
                                      onClick={() => openActivityModal(sec.id, sub.id)}
                                      className="px-2.5 py-1 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-blue-500 text-blue-600 dark:text-blue-400 text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer"
                                    >
                                      <Plus className="w-3 h-3" />
                                      <span>Actividad</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openSubsectionModal(sec.id, sub)
                                      }
                                      title="Editar subsección"
                                      className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 cursor-pointer"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => deleteSubsection(sec.id, sub)}
                                      title="Eliminar subsección"
                                      className="p-1 rounded hover:bg-rose-100 dark:hover:bg-rose-950 text-rose-500 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>

                            <div
                              className="collapsible-panel-shell"
                              data-open={isSubExpanded}
                              aria-hidden={!isSubExpanded}
                            >
                              <div className="collapsible-panel-inner">
                              <div className="p-3 space-y-2.5">
                                {acts.length === 0 ? (
                                  <div className="text-xs text-slate-400 italic py-3 px-4 text-center">
                                    No hay actividades en esta subsección. Haz clic en &ldquo;+ Actividad&rdquo; para agregar una.
                                  </div>
                                ) : (
                                  acts.map((act) => {
                                    const info = getActivityStatusInfo(act);
                                    const isRetiredActivity =
                                      retiredLookup.isActivityForRetiredPersonnel(act);
                                    const barColor = getProgressBarColor(info.pct);
                                    const pctTextColor = getProgressTextColor(
                                      info.pct
                                    );
                                    const prioClass =
                                      PRIORITY_BADGES[act.priority] ||
                                      PRIORITY_BADGES.Media;

                                    let rowBorder =
                                      'border-slate-200/80 dark:border-slate-800';
                                    if (!isRetiredActivity && info.isOverdue) {
                                      rowBorder =
                                        'border-rose-300 dark:border-rose-900/80 bg-rose-50/30 dark:bg-rose-950/10';
                                    } else if (!isRetiredActivity && info.isUpcoming) {
                                      rowBorder =
                                        'border-amber-300 dark:border-amber-900/80 bg-amber-50/30 dark:bg-amber-950/10';
                                    }

                                    const hasResponsibles = Boolean(
                                      act.responsibles && act.responsibles.length > 0
                                    );
                                    const userIsResp = isUserInResponsibles(
                                      act.responsibles,
                                      currentUser
                                    );
                                    const isCloseLocked =
                                      hasResponsibles && !userIsResp;

                                    return (
                                      <div
                                        key={act.id}
                                        className={`p-3.5 rounded-xl border ${rowBorder} bg-white dark:bg-slate-900/90 hover:shadow-sm transition flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 print-break-inside`}
                                      >
                                        <div className="flex-1 min-w-0 space-y-1.5">
                                          <div className="flex flex-wrap items-center gap-2">
                                            <span
                                              className={`text-sm font-bold ${
                                                info.pct >= 100
                                                  ? 'line-through text-slate-400 dark:text-slate-500'
                                                  : 'text-slate-800 dark:text-slate-100'
                                              }`}
                                            >
                                              {act.title}
                                            </span>
                                            <span
                                              className={`px-2 py-0.5 rounded text-[10px] font-semibold ${prioClass}`}
                                            >
                                              {act.priority}
                                            </span>
                                            {!isRetiredActivity && info.isOverdue && (
                                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-600 text-white flex items-center gap-1">
                                                <AlertCircle className="w-3 h-3" />
                                                <span>Vencida</span>
                                              </span>
                                            )}
                                            {!isRetiredActivity && info.isUpcoming && (
                                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500 text-white flex items-center gap-1">
                                                <Clock className="w-3 h-3" />
                                                <span>Próxima</span>
                                              </span>
                                            )}
                                            {isRetiredActivity && info.pct < 100 && (
                                              <span
                                                title="El personal vinculado está retirado: no se generan notificaciones ni alertas para esta actividad"
                                                className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                                              >
                                                Personal retirado · sin notificaciones
                                              </span>
                                            )}
                                            {info.pct >= 100 && (
                                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300">
                                                Completada
                                              </span>
                                            )}
                                            {hasResponsibles && (
                                              <span
                                                title={
                                                  isCloseLocked
                                                    ? `Solo ${act.responsibles!.map((r) => r.name).join(', ')} puede(n) cerrar esta actividad`
                                                    : 'Eres responsable asignado y puedes cerrar esta actividad'
                                                }
                                                className={`px-2 py-0.5 rounded text-[10px] font-semibold inline-flex items-center gap-1 ${
                                                  userIsResp
                                                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                                                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                                                }`}
                                              >
                                                {isCloseLocked ? (
                                                  <Lock className="w-3 h-3 text-amber-500" />
                                                ) : (
                                                  <UserCheck className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                                )}
                                                <span>
                                                  {act.responsibles!
                                                    .map((r) => r.name)
                                                    .join(', ')}
                                                </span>
                                              </span>
                                            )}
                                          </div>
                                          {act.desc && (
                                            <p className="text-xs text-slate-500 dark:text-slate-400 whitespace-pre-line">
                                              {act.desc}
                                            </p>
                                          )}
                                          <div
                                            className={`flex flex-wrap items-center gap-3 text-[11px] ${
                                              !isRetiredActivity && info.isOverdue
                                                ? 'text-rose-600 dark:text-rose-400 font-semibold'
                                                : !isRetiredActivity && info.isUpcoming
                                                  ? 'text-amber-600 dark:text-amber-400 font-semibold'
                                                  : 'text-slate-400'
                                            }`}
                                          >
                                            <span className="flex items-center gap-1">
                                              <CalendarClock className="w-3.5 h-3.5" />
                                              <span>{info.timeLabel}</span>
                                            </span>
                                            {info.pct >= 100 && act.closedBy && (
                                              <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                                                Cerrada por {act.closedBy}
                                              </span>
                                            )}
                                          </div>
                                        </div>

                                        <div className="flex flex-col sm:flex-row sm:items-center gap-3 lg:w-[360px] shrink-0">
                                          <div className="flex-1 space-y-1">
                                            <div className="flex items-center justify-between text-xs">
                                              <span className="text-[11px] text-slate-400 font-medium">
                                                Avance
                                              </span>
                                              <span
                                                className={`font-extrabold tabular-nums ${pctTextColor}`}
                                              >
                                                {info.pct}%
                                              </span>
                                            </div>
                                            {canEdit && (
                                              <input
                                                type="range"
                                                min={0}
                                                max={
                                                  isCloseLocked && info.pct < 100
                                                    ? 99
                                                    : 100
                                                }
                                                disabled={
                                                  isCloseLocked && info.pct >= 100
                                                }
                                                value={info.pct}
                                                onChange={(e) =>
                                                  updateActivityProgress(
                                                    sec.id,
                                                    sub.id,
                                                    act.id,
                                                    Number(e.target.value)
                                                  )
                                                }
                                                title={
                                                  isCloseLocked
                                                    ? 'Solo el o los responsables asignados pueden cerrar al 100%'
                                                    : 'Ajustar avance'
                                                }
                                                className="pend-range w-full no-print disabled:opacity-50"
                                              />
                                            )}
                                            <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                              <div
                                                className={`h-full ${barColor} transition-all duration-200`}
                                                style={{ width: `${info.pct}%` }}
                                              />
                                            </div>
                                          </div>

                                          {canEdit && (
                                            <div className="flex items-center justify-end gap-1 no-print">
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  updateActivityProgress(
                                                    sec.id,
                                                    sub.id,
                                                    act.id,
                                                    100
                                                  )
                                                }
                                                title={
                                                  isCloseLocked
                                                    ? `Bloqueado: solo ${act.responsibles!.map((r) => r.name).join(', ')} puede(n) cerrar`
                                                    : 'Marcar 100% completada'
                                                }
                                                className={`p-1.5 rounded-lg border transition cursor-pointer ${
                                                  isCloseLocked
                                                    ? 'border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-amber-600 dark:text-amber-400'
                                                    : 'border-slate-200 dark:border-slate-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-emerald-600'
                                                }`}
                                              >
                                                {isCloseLocked ? (
                                                  <Lock className="w-3.5 h-3.5" />
                                                ) : (
                                                  <Check className="w-3.5 h-3.5" />
                                                )}
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  openActivityModal(
                                                    sec.id,
                                                    sub.id,
                                                    act
                                                  )
                                                }
                                                title="Editar actividad"
                                                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition cursor-pointer"
                                              >
                                                <Pencil className="w-3.5 h-3.5" />
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  deleteActivity(
                                                    sec.id,
                                                    sub.id,
                                                    act
                                                  )
                                                }
                                                title="Eliminar actividad"
                                                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 transition cursor-pointer"
                                              >
                                                <Trash2 className="w-3.5 h-3.5" />
                                              </button>
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })
                                )}
                              </div>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </section>

      {/* RECORDATORIOS CLÍNICOS AUTOMÁTICOS (CITAS MÉDICAS Y VACUNAS) */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden print-break-inside">
        <div
          data-collapsible-tab="true"
          className={`collapsible-tab-trigger px-4 sm:px-5 py-3.5 bg-gradient-to-r from-sky-50/90 via-white to-amber-50/60 dark:from-slate-800/80 dark:via-slate-900 dark:to-slate-800/60 ${
            !clinicalCollapsed
              ? 'border-b border-slate-200 dark:border-slate-800'
              : 'collapsible-tab-collapsed rounded-2xl'
          } flex flex-wrap items-center justify-between gap-3`}
        >
          <button
            type="button"
            aria-expanded={!clinicalCollapsed}
            onClick={() => setClinicalCollapsed((prev) => !prev)}
            className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer select-none"
            title={
              clinicalCollapsed
                ? 'Expandir recordatorios clínicos'
                : 'Contraer recordatorios clínicos'
            }
          >
            <span className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 no-print shrink-0">
              <ChevronRight
                className={`w-4 h-4 collapsible-chevron ${
                  !clinicalCollapsed ? 'rotate-90' : ''
                }`}
              />
            </span>
            <div className="w-9 h-9 rounded-xl bg-sky-600 text-white flex items-center justify-center shadow-sm shrink-0">
              <CalendarClock className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <EditableText
                id="pending.alertsTitle"
                defaultText="Centro Unificado de Alertas Clínicas, EMO y Suministros"
                as="h2"
                className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate"
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Sincronizado: {clinicalData.appointmentsCount} citas · {clinicalData.vaccinesCount} vacunas
                {clinicalData.recommendationsCount > 0
                  ? ` (${clinicalData.recommendationsCount} recomend. refuerzo)`
                  : ''}
                {clinicalData.unstartedVaccinesCount > 0
                  ? ` · ${clinicalData.unstartedVaccinesCount} sin iniciar`
                  : ''} · {clinicalData.emoCount} EMO · {clinicalData.botiquinesCount} botiquines · {clinicalData.inventoryCount} insumos
              </p>
            </div>
          </button>

          <div className="flex flex-wrap items-center gap-2 no-print">
            <button
              type="button"
              onClick={() => onNavigateTab('priority-groups')}
              className="px-2.5 py-1.5 rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 text-xs font-semibold hover:bg-sky-100 dark:hover:bg-sky-900/50 transition flex items-center gap-1.5 cursor-pointer"
            >
              <HeartPulse className="w-3.5 h-3.5" />
              <span>Grupos Prioritarios</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('immunizations')}
              className="px-2.5 py-1.5 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 text-xs font-semibold hover:bg-amber-100 dark:hover:bg-amber-900/50 transition flex items-center gap-1.5 cursor-pointer"
            >
              <Syringe className="w-3.5 h-3.5" />
              <span>Inmunizaciones</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('clinical-history')}
              className="px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition flex items-center gap-1.5 cursor-pointer"
            >
              <Stethoscope className="w-3.5 h-3.5" />
              <span>EMO / Historia</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('botiquines')}
              className="px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-semibold hover:bg-rose-100 dark:hover:bg-rose-900/50 transition flex items-center gap-1.5 cursor-pointer"
            >
              <BriefcaseMedical className="w-3.5 h-3.5" />
              <span>Botiquines</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('inventory')}
              className="px-2.5 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-xs font-semibold hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition flex items-center gap-1.5 cursor-pointer"
            >
              <Package className="w-3.5 h-3.5" />
              <span>Inventario</span>
            </button>
          </div>
        </div>

        <div
          className="collapsible-panel-shell"
          data-open={!clinicalCollapsed}
          aria-hidden={clinicalCollapsed}
        >
          <div className="collapsible-panel-inner">
          <div className="p-4 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 no-print">
              <SegmentedTabs
                ariaLabel="Filtrar recordatorios clínicos"
                compact
                align="between"
                gridClassName="grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5"
                className="flex-1"
                value={clinicalFilter}
                onChange={setClinicalFilter}
                items={[
                  {
                    id: 'all' as ClinicalFilter,
                    label: 'Todos',
                    count: clinicalData.reminders.length,
                  },
                  {
                    id: 'cita-medica' as ClinicalFilter,
                    label: 'Citas',
                    count: clinicalData.appointmentsCount,
                  },
                  {
                    id: 'vacuna' as ClinicalFilter,
                    label: 'Vacunas',
                    count: clinicalData.vaccinesCount,
                  },
                  ...(clinicalData.unstartedVaccinesCount > 0
                    ? [
                        {
                          id: 'unstarted' as ClinicalFilter,
                          label: 'Sin iniciar',
                          count: clinicalData.unstartedVaccinesCount,
                        },
                      ]
                    : []),
                  {
                    id: 'emo' as ClinicalFilter,
                    label: 'EMO',
                    count: clinicalData.emoCount,
                  },
                  {
                    id: 'botiquin' as ClinicalFilter,
                    label: 'Botiquines',
                    count: clinicalData.botiquinesCount,
                  },
                  {
                    id: 'inventario' as ClinicalFilter,
                    label: 'Inventario',
                    count: clinicalData.inventoryCount,
                  },
                  ...(clinicalData.recommendationsCount > 0
                    ? [
                        {
                          id: 'recommendations' as ClinicalFilter,
                          label: 'Recomendaciones',
                          count: clinicalData.recommendationsCount,
                        },
                      ]
                    : []),
                  {
                    id: 'urgent' as ClinicalFilter,
                    label: 'Urgentes',
                    count: urgentClinicalReminders.length,
                  },
                  ...(clinicalData.dismissedCount > 0
                    ? [
                        {
                          id: 'dismissed' as ClinicalFilter,
                          label: 'Omitidas',
                          count: clinicalData.dismissedCount,
                        },
                      ]
                    : []),
                ]}
              />

              <div className="relative md:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={clinicalSearch}
                  onChange={(e) => setClinicalSearch(e.target.value)}
                  placeholder="Buscar trabajador, EMO, botiquín o insumo..."
                  className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </div>

            {(clinicalFilter === 'all' ||
              clinicalFilter === 'vacuna' ||
              clinicalFilter === 'recommendations' ||
              clinicalFilter === 'urgent') &&
              repeatedVaccineGroups.some((g) =>
                clinicalFilter === 'recommendations'
                  ? g.isBooster
                  : clinicalFilter === 'urgent'
                    ? !g.isBooster
                    : true
              ) && (
                <div className="space-y-2 no-print">
                  {repeatedVaccineGroups
                    .filter((g) =>
                      clinicalFilter === 'recommendations'
                        ? g.isBooster
                        : clinicalFilter === 'urgent'
                          ? !g.isBooster
                          : true
                    )
                    .map((group) => {
                    const isExpanded = Boolean(expandedVaccineGroups[group.groupKey]);
                    const isBoosterGroup = group.isBooster;
                    return (
                      <div
                        key={group.groupKey}
                        className={`rounded-lg border text-xs overflow-hidden ${
                          isBoosterGroup
                            ? 'bg-teal-50/70 dark:bg-teal-950/25 border-teal-200 dark:border-teal-800/70'
                            : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/80'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2">
                          <span
                            className={
                              isBoosterGroup
                                ? 'text-teal-900 dark:text-teal-200'
                                : 'text-amber-900 dark:text-amber-200'
                            }
                          >
                            {isBoosterGroup ? 'Recomendaciones de refuerzo (no urgentes): ' : 'Hay '}
                            <strong>{group.count}</strong>{' '}
                            {isBoosterGroup ? 'dosis sugeridas de ' : 'notificaciones repetidas de '}
                            <strong className="font-extrabold">
                              {group.vaccineName} — {group.vaccineDose}
                            </strong>{' '}
                            (personal activo).
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedVaccineGroups((prev) => ({
                                  ...prev,
                                  [group.groupKey]: !prev[group.groupKey],
                                }))
                              }
                              className={`px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border font-semibold flex items-center justify-center gap-1 cursor-pointer ${
                                isBoosterGroup
                                  ? 'border-teal-300 dark:border-teal-700 hover:bg-teal-100 dark:hover:bg-teal-900/50 text-teal-900 dark:text-teal-100'
                                  : 'border-amber-300 dark:border-amber-700 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-amber-900 dark:text-amber-100'
                              }`}
                            >
                              <Users className="w-3.5 h-3.5" />
                              <span>{isExpanded ? 'Ocultar lista' : `Ver quiénes (${group.count})`}</span>
                              <ChevronRight
                                className={`w-3.5 h-3.5 transition-transform ${
                                  isExpanded ? 'rotate-90' : ''
                                }`}
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDismissVaccineGroup(group)}
                              className={`px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                                isBoosterGroup
                                  ? 'border-teal-300 dark:border-teal-700 hover:bg-teal-100 dark:hover:bg-teal-900/50 text-teal-800 dark:text-teal-200'
                                  : 'border-amber-300 dark:border-amber-700 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-amber-800 dark:text-amber-200'
                              }`}
                            >
                              <EyeOff className="w-3.5 h-3.5" />
                              <span>Omitir todas ({group.count})</span>
                            </button>
                          </div>
                        </div>

                        {isExpanded && (
                          <div
                            className={`border-t bg-white/80 dark:bg-slate-900/70 max-h-56 overflow-y-auto custom-scroll divide-y ${
                              isBoosterGroup
                                ? 'border-teal-200/80 dark:border-teal-800/70 divide-teal-100 dark:divide-slate-800'
                                : 'border-amber-200/80 dark:border-amber-800/70 divide-amber-100 dark:divide-slate-800'
                            }`}
                          >
                            {group.items.map((item) => (
                              <div
                                key={item.id}
                                className={`px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] ${
                                  isBoosterGroup
                                    ? 'hover:bg-teal-50/70 dark:hover:bg-slate-800/50'
                                    : 'hover:bg-amber-50/70 dark:hover:bg-slate-800/50'
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                    <span className="font-bold text-slate-900 dark:text-white truncate">
                                      {item.workerName}
                                    </span>
                                    {item.cedula && (
                                      <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                                        {item.cedula}
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                    <span
                                      className={
                                        item.urgency === 'overdue'
                                          ? 'font-semibold text-rose-600 dark:text-rose-400'
                                          : item.urgency === 'recommendation'
                                            ? 'font-semibold text-teal-700 dark:text-teal-300'
                                            : 'font-semibold text-amber-700 dark:text-amber-300'
                                      }
                                    >
                                      {item.timeLabel}
                                    </span>
                                    {item.area ? ` · ${item.area}` : ''}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onNavigateTab('immunizations', {
                                      workerId: item.workerId,
                                      cedula: item.cedula,
                                      workerName: item.workerName,
                                    })
                                  }
                                  className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-blue-500 text-blue-600 dark:text-blue-400 font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                                >
                                  <span>Abrir</span>
                                  <ExternalLink className="w-3 h-3" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

            {clinicalFilter === 'dismissed' && clinicalData.dismissedCount > 1 && (
              <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-100/80 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs no-print">
                <span className="text-slate-600 dark:text-slate-300 font-medium">
                  Mostrando alertas de vacunación omitidas ({clinicalData.dismissedCount}).
                </span>
                <button
                  type="button"
                  onClick={handleRestoreAllDismissed}
                  className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 hover:border-sky-500 text-sky-700 dark:text-sky-300 font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Restaurar todas</span>
                </button>
              </div>
            )}

            {clinicalFilter === 'unstarted' ? (
              filteredUnstartedVaccines.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                  No hay trabajadores activos con vacunas sin iniciar que coincidan con el filtro.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-96 overflow-y-auto custom-scroll pr-1">
                  {filteredUnstartedVaccines.map((item) => (
                    <div
                      key={item.id}
                      className="p-3 rounded-xl border border-amber-200/90 dark:border-amber-900/70 bg-amber-50/40 dark:bg-amber-950/15 flex items-start justify-between gap-3"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400">
                          <Syringe className="w-4 h-4" />
                        </span>
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500 text-white">
                              Sin iniciar
                            </span>
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                              Vacuna
                            </span>
                          </div>
                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {item.workerName}
                          </p>
                          <p className="text-[11px] text-slate-700 dark:text-slate-200 leading-snug break-words">
                            <strong className="font-extrabold text-amber-800 dark:text-amber-300">
                              {item.vaccineName}
                            </strong>
                            {' · '}
                            <strong className="font-extrabold text-slate-900 dark:text-white">
                              {item.doseLabel}
                            </strong>
                          </p>
                          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                            {item.cedula ? `CI: ${item.cedula}` : 'Sin cédula'}
                            {item.area ? ` · ${item.area}` : ''}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          onNavigateTab('immunizations', {
                            workerId: item.workerId,
                            cedula: item.cedula,
                            workerName: item.workerName,
                          })
                        }
                        title="Abrir en Inmunizaciones"
                        className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-blue-500 text-blue-600 dark:text-blue-400 text-[11px] font-semibold flex items-center justify-center gap-1 shrink-0 cursor-pointer no-print"
                      >
                        <span>Abrir</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )
            ) : filteredClinicalReminders.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                No hay alertas activas de citas, vacunas, EMO, botiquines o inventario con este filtro.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-96 overflow-y-auto custom-scroll pr-1">
                {filteredClinicalReminders.map((item) => {
                  const targetTab: AppTab =
                    item.source === 'cita-medica'
                      ? 'priority-groups'
                      : item.source === 'vacuna'
                        ? 'immunizations'
                        : item.source === 'emo'
                          ? 'clinical-history'
                          : item.source === 'botiquin'
                            ? 'botiquines'
                            : 'inventory';

                  const sourceLabel =
                    item.source === 'cita-medica'
                      ? 'Cita Médica'
                      : item.source === 'vacuna'
                        ? 'Vacuna'
                        : item.source === 'emo'
                          ? 'Examen EMO'
                          : item.source === 'botiquin'
                            ? 'Botiquín'
                            : 'Inventario';

                  const sourceIconBg =
                    item.source === 'cita-medica'
                      ? 'bg-sky-100 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400'
                      : item.source === 'vacuna'
                        ? item.urgency === 'recommendation'
                          ? 'bg-teal-100 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400'
                          : 'bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                        : item.source === 'emo'
                          ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                          : item.source === 'botiquin'
                            ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400'
                            : 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400';

                  const badgeClass =
                    item.urgency === 'overdue'
                      ? 'bg-rose-600 text-white'
                      : item.urgency === 'today'
                        ? 'bg-orange-500 text-white'
                        : item.urgency === 'upcoming'
                          ? 'bg-amber-500 text-white'
                          : item.urgency === 'recommendation'
                            ? 'bg-teal-100 text-teal-800 dark:bg-teal-900/50 dark:text-teal-300 border border-teal-200 dark:border-teal-800'
                            : 'bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-300';

                  const cardBorder =
                    item.urgency === 'overdue'
                      ? 'border-rose-300 dark:border-rose-900/80 bg-rose-50/40 dark:bg-rose-950/15'
                      : item.urgency === 'today' || item.urgency === 'upcoming'
                        ? 'border-amber-300 dark:border-amber-900/80 bg-amber-50/40 dark:bg-amber-950/15'
                        : item.urgency === 'recommendation'
                          ? 'border-teal-200 dark:border-teal-900/70 bg-teal-50/35 dark:bg-teal-950/15'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30';

                  return (
                    <div
                      key={item.id}
                      className={`p-3 rounded-xl border ${cardBorder} flex items-start justify-between gap-3`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${sourceIconBg}`}
                        >
                          {item.source === 'cita-medica' ? (
                            <HeartPulse className="w-4 h-4" />
                          ) : item.source === 'vacuna' ? (
                            <Syringe className="w-4 h-4" />
                          ) : item.source === 'emo' ? (
                            <Stethoscope className="w-4 h-4" />
                          ) : item.source === 'botiquin' ? (
                            <BriefcaseMedical className="w-4 h-4" />
                          ) : (
                            <Package className="w-4 h-4" />
                          )}
                        </span>
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${badgeClass}`}
                            >
                              {item.urgency === 'overdue'
                                ? 'Vencido / Alerta'
                                : item.urgency === 'today'
                                  ? 'Hoy'
                                  : item.urgency === 'upcoming'
                                    ? 'Próximo'
                                    : item.urgency === 'recommendation'
                                      ? 'Recomendación (Refuerzo)'
                                      : 'Programado'}
                            </span>
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                              {sourceLabel}
                            </span>
                          </div>
                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {item.workerName}
                          </p>
                          {item.source === 'vacuna' && (item.vaccineName || item.vaccineDose) ? (
                            <p className="text-[11px] text-slate-700 dark:text-slate-200 leading-snug break-words">
                              <strong
                                className={
                                  item.urgency === 'recommendation'
                                    ? 'font-extrabold text-teal-800 dark:text-teal-300'
                                    : 'font-extrabold text-amber-800 dark:text-amber-300'
                                }
                              >
                                {item.vaccineName || 'Vacuna'}
                              </strong>
                              {item.vaccineDose ? (
                                <>
                                  {' · '}
                                  <strong className="font-extrabold text-slate-900 dark:text-white">
                                    {item.vaccineDose}
                                  </strong>
                                </>
                              ) : null}
                            </p>
                          ) : (
                            <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                              {item.subtitle}
                            </p>
                          )}
                          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                            {item.timeLabel}
                            {item.area ? ` · ${item.area}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-col gap-1.5 shrink-0 no-print">
                        <button
                          type="button"
                          onClick={() =>
                            onNavigateTab(
                              targetTab,
                              item.workerId || item.cedula || item.workerName
                                ? {
                                    workerId: item.workerId,
                                    cedula: item.cedula,
                                    workerName: item.workerName,
                                  }
                                : undefined
                            )
                          }
                          title={`Abrir en ${sourceLabel}`}
                          className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-blue-500 text-blue-600 dark:text-blue-400 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <span>Abrir</span>
                          <ExternalLink className="w-3 h-3" />
                        </button>

                        {clinicalFilter === 'dismissed' && item.dismissKey ? (
                          <button
                            type="button"
                            onClick={() => handleRestoreBoosterReminder(item)}
                            title="Volver a mostrar esta notificación"
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Restaurar</span>
                          </button>
                        ) : (
                          (item.isBooster || item.isYellowFeverBooster) && item.dismissKey && (
                            <button
                              type="button"
                              onClick={() => handleDismissBoosterReminder(item)}
                              title="Omitir recomendación de dosis de refuerzo"
                              className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <EyeOff className="w-3 h-3" />
                              <span>Omitir</span>
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          </div>
        </div>
      </section>

      {/* ESTADÍSTICAS AL FINAL: TARJETAS KPI + GRÁFICOS ANALÍTICOS */}
      <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          <BarChart3 className="w-4 h-4 text-blue-500" />
          <span>Estadísticas de Pendientes</span>
        </div>

        {/* TARJETAS KPI */}
        <section className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
          <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1">
              <span className="text-xs font-medium">Progreso General</span>
              <TrendingUp className="w-4 h-4 text-blue-500" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                {kpis.globalPct}%
              </span>
              <span className="text-xs text-slate-400">
                {kpis.totalSecs} {kpis.totalSecs === 1 ? 'sección' : 'secciones'}
              </span>
            </div>
            <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full mt-2.5 overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${getProgressBarColor(
                  kpis.globalPct
                )}`}
                style={{ width: `${kpis.globalPct}%` }}
              />
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1">
              <span className="text-xs font-medium">Total Actividades</span>
              <ListTodo className="w-4 h-4 text-indigo-500" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                {kpis.totalActs}
              </span>
              <span className="text-xs text-slate-400">
                {kpis.totalSubs} subsecciones
              </span>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1">
              <span className="text-xs font-medium">Completadas (100%)</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {kpis.completedCount}
              </span>
              <span className="text-xs text-slate-400 tabular-nums">
                {kpis.compRatio}% del total
              </span>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1">
              <span className="text-xs font-medium">En Curso / Pendientes</span>
              <Clock className="w-4 h-4 text-amber-500" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">
                {kpis.inProgressOrPendingCount}
              </span>
              <span className="text-xs text-amber-600/80 dark:text-amber-400/80 tabular-nums">
                {kpis.upcomingList.length} próx. 24h
              </span>
            </div>
          </div>

          <div className="col-span-2 lg:col-span-1 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1">
              <span className="text-xs font-medium">Alertas Unificadas</span>
              <HeartPulse className="w-4 h-4 text-rose-500" />
            </div>
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="text-2xl font-extrabold text-rose-600 dark:text-rose-400 tabular-nums">
                {clinicalData.reminders.length}
              </span>
              <span className="text-xs text-slate-400 tabular-nums">
                {clinicalData.appointmentsCount} citas · {clinicalData.vaccinesCount} vac. · {clinicalData.emoCount} EMO · {clinicalData.botiquinesCount + clinicalData.inventoryCount} botiq./inv.
              </span>
            </div>
          </div>
        </section>

        {/* GRÁFICOS ANALÍTICOS */}
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-4 print-break-inside">
          <div className="lg:col-span-2 bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-blue-500" />
                <span>Avance Porcentual por Sección</span>
              </h2>
              <span className="text-[11px] text-slate-400">
                Cálculo automático en cascada
              </span>
            </div>
            <div className="h-56 w-full">
              <canvas ref={sectionsChartRef} />
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                <PieChart className="w-4 h-4 text-indigo-500" />
                <span>Estado de Actividades</span>
              </h2>
            </div>
            <div className="h-56 w-full flex items-center justify-center">
              <canvas ref={statusChartRef} />
            </div>
          </div>
        </section>
      </div>

      {/* BURBUJA FLOTANTE ARRASTRABLE DE NOTAS RÁPIDAS Y RECORDATORIOS */}
      <div
        ref={bubbleWrapperRef}
        style={
          bubbleTop !== null
            ? { top: `${bubbleTop}px`, transform: 'none' }
            : undefined
        }
        className={`fixed right-4 z-40 flex items-center gap-3 no-print ${
          bubbleTop === null ? 'top-1/2 -translate-y-1/2' : ''
        }`}
      >
        {notesPopoverOpen && (
          <div className="w-[calc(100vw-5.5rem)] sm:w-[420px] max-h-[80vh] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-amber-50/90 dark:bg-amber-950/30 border-b border-amber-200/80 dark:border-amber-900/60 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-amber-500 text-white flex items-center justify-center shadow-sm">
                  <StickyNote className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100">
                    Notas Rápidas y Recordatorios
                  </h2>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    Alarma opcional con apertura automática y sonido
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {canEdit && (
                  <button
                    type="button"
                    onClick={clearCompletedNotes}
                    className="text-[11px] font-semibold text-slate-500 hover:text-rose-600 transition cursor-pointer"
                  >
                    Limpiar hechas
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setNotesPopoverOpen(false)}
                  title="Cerrar panel"
                  className="p-1 rounded-lg text-slate-500 hover:bg-amber-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-white transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {canEdit && (
              <form
                onSubmit={handleAddQuickNote}
                className="p-3.5 border-b border-slate-200 dark:border-slate-800 space-y-2.5 bg-slate-50/60 dark:bg-slate-900 shrink-0"
              >
                <input
                  type="text"
                  required
                  value={newNoteText}
                  onChange={(e) => setNewNoteText(e.target.value)}
                  placeholder="Escribe un recordatorio rápido..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <input
                    type="datetime-local"
                    value={newNoteAlarm}
                    onChange={(e) => setNewNoteAlarm(e.target.value)}
                    title="Fecha y hora de recordatorio (opcional)"
                    className="flex-1 min-w-[175px] px-2.5 py-1.5 text-[11px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                  <label className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-medium cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={newNoteUrgent}
                      onChange={(e) => setNewNoteUrgent(e.target.checked)}
                      className="rounded text-rose-600 focus:ring-rose-500"
                    />
                    <span className="text-rose-600 dark:text-rose-400 font-semibold">
                      Urgente
                    </span>
                  </label>
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold shadow-sm transition flex items-center gap-1 cursor-pointer"
                  >
                    <BellPlus className="w-3.5 h-3.5" />
                    <span>Agregar</span>
                  </button>
                </div>
              </form>
            )}

            <div className="p-3.5 space-y-2 overflow-y-auto flex-1 custom-scroll">
              {clinicalData.reminders.length > 0 && (
                <div className="rounded-xl border border-sky-200 dark:border-sky-900/60 bg-sky-50/70 dark:bg-sky-950/20 p-2.5 space-y-1.5">
                  <button
                    type="button"
                    data-collapsible-tab="true"
                    onClick={() => setShowClinicalInDrawer((prev) => !prev)}
                    className={`collapsible-tab-trigger w-full px-1.5 py-1 rounded-lg flex items-center justify-between text-[11px] font-bold text-sky-800 dark:text-sky-300 cursor-pointer ${
                      !showClinicalInDrawer ? 'collapsible-tab-collapsed' : ''
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <CalendarClock className="w-3.5 h-3.5" />
                      Alertas Clínicas, EMO y Suministros ({clinicalData.reminders.length})
                    </span>
                    <ChevronRight
                      className={`w-3.5 h-3.5 collapsible-chevron ${
                        showClinicalInDrawer ? 'rotate-90' : ''
                      }`}
                    />
                  </button>
                  <div
                    className="collapsible-panel-shell"
                    data-open={showClinicalInDrawer}
                    aria-hidden={!showClinicalInDrawer}
                  >
                    <div className="collapsible-panel-inner">
                    <div className="space-y-1 max-h-40 overflow-y-auto custom-scroll pr-1">
                      {clinicalData.reminders.slice(0, 8).map((item: ClinicalReminderItem) => {
                        const targetTab: AppTab =
                          item.source === 'cita-medica'
                            ? 'priority-groups'
                            : item.source === 'vacuna'
                              ? 'immunizations'
                              : item.source === 'emo'
                                ? 'clinical-history'
                                : item.source === 'botiquin'
                                  ? 'botiquines'
                                  : 'inventory';
                        return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setNotesPopoverOpen(false);
                            onNavigateTab(
                              targetTab,
                              item.workerId || item.cedula || item.workerName
                                ? {
                                    workerId: item.workerId,
                                    cedula: item.cedula,
                                    workerName: item.workerName,
                                  }
                                : undefined
                            );
                          }}
                          className="w-full text-left px-2 py-1.5 rounded-lg bg-white/90 dark:bg-slate-900/80 border border-sky-100 dark:border-slate-800 hover:border-sky-400 transition cursor-pointer"
                        >
                          <p className="text-[11px] font-bold text-slate-800 dark:text-slate-100 truncate">
                            {item.title}
                          </p>
                          {item.source === 'vacuna' && (item.vaccineName || item.vaccineDose) && (
                            <p className="text-[10px] text-slate-700 dark:text-slate-200 leading-snug break-words">
                              <strong className="font-extrabold text-amber-800 dark:text-amber-300">
                                {item.vaccineName || 'Vacuna'}
                              </strong>
                              {item.vaccineDose ? (
                                <>
                                  {' · '}
                                  <strong className="font-extrabold text-slate-900 dark:text-white">
                                    {item.vaccineDose}
                                  </strong>
                                </>
                              ) : null}
                            </p>
                          )}
                          <p
                            className={`text-[10px] font-medium truncate ${
                              item.urgency === 'overdue'
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-sky-700 dark:text-sky-300'
                            }`}
                          >
                            {item.timeLabel}
                          </p>
                        </button>
                        );
                      })}
                    </div>
                    </div>
                  </div>
                </div>
              )}

              {quickNotes.length === 0 ? (
                <div className="text-center py-5 text-xs text-slate-400">
                  No hay notas rápidas registradas.
                </div>
              ) : (
                quickNotes.map((note) => {
                  const alarm = getQuickNoteAlarmInfo(note);
                  const isRetiredNote =
                    retiredLookup.isQuickNoteForRetiredPersonnel(note);
                  let cardStyle =
                    'bg-amber-50/60 dark:bg-amber-950/15 border-amber-200/80 dark:border-amber-900/50';
                  if (note.done) {
                    cardStyle =
                      'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 opacity-70';
                  } else if (isRetiredNote) {
                    cardStyle =
                      'bg-slate-50/80 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700';
                  } else if (alarm.isTriggered) {
                    cardStyle =
                      'bg-rose-100/90 dark:bg-rose-950/50 border-rose-400 dark:border-rose-700 ring-2 ring-rose-500/60';
                  } else if (alarm.isUpcoming || note.urgent) {
                    cardStyle =
                      'bg-rose-50/70 dark:bg-rose-950/20 border-rose-200 dark:border-rose-900/70';
                  }

                  return (
                    <div
                      key={note.id}
                      className={`p-3 rounded-xl border ${cardStyle} flex items-start justify-between gap-2.5 transition ${
                        highlightedNoteId === note.id
                          ? 'ring-2 ring-rose-500 animate-pulse'
                          : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleQuickNoteDone(note.id)}
                        disabled={!canEdit}
                        className="mt-0.5 text-slate-500 hover:text-emerald-600 shrink-0 cursor-pointer disabled:cursor-default"
                        title="Marcar completada"
                      >
                        {note.done ? (
                          <CheckSquare className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>
                      <div className="flex-1 min-w-0 space-y-1">
                        <p
                          className={`text-xs leading-relaxed break-words ${
                            note.done
                              ? 'line-through text-slate-400'
                              : 'text-slate-700 dark:text-slate-200 font-medium'
                          }`}
                        >
                          {note.text}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {alarm.hasAlarm && (
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold ${
                                note.done || isRetiredNote
                                  ? 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                                  : alarm.isTriggered
                                    ? 'bg-rose-600 text-white'
                                    : alarm.isUpcoming
                                      ? 'bg-amber-500 text-white'
                                      : 'bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300'
                              }`}
                            >
                              <AlarmClock className="w-3 h-3" />
                              <span>{alarm.label}</span>
                            </span>
                          )}
                          {note.urgent && !note.done && !isRetiredNote && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-600 text-white">
                              Urgente
                            </span>
                          )}
                          {isRetiredNote && !note.done && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                              Personal retirado · sin alerta
                            </span>
                          )}
                        </div>
                      </div>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => deleteQuickNote(note.id)}
                          className="text-slate-400 hover:text-rose-600 shrink-0 cursor-pointer"
                          title="Eliminar nota"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        <button
          type="button"
          onPointerDown={handleBubblePointerDown}
          onPointerMove={handleBubblePointerMove}
          onPointerUp={handleBubblePointerFinish}
          onPointerCancel={handleBubblePointerFinish}
          onClick={handleBubbleClick}
          title="Abrir Notas Rápidas y Citas (arrastra arriba o abajo)"
          style={{ touchAction: 'none' }}
          className={`bubble-float-anim ${
            hasTriggeredQuickAlarm ? 'bubble-alarm-ring' : ''
          } relative w-14 h-14 rounded-full bg-amber-500 hover:bg-amber-600 active:scale-95 text-white shadow-xl shadow-amber-500/30 border-2 border-white dark:border-slate-900 flex items-center justify-center transition shrink-0 cursor-grab active:cursor-grabbing select-none`}
        >
          <StickyNote className="w-6 h-6" />
          {activeNotesCount + clinicalData.reminders.length > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[22px] h-[22px] px-1.5 rounded-full bg-rose-600 text-white text-[11px] font-extrabold flex items-center justify-center shadow tabular-nums">
              {activeNotesCount + clinicalData.reminders.length}
            </span>
          )}
        </button>
      </div>

      {/* MODAL 1: SECCIÓN PRINCIPAL */}
      {sectionModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-900 dark:text-white">
                {secEditId ? 'Editar Sección' : 'Nueva Sección Principal'}
              </h3>
              <button
                type="button"
                onClick={() => setSectionModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={saveSection} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-300">
                  Nombre de la Sección *
                </label>
                <input
                  type="text"
                  required
                  value={secName}
                  onChange={(e) => setSecName(e.target.value)}
                  placeholder="Ej. Operaciones, Salud Ocupacional, Proyectos..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-300">
                    Color Identificador
                  </label>
                  <select
                    value={secColor}
                    onChange={(e) => setSecColor(e.target.value as PendColor)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none"
                  >
                    <option value="blue">Azul Ejecutivo</option>
                    <option value="emerald">Verde Esmeralda</option>
                    <option value="indigo">Índigo Profundo</option>
                    <option value="amber">Ámbar / Dorado</option>
                    <option value="rose">Rojo Coral</option>
                    <option value="purple">Púrpura</option>
                    <option value="cyan">Cian Tecnológico</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-300">
                    Ícono
                  </label>
                  <select
                    value={secIcon}
                    onChange={(e) => setSecIcon(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none"
                  >
                    <option value="folder-kanban">Tablero / Proyecto</option>
                    <option value="briefcase">Portafolio / Negocio</option>
                    <option value="shield-check">Seguridad / Control</option>
                    <option value="graduation-cap">Académico / Estudio</option>
                    <option value="wallet">Finanzas / Presupuesto</option>
                    <option value="cpu">Sistemas / Desarrollo</option>
                    <option value="heart-pulse">Salud / Bienestar</option>
                    <option value="briefcase-medical">Botiquines / Emergencia</option>
                    <option value="target">Objetivos / Metas</option>
                  </select>
                </div>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSectionModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
                >
                  Guardar Sección
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: SUBSECCIÓN */}
      {subModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-900 dark:text-white">
                {subEditId ? 'Editar Subsección' : 'Nueva Subsección'}
              </h3>
              <button
                type="button"
                onClick={() => setSubModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={saveSubsection} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-300">
                  Nombre de la Subsección / Fase *
                </label>
                <input
                  type="text"
                  required
                  value={subName}
                  onChange={(e) => setSubName(e.target.value)}
                  placeholder="Ej. Fase 1: Diagnóstico, Auditoría Mensual..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSubModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
                >
                  Guardar Subsección
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: ACTIVIDAD / TAREA */}
      {actModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-auto">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-900 dark:text-white">
                {actEditId ? 'Editar Actividad' : 'Nueva Actividad'}
              </h3>
              <button
                type="button"
                onClick={() => setActModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={saveActivity} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto custom-scroll">
              <div>
                <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-300">
                  Título de la Actividad *
                </label>
                <input
                  type="text"
                  required
                  value={actTitle}
                  onChange={(e) => setActTitle(e.target.value)}
                  placeholder="Ej. Entregar informe técnico consolidado"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-300">
                  Descripción / Notas
                </label>
                <textarea
                  rows={2}
                  value={actDesc}
                  onChange={(e) => setActDesc(e.target.value)}
                  placeholder="Detalles opcionales o entregables..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>

              {/* RESPONSABLES Y CIERRE EXCLUSIVO */}
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Responsable(s) de la actividad</span>
                  </label>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">
                    Solo él/ellos pueden cerrarla (100%)
                  </span>
                </div>

                {availableTeamDirectory.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {availableTeamDirectory.map((member) => {
                      const selected = isMemberSelected(member);
                      const chipKey =
                        member.uid || member.email || member.fullName;
                      return (
                        <button
                          key={chipKey}
                          type="button"
                          onClick={() => toggleTeamResponsible(member)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer flex items-center gap-1 ${
                            selected
                              ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-blue-400'
                          }`}
                        >
                          {selected ? (
                            <Check className="w-3 h-3" />
                          ) : (
                            <UserPlus className="w-3 h-3 text-slate-400" />
                          )}
                          <span>{member.fullName}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={customRespInput}
                    onChange={(e) => setCustomRespInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addCustomResponsible();
                      }
                    }}
                    placeholder="Agregar otro responsable por nombre..."
                    className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="button"
                    onClick={addCustomResponsible}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 dark:bg-slate-700 hover:bg-slate-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    + Agregar
                  </button>
                </div>

                {actResponsibles.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {actResponsibles.map((resp, idx) => (
                      <span
                        key={`${resp.uid || resp.email || resp.name}_${idx}`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[11px] font-semibold"
                      >
                        <UserCheck className="w-3 h-3" />
                        <span>{resp.name}</span>
                        <button
                          type="button"
                          onClick={() => removeResponsibleAt(idx)}
                          className="text-emerald-700 dark:text-emerald-400 hover:text-rose-600 cursor-pointer"
                          title="Quitar responsable"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400 italic">
                    Sin responsable asignado (cualquier usuario autorizado puede cerrarla).
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-300">
                    Fecha y Hora Límite (Recordatorio)
                  </label>
                  <input
                    type="datetime-local"
                    value={actDue}
                    onChange={(e) => setActDue(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-300">
                    Nivel de Prioridad
                  </label>
                  <select
                    value={actPriority}
                    onChange={(e) =>
                      setActPriority(e.target.value as PendPriority)
                    }
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none"
                  >
                    <option value="Baja">Baja</option>
                    <option value="Media">Media</option>
                    <option value="Alta">Alta</option>
                    <option value="Crítica">Crítica</option>
                  </select>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Porcentaje de Avance
                  </label>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min={0}
                      max={
                        isModalCloseLocked && actOriginalProgress < 100
                          ? 99
                          : 100
                      }
                      disabled={isModalCloseLocked && actOriginalProgress >= 100}
                      value={actProgress}
                      onChange={(e) => {
                        const maxVal =
                          isModalCloseLocked && actOriginalProgress < 100
                            ? 99
                            : 100;
                        setActProgress(
                          Math.max(0, Math.min(maxVal, Number(e.target.value) || 0))
                        );
                      }}
                      className="w-16 px-2 py-1 text-right text-sm font-bold rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white tabular-nums disabled:opacity-50"
                    />
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      %
                    </span>
                  </div>
                </div>
                <input
                  type="range"
                  min={0}
                  max={
                    isModalCloseLocked && actOriginalProgress < 100 ? 99 : 100
                  }
                  disabled={isModalCloseLocked && actOriginalProgress >= 100}
                  value={actProgress}
                  onChange={(e) => setActProgress(Number(e.target.value))}
                  className="pend-range w-full disabled:opacity-50"
                />
                <div className="flex justify-between gap-1.5 pt-1">
                  {[0, 25, 50, 75, 100].map((val) => {
                    const lockedBtn =
                      isModalCloseLocked &&
                      (val === 100 || actOriginalProgress >= 100);
                    return (
                      <button
                        key={val}
                        type="button"
                        onClick={() => {
                          if (lockedBtn) {
                            const names = effectiveLockResponsibles
                              .map((r) => r.name)
                              .join(', ');
                            onNotify(
                              `Solo ${names} puede(n) cerrar o reabrir esta actividad.`,
                              'error'
                            );
                            return;
                          }
                          setActProgress(val);
                        }}
                        title={
                          lockedBtn
                            ? 'Bloqueado: solo los responsables asignados'
                            : undefined
                        }
                        className={`flex-1 py-1 text-[11px] font-semibold rounded border cursor-pointer inline-flex items-center justify-center gap-1 ${
                          lockedBtn
                            ? 'bg-slate-200 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-400'
                            : val === 100
                              ? 'bg-emerald-600 border-emerald-600 text-white hover:bg-emerald-700'
                              : 'bg-white dark:bg-slate-700 border-slate-200 dark:border-slate-600 hover:bg-slate-100 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {lockedBtn && <Lock className="w-3 h-3" />}
                        <span>{val}%</span>
                      </button>
                    );
                  })}
                </div>
                {isModalCloseLocked && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-400 font-medium flex items-center gap-1.5 pt-0.5">
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Bloqueo de cierre activo: solo{' '}
                      {effectiveLockResponsibles.map((r) => r.name).join(', ')}{' '}
                      puede(n) marcar 100% o reabrir esta actividad.
                    </span>
                  </p>
                )}
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setActModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
                >
                  Guardar Actividad
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <AlertsShareModal
        open={shareAlertsOpen}
        onClose={() => setShareAlertsOpen(false)}
        reminders={clinicalData.reminders}
        onNotify={onNotify}
      />
    </div>
  );
}
