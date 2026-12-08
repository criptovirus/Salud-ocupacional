import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Check,
  Cloud,
  FilePlus2,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Stethoscope,
  Sun,
  Table2,
  Users,
  X,
} from 'lucide-react';
import {
  BASE_PROTOCOLS,
  INITIAL_ADMIN_USER,
  type AppTab,
  type CertificateRecord,
  type ProtocolTemplates,
  type ToastItem,
  type UserAccount,
  type WorkerProfile,
} from './types/sso';
import { LoginScreen } from './components/LoginScreen';
import { ToastContainer } from './components/ToastContainer';

const SsoDashboard = lazy(() =>
  import('./components/SsoDashboard').then((m) => ({ default: m.SsoDashboard }))
);
const CertificateForm = lazy(() =>
  import('./components/CertificateForm').then((m) => ({
    default: m.CertificateForm,
  }))
);
const CertificatePreviewModal = lazy(() =>
  import('./components/CertificatePreviewModal').then((m) => ({
    default: m.CertificatePreviewModal,
  }))
);
const CertificateRecordsView = lazy(() =>
  import('./components/CertificateRecordsView').then((m) => ({
    default: m.CertificateRecordsView,
  }))
);
const MorbidityMatrixView = lazy(() =>
  import('./components/MorbidityMatrixView').then((m) => ({
    default: m.MorbidityMatrixView,
  }))
);
const WorkersDirectoryView = lazy(() =>
  import('./components/WorkersDirectoryView').then((m) => ({
    default: m.WorkersDirectoryView,
  }))
);
const UsersManagementView = lazy(() =>
  import('./components/UsersManagementView').then((m) => ({
    default: m.UsersManagementView,
  }))
);
const PasswordModal = lazy(() =>
  import('./components/PasswordModal').then((m) => ({
    default: m.PasswordModal,
  }))
);
const ConfirmModal = lazy(() =>
  import('./components/ConfirmModal').then((m) => ({ default: m.ConfirmModal }))
);

const COLLECTIONS = {
  CERTIFICATES: 'evaluaciones_alto_riesgo',
  USERS: 'usuarios_autorizados',
  WORKERS: 'trabajadores_pecs',
  CONFIG: 'configuracion_sso',
  MORBIDITY: 'morbilidad_mensual',
} as const;

const PROTOCOLS_DOC_ID = 'protocolos_medicos_personalizados';
const NAV_LABELS_DOC_ID = 'etiquetas_menu_sso';

function ViewLoader() {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center text-sm font-semibold text-slate-500 dark:text-slate-400">
      Cargando módulo...
    </div>
  );
}

const STORAGE_KEYS = {
  RECORDS: 'pecs_sso_modular_v1',
  WORKERS: 'pecs_trabajadores_dir_v1',
  PROTOCOLS: 'pecs_protocolos_medicos_v1',
  USERS: 'pecs_usuarios_autorizados_v2',
  SESSION: 'pecs_sesion_activa_v2',
  THEME: 'pecs_theme_mode_v1',
  NAV_LABELS: 'pecs_nav_labels_v1',
  SIDEBAR_HIDDEN: 'pecs_sidebar_hidden_v1',
};

const DEFAULT_NAV_LABELS: Record<AppTab, string> = {
  dashboard: 'Dashboard SSO',
  'certificate-form': 'Certificados Alto Riesgo',
  morbidity: 'Morbilidad MD-19',
  workers: 'Directorio Trabajadores',
  records: 'Base de Datos y Excel',
  users: 'Gestión de Usuarios',
};

const DEFAULT_TEMPLATES: ProtocolTemplates = {
  electrico: [...BASE_PROTOCOLS.electrico.med],
  alturas: [...BASE_PROTOCOLS.alturas.med],
  confinados: [...BASE_PROTOCOLS.confinados.med],
};

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota errors
  }
}

export default function App() {
  // Theme
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.THEME) === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem(STORAGE_KEYS.THEME, isDark ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [isDark]);

  // Toast notifications
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const notify = useCallback(
    (message: string, type: ToastItem['type'] = 'success') => {
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, message, type }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  // Confirm Modal state
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: string;
    confirmLabel?: string;
    onConfirm: () => void;
  }>({
    open: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  const requestConfirm = useCallback(
    (
      title: string,
      message: string,
      onConfirm: () => void,
      confirmLabel = 'Confirmar'
    ) => {
      setConfirmState({ open: true, title, message, confirmLabel, onConfirm });
    },
    []
  );

  // Auth & Users
  const [users, setUsers] = useState<UserAccount[]>(() => {
    const saved = safeReadJson<UserAccount[]>(STORAGE_KEYS.USERS, []);
    if (Array.isArray(saved) && saved.length > 0) {
      if (!saved.some((u) => u.username === INITIAL_ADMIN_USER.username)) {
        return [{ ...INITIAL_ADMIN_USER }, ...saved];
      }
      return saved;
    }
    return [{ ...INITIAL_ADMIN_USER }];
  });

  const [currentUser, setCurrentUser] = useState<UserAccount | null>(() => {
    const saved = safeReadJson<UserAccount | null>(STORAGE_KEYS.SESSION, null);
    if (saved && saved.username) return saved;
    return null;
  });

  // Domain Data States
  const [records, setRecords] = useState<CertificateRecord[]>(() =>
    safeReadJson<CertificateRecord[]>(STORAGE_KEYS.RECORDS, [])
  );
  const [workers, setWorkers] = useState<WorkerProfile[]>(() =>
    safeReadJson<WorkerProfile[]>(STORAGE_KEYS.WORKERS, [])
  );
  const [protocolTemplates, setProtocolTemplates] = useState<ProtocolTemplates>(
    () => {
      const saved = safeReadJson<Partial<ProtocolTemplates>>(
        STORAGE_KEYS.PROTOCOLS,
        {}
      );
      return {
        electrico: Array.isArray(saved.electrico)
          ? saved.electrico
          : [...DEFAULT_TEMPLATES.electrico],
        alturas: Array.isArray(saved.alturas)
          ? saved.alturas
          : [...DEFAULT_TEMPLATES.alturas],
        confinados: Array.isArray(saved.confinados)
          ? saved.confinados
          : [...DEFAULT_TEMPLATES.confinados],
      };
    }
  );

  // Cloud connection status
  const [cloudStatus, setCloudStatus] = useState<{
    online: boolean;
    label: string;
  }>({ online: false, label: 'Conectando Firebase...' });

  // Navigation & UI state
  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarHidden, setSidebarHidden] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.SIDEBAR_HIDDEN) === 'true';
    } catch {
      return false;
    }
  });
  const [navLabels, setNavLabels] = useState<Record<AppTab, string>>(() => {
    const saved = safeReadJson<Partial<Record<AppTab, string>>>(
      STORAGE_KEYS.NAV_LABELS,
      {}
    );
    return {
      dashboard: saved.dashboard || DEFAULT_NAV_LABELS.dashboard,
      'certificate-form':
        saved['certificate-form'] || DEFAULT_NAV_LABELS['certificate-form'],
      morbidity: saved.morbidity || DEFAULT_NAV_LABELS.morbidity,
      workers: saved.workers || DEFAULT_NAV_LABELS.workers,
      records: saved.records || DEFAULT_NAV_LABELS.records,
      users: saved.users || DEFAULT_NAV_LABELS.users,
    };
  });
  const [isEditingNavLabels, setIsEditingNavLabels] = useState(false);
  const [draftNavLabels, setDraftNavLabels] =
    useState<Record<AppTab, string>>(navLabels);
  const [editingCert, setEditingCert] = useState<CertificateRecord | null>(null);
  const [prefillWorker, setPrefillWorker] = useState<WorkerProfile | null>(null);
  const [previewCert, setPreviewCert] = useState<CertificateRecord | null>(null);
  const [editingUserModal, setEditingUserModal] = useState<UserAccount | null>(
    null
  );

  // Persist local copies
  useEffect(() => {
    safeWriteJson(STORAGE_KEYS.USERS, users);
  }, [users]);

  useEffect(() => {
    safeWriteJson(STORAGE_KEYS.RECORDS, records);
  }, [records]);

  useEffect(() => {
    safeWriteJson(STORAGE_KEYS.WORKERS, workers);
  }, [workers]);

  useEffect(() => {
    safeWriteJson(STORAGE_KEYS.PROTOCOLS, protocolTemplates);
  }, [protocolTemplates]);

  useEffect(() => {
    safeWriteJson(STORAGE_KEYS.NAV_LABELS, navLabels);
  }, [navLabels]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.SIDEBAR_HIDDEN,
        sidebarHidden ? 'true' : 'false'
      );
    } catch {
      // ignore
    }
  }, [sidebarHidden]);

  // Real-time Firebase Firestore subscriptions (deferred after first paint so login opens instantly)
  useEffect(() => {
    let cancelled = false;
    const unsubs: Array<(() => void) | null> = [];

    const timer = window.setTimeout(async () => {
      try {
        const fb = await import('./services/firebase');
        if (cancelled) return;

        unsubs.push(
          fb.subscribeCollection<CertificateRecord>(
            COLLECTIONS.CERTIFICATES,
            (list) => {
              setCloudStatus({ online: true, label: 'Conectado: aptos-medicos' });
              const sorted = [...list].sort((a, b) =>
                (b.regNumber || '').localeCompare(a.regNumber || '')
              );
              setRecords(sorted);
            },
            (errCode) => {
              setCloudStatus({
                online: false,
                label:
                  errCode === 'permission-denied'
                    ? 'Permisos Firestore cerrados'
                    : 'Modo Local',
              });
            }
          ),
          fb.subscribeCollection<WorkerProfile>(
            COLLECTIONS.WORKERS,
            (cloudWorkers) => {
              if (!cloudWorkers.length) return;
              setWorkers((prev) => {
                const next = [...prev];
                cloudWorkers.forEach((w) => {
                  if (!w.workerId) return;
                  const idx = next.findIndex((x) => x.workerId === w.workerId);
                  if (idx >= 0) next[idx] = { ...next[idx], ...w };
                  else next.push(w);
                });
                return next;
              });
            }
          ),
          fb.subscribeCollection<UserAccount>(
            COLLECTIONS.USERS,
            (cloudUsers) => {
              if (!cloudUsers.length) return;
              setUsers((prev) => {
                const merged = [...prev];
                cloudUsers.forEach((cu) => {
                  if (!cu.username) return;
                  const idx = merged.findIndex(
                    (x) =>
                      x.username.toLowerCase() === cu.username.toLowerCase()
                  );
                  if (idx >= 0) merged[idx] = { ...merged[idx], ...cu };
                  else merged.push(cu);
                });
                return merged;
              });
            }
          ),
          fb.subscribeDoc<Partial<ProtocolTemplates>>(
            COLLECTIONS.CONFIG,
            PROTOCOLS_DOC_ID,
            (cloudData) => {
              if (!cloudData) return;
              setProtocolTemplates((prev) => ({
                electrico: Array.isArray(cloudData.electrico)
                  ? cloudData.electrico
                  : prev.electrico,
                alturas: Array.isArray(cloudData.alturas)
                  ? cloudData.alturas
                  : prev.alturas,
                confinados: Array.isArray(cloudData.confinados)
                  ? cloudData.confinados
                  : prev.confinados,
              }));
            }
          ),
          fb.subscribeDoc<Partial<Record<AppTab, string>>>(
            COLLECTIONS.CONFIG,
            NAV_LABELS_DOC_ID,
            (cloudLabels) => {
              if (!cloudLabels) return;
              setNavLabels((prev) => ({
                dashboard: cloudLabels.dashboard || prev.dashboard,
                'certificate-form':
                  cloudLabels['certificate-form'] || prev['certificate-form'],
                morbidity: cloudLabels.morbidity || prev.morbidity,
                workers: cloudLabels.workers || prev.workers,
                records: cloudLabels.records || prev.records,
                users: cloudLabels.users || prev.users,
              }));
            }
          )
        );
      } catch {
        if (!cancelled) {
          setCloudStatus({ online: false, label: 'Modo Local' });
        }
      }
    }, 150);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      unsubs.forEach((fn) => {
        if (fn) fn();
      });
    };
  }, []);

  const handleVerifyCloud = async () => {
    const fb = await import('./services/firebase');
    const res = await fb.verifyCloudConnection();
    if (res.ok) {
      setCloudStatus({ online: true, label: 'Conectado: aptos-medicos' });
      notify('Conexión confirmada. Firestore guarda correctamente.', 'success');
    } else {
      setCloudStatus({ online: false, label: 'Error Reglas Firestore' });
      notify(`Error Firestore: ${res.error}`, 'error');
    }
  };

  // Auth handlers
  const handleLogin = (rawUser: string, rawPass: string): string | null => {
    const uClean = rawUser.trim().toLowerCase();
    const pClean = rawPass.trim();

    let found = users.find(
      (u) =>
        u.username.trim().toLowerCase() === uClean &&
        u.password.trim() === pClean
    );

    if (
      !found &&
      uClean === INITIAL_ADMIN_USER.username &&
      pClean === INITIAL_ADMIN_USER.password
    ) {
      found = { ...INITIAL_ADMIN_USER };
      if (!users.some((u) => u.username === found!.username)) {
        setUsers((prev) => [found!, ...prev]);
      }
    }

    if (!found) {
      return 'Usuario o contraseña incorrectos. Verifica tus credenciales (Usuario inicial: admin.pecs).';
    }

    setCurrentUser(found);
    safeWriteJson(STORAGE_KEYS.SESSION, found);
    notify(`Bienvenido, ${found.fullName}`, 'success');
    return null;
  };

  const handleLogout = () => {
    setCurrentUser(null);
    try {
      localStorage.removeItem(STORAGE_KEYS.SESSION);
    } catch {
      // ignore
    }
    setActiveTab('dashboard');
  };

  const handleSaveUserEdit = async (
    username: string,
    fullName: string,
    newPassword: string
  ) => {
    if (fullName.length < 2) {
      notify('Ingresa un nombre válido para el usuario.', 'error');
      return;
    }
    if (newPassword.length < 4) {
      notify('La contraseña debe tener al menos 4 caracteres.', 'error');
      return;
    }

    let updatedTarget: UserAccount | null = null;
    setUsers((prev) =>
      prev.map((u) => {
        if (u.username === username) {
          updatedTarget = { ...u, fullName, password: newPassword };
          return updatedTarget;
        }
        return u;
      })
    );

    if (currentUser && currentUser.username === username) {
      const nextSession = { ...currentUser, fullName, password: newPassword };
      setCurrentUser(nextSession);
      safeWriteJson(STORAGE_KEYS.SESSION, nextSession);
    }

    if (updatedTarget) {
      const fb = await import('./services/firebase');
      await fb.saveDocToCloud(
        COLLECTIONS.USERS,
        username,
        updatedTarget as unknown as Record<string, unknown>
      );
    }

    setEditingUserModal(null);
    notify(`Datos actualizados para "${username}".`, 'success');
  };

  const handleRegisterNewUser = async (
    newUser: UserAccount
  ): Promise<boolean> => {
    if (currentUser?.role !== 'admin') return false;
    if (
      users.some(
        (u) => u.username.toLowerCase() === newUser.username.toLowerCase()
      )
    ) {
      notify('Ese nombre de usuario ya existe.', 'error');
      return false;
    }
    setUsers((prev) => [...prev, newUser]);
    const fb = await import('./services/firebase');
    await fb.saveDocToCloud(
      COLLECTIONS.USERS,
      newUser.username,
      newUser as unknown as Record<string, unknown>
    );
    notify(`Usuario "${newUser.username}" registrado correctamente.`, 'success');
    return true;
  };

  const handleDeleteUser = async (username: string) => {
    if (currentUser?.role !== 'admin') return;
    if (username === INITIAL_ADMIN_USER.username) {
      notify('No se puede eliminar el Administrador principal.', 'error');
      return;
    }
    requestConfirm(
      'Eliminar usuario',
      `¿Eliminar al usuario "${username}" del sistema?`,
      async () => {
        setUsers((prev) => prev.filter((u) => u.username !== username));
        const fb = await import('./services/firebase');
        await fb.deleteDocFromCloud(COLLECTIONS.USERS, username);
        notify('Usuario eliminado.', 'info');
      },
      'Eliminar'
    );
  };

  // Workers directory handlers
  const handleUpsertWorker = useCallback(
    async (worker: WorkerProfile, silent = true) => {
      if (!worker.workerName || !worker.workerId) return;
      const cleanId = worker.workerId.trim();
      const entry: WorkerProfile = {
        ...worker,
        workerId: cleanId,
        workerName: worker.workerName.trim(),
        updatedAt: new Date().toISOString(),
      };

      setWorkers((prev) => {
        const idx = prev.findIndex(
          (w) =>
            w.workerId === cleanId ||
            w.workerName.toLowerCase() === entry.workerName.toLowerCase()
        );
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = { ...next[idx], ...entry };
          return next;
        }
        return [entry, ...prev];
      });

      const fb = await import('./services/firebase');
      await fb.saveDocToCloud(
        COLLECTIONS.WORKERS,
        cleanId,
        entry as unknown as Record<string, unknown>
      );
      if (!silent) {
        notify(
          `Trabajador ${entry.workerName} guardado en el directorio.`,
          'success'
        );
      }
    },
    [notify]
  );

  const handleDeleteWorker = async (workerId: string) => {
    requestConfirm(
      'Eliminar trabajador',
      '¿Eliminar este trabajador del directorio?',
      async () => {
        setWorkers((prev) => prev.filter((w) => w.workerId !== workerId));
        const fb = await import('./services/firebase');
        await fb.deleteDocFromCloud(COLLECTIONS.WORKERS, workerId);
        notify('Trabajador eliminado del directorio.', 'info');
      },
      'Eliminar'
    );
  };

  // Protocols handlers
  const handleSaveTemplates = async (templates: ProtocolTemplates) => {
    setProtocolTemplates(templates);
    const fb = await import('./services/firebase');
    await fb.saveDocToCloud(COLLECTIONS.CONFIG, PROTOCOLS_DOC_ID, {
      ...templates,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleRestoreDefaultTemplates = async () => {
    requestConfirm(
      'Restaurar lista base',
      '¿Restaurar la lista original de evaluaciones médicas por defecto?',
      async () => {
        await handleSaveTemplates(DEFAULT_TEMPLATES);
        notify('Lista base de evaluaciones médicas restaurada.', 'info');
      },
      'Restaurar'
    );
  };

  // Certificate CRUD
  const nextRegNumber = useMemo(() => {
    const y = new Date().getFullYear();
    let max = 0;
    records.forEach((r) => {
      const m = String(r.regNumber || '').match(/(\d+)$/);
      if (m && parseInt(m[1], 10) > max) max = parseInt(m[1], 10);
    });
    return `PECS-AR-${y}-${String(max + 1).padStart(3, '0')}`;
  }, [records]);

  const downloadPdfAsync = useCallback(
    async (cert: CertificateRecord) => {
      const { generateCertificatePdf } = await import('./utils/pdfGenerators');
      await generateCertificatePdf(cert);
      notify(`PDF ${cert.regNumber} descargado.`, 'success');
    },
    [notify]
  );

  const handleSaveCertificate = async (
    cert: CertificateRecord,
    downloadPdf: boolean
  ) => {
    setRecords((prev) => {
      const idx = prev.findIndex((r) => r.id === cert.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = cert;
        return next;
      }
      return [cert, ...prev];
    });

    await handleUpsertWorker(
      {
        workerName: cert.workerName,
        workerId: cert.workerId,
        workerAge: cert.workerAge,
        workerRole: cert.workerRole,
        workerMedications: cert.workerMedications,
        updatedAt: new Date().toISOString(),
      },
      true
    );

    const fb = await import('./services/firebase');
    const cloudRes = await fb.saveDocToCloud(
      COLLECTIONS.CERTIFICATES,
      cert.id,
      cert as unknown as Record<string, unknown>
    );
    if (cloudRes.ok) {
      setCloudStatus({ online: true, label: 'Conectado: aptos-medicos' });
    }

    notify(`Certificado ${cert.regNumber} guardado.`, 'success');
    if (downloadPdf) {
      const { generateCertificatePdf } = await import('./utils/pdfGenerators');
      await generateCertificatePdf(cert);
    }

    setEditingCert(null);
    setPrefillWorker(null);
    setActiveTab('dashboard');
  };

  const handleDeleteCertificate = (id: string) => {
    if (currentUser?.role === 'supervisor') return;
    requestConfirm(
      'Eliminar certificado',
      '¿Eliminar este certificado permanentemente de la base de datos?',
      async () => {
        setRecords((prev) => prev.filter((r) => r.id !== id));
        const fb = await import('./services/firebase');
        await fb.deleteDocFromCloud(COLLECTIONS.CERTIFICATES, id);
        notify('Certificado eliminado.', 'info');
      },
      'Eliminar'
    );
  };

  const handleClearAllCertificates = () => {
    if (currentUser?.role !== 'admin') {
      notify('Solo el Administrador puede vaciar la base de datos.', 'error');
      return;
    }
    requestConfirm(
      'Vaciar registros',
      '¿Vaciar TODOS los certificados de la base de datos local y Firebase?',
      async () => {
        const ids = records.map((r) => r.id);
        setRecords([]);
        const fb = await import('./services/firebase');
        for (const id of ids) {
          await fb.deleteDocFromCloud(COLLECTIONS.CERTIFICATES, id);
        }
        notify('Base de datos vaciada.', 'success');
      },
      'Vaciar Todo'
    );
  };

  const canEdit = currentUser?.role !== 'supervisor';
  const isAdmin = currentUser?.role === 'admin';

  const openNewCertificate = (worker: WorkerProfile | null = null) => {
    if (!canEdit) {
      notify('Tu usuario tiene permisos de Solo Consulta.', 'info');
      return;
    }
    setEditingCert(null);
    setPrefillWorker(worker);
    setActiveTab('certificate-form');
    setMobileMenuOpen(false);
  };

  const handleStartEditNavLabels = () => {
    if (!isAdmin) return;
    setDraftNavLabels({ ...navLabels });
    setIsEditingNavLabels(true);
  };

  const handleSaveNavLabels = async () => {
    if (!isAdmin) return;
    const cleaned: Record<AppTab, string> = {
      dashboard: draftNavLabels.dashboard.trim() || DEFAULT_NAV_LABELS.dashboard,
      'certificate-form':
        draftNavLabels['certificate-form'].trim() ||
        DEFAULT_NAV_LABELS['certificate-form'],
      morbidity: draftNavLabels.morbidity.trim() || DEFAULT_NAV_LABELS.morbidity,
      workers: draftNavLabels.workers.trim() || DEFAULT_NAV_LABELS.workers,
      records: draftNavLabels.records.trim() || DEFAULT_NAV_LABELS.records,
      users: draftNavLabels.users.trim() || DEFAULT_NAV_LABELS.users,
    };
    setNavLabels(cleaned);
    setDraftNavLabels(cleaned);
    setIsEditingNavLabels(false);

    const fb = await import('./services/firebase');
    await fb.saveDocToCloud(COLLECTIONS.CONFIG, NAV_LABELS_DOC_ID, {
      ...cleaned,
      updatedAt: new Date().toISOString(),
    });
    notify('Etiquetas del menú izquierdo actualizadas.', 'success');
  };

  const handleResetNavLabels = async () => {
    if (!isAdmin) return;
    const restored = { ...DEFAULT_NAV_LABELS };
    setNavLabels(restored);
    setDraftNavLabels(restored);
    setIsEditingNavLabels(false);

    const fb = await import('./services/firebase');
    await fb.saveDocToCloud(COLLECTIONS.CONFIG, NAV_LABELS_DOC_ID, {
      ...restored,
      updatedAt: new Date().toISOString(),
    });
    notify('Etiquetas originales del menú restauradas.', 'info');
  };

  const navItems: Array<{
    id: AppTab;
    label: string;
    icon: typeof LayoutDashboard;
    visible: boolean;
  }> = [
    {
      id: 'dashboard',
      label: navLabels.dashboard,
      icon: LayoutDashboard,
      visible: true,
    },
    {
      id: 'certificate-form',
      label: navLabels['certificate-form'],
      icon: FilePlus2,
      visible: canEdit,
    },
    {
      id: 'morbidity',
      label: navLabels.morbidity,
      icon: Activity,
      visible: true,
    },
    {
      id: 'workers',
      label: navLabels.workers,
      icon: Users,
      visible: true,
    },
    {
      id: 'records',
      label: navLabels.records,
      icon: Table2,
      visible: true,
    },
    {
      id: 'users',
      label: navLabels.users,
      icon: KeyRound,
      visible: isAdmin,
    },
  ];

  const activeTabLabel =
    navItems.find((item) => item.id === activeTab)?.label || navLabels.dashboard;

  if (!currentUser) {
    return (
      <>
        <LoginScreen onLogin={handleLogin} />
        <ToastContainer
          toasts={toasts}
          onDismiss={(id) =>
            setToasts((prev) => prev.filter((t) => t.id !== id))
          }
        />
      </>
    );
  }

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-200">
      {/* Desktop Sidebar */}
      <aside
        className={
          sidebarHidden
            ? 'hidden'
            : 'hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-navy-950 text-white border-r border-white/10 z-30'
        }
      >
        <div className="h-16 px-4 flex items-center justify-between gap-2 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center shrink-0">
              <Stethoscope className="w-5 h-5 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <span className="block text-sm font-extrabold tracking-tight text-white truncate">
                Sistema Documental SSO
              </span>
              <span className="block text-[11px] text-slate-400 truncate">
                PECKSAMBIENTE S.A.
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarHidden(true)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
            title="Ocultar panel lateral"
            aria-label="Ocultar panel lateral"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        </div>

        <nav
          aria-label="Módulos del Sistema Documental SSO"
          className="flex-1 px-3 py-4 space-y-1.5 overflow-y-auto"
        >
          <div className="flex items-center justify-between px-2 pb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Módulos
            </span>
            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  if (isEditingNavLabels) setIsEditingNavLabels(false);
                  else handleStartEditNavLabels();
                }}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300 hover:text-emerald-200 transition cursor-pointer"
                title={
                  isEditingNavLabels
                    ? 'Cancelar edición de etiquetas'
                    : 'Editar etiquetas del menú'
                }
              >
                {isEditingNavLabels ? (
                  <>
                    <X className="w-3 h-3" />
                    <span>Cancelar</span>
                  </>
                ) : (
                  <>
                    <Pencil className="w-3 h-3" />
                    <span>Editar etiquetas</span>
                  </>
                )}
              </button>
            )}
          </div>

          {isEditingNavLabels && isAdmin ? (
            <div className="space-y-2 pt-1">
              {navItems
                .filter((item) => item.visible)
                .map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.id}
                      className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white/10 border border-white/15"
                    >
                      <Icon className="w-4 h-4 text-emerald-300 shrink-0" />
                      <input
                        type="text"
                        value={draftNavLabels[item.id]}
                        onChange={(e) =>
                          setDraftNavLabels((prev) => ({
                            ...prev,
                            [item.id]: e.target.value,
                          }))
                        }
                        maxLength={32}
                        aria-label={`Etiqueta para ${DEFAULT_NAV_LABELS[item.id]}`}
                        className="w-full bg-transparent text-xs font-semibold text-white placeholder:text-slate-400 focus:outline-none"
                      />
                    </div>
                  );
                })}
              <div className="flex items-center gap-1.5 pt-2">
                <button
                  type="button"
                  onClick={() => void handleSaveNavLabels()}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Guardar</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleResetNavLabels()}
                  className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 transition cursor-pointer"
                  title="Restaurar etiquetas originales"
                  aria-label="Restaurar etiquetas originales"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ) : (
            navItems
              .filter((item) => item.visible)
              .map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (item.id === 'certificate-form') {
                        openNewCertificate(null);
                      } else {
                        setActiveTab(item.id);
                      }
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-white text-navy-950 font-bold'
                        : 'text-slate-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-emerald-600' : 'text-slate-400'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })
          )}
        </nav>

        {/* Cloud & User Footer */}
        <div className="p-4 border-t border-white/10 space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-400 truncate flex items-center gap-1.5">
              <Cloud
                className={`w-3.5 h-3.5 shrink-0 ${
                  cloudStatus.online ? 'text-emerald-400' : 'text-amber-400'
                }`}
              />
              <span className="truncate">{cloudStatus.label}</span>
            </span>
            <button
              type="button"
              onClick={() => void handleVerifyCloud()}
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition cursor-pointer shrink-0"
              title="Verificar conexión con Firestore"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="font-bold text-white truncate">
                {currentUser.fullName}
              </p>
              <p className="text-[11px] text-emerald-300 truncate">
                {currentUser.roleLabel}
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setEditingUserModal(currentUser)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-amber-300 transition cursor-pointer"
                title="Cambiar mi nombre o contraseña"
              >
                <KeyRound className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="p-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/40 text-rose-200 transition cursor-pointer"
                title="Cerrar sesión"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div
        className={`flex-1 flex flex-col min-w-0 transition-[padding] duration-200 ${
          sidebarHidden ? 'lg:pl-0' : 'lg:pl-64'
        }`}
      >
        {/* Clean Top Bar */}
        <header className="sticky top-0 z-20 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="lg:hidden p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              aria-label="Abrir menú"
            >
              {mobileMenuOpen ? (
                <X className="w-5 h-5" />
              ) : (
                <Menu className="w-5 h-5" />
              )}
            </button>
            {sidebarHidden && (
              <button
                type="button"
                onClick={() => setSidebarHidden(false)}
                className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition cursor-pointer"
                title="Mostrar panel lateral"
                aria-label="Mostrar panel lateral"
              >
                <PanelLeftOpen className="w-4 h-4" />
                <span>Menú</span>
              </button>
            )}
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="font-bold text-slate-900 dark:text-white whitespace-nowrap">
                Sistema Documental SSO
              </span>
              <span className="text-slate-400" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-emerald-700 dark:text-emerald-400 truncate">
                {activeTabLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="hidden sm:inline text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
              {records.length} cert. · {workers.length} trab.
            </span>
            <button
              type="button"
              onClick={() => setIsDark((prev) => !prev)}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition cursor-pointer"
              title="Alternar Modo Oscuro / Claro"
              aria-label="Alternar tema"
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-slate-700" />
              )}
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => openNewCertificate(null)}
                className="px-3.5 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <PlusCircle className="w-4 h-4 text-emerald-400" />
                <span className="hidden sm:inline">Nueva Evaluación</span>
                <span className="sm:hidden">Evaluar</span>
              </button>
            )}
          </div>
        </header>

        {/* Mobile Drawer Navigation */}
        {mobileMenuOpen && (
          <div className="lg:hidden bg-navy-950 text-white px-4 py-3 border-b border-white/10 space-y-1">
            {navItems
              .filter((item) => item.visible)
              .map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (item.id === 'certificate-form') {
                        openNewCertificate(null);
                      } else {
                        setActiveTab(item.id);
                        setMobileMenuOpen(false);
                      }
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                      active
                        ? 'bg-white text-navy-950 font-bold'
                        : 'text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            <div className="pt-2 mt-2 border-t border-white/10 flex items-center justify-between text-xs">
              <span>{currentUser.fullName}</span>
              <button
                type="button"
                onClick={handleLogout}
                className="text-rose-300 font-semibold cursor-pointer"
              >
                Cerrar sesión
              </button>
            </div>
          </div>
        )}

        {/* Active View Content */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <Suspense fallback={<ViewLoader />}>
            {activeTab === 'dashboard' && (
              <SsoDashboard
                records={records}
                isDark={isDark}
                canCreate={canEdit}
                onNewEvaluation={() => openNewCertificate(null)}
                onOpenPreview={(cert) => setPreviewCert(cert)}
                onDownloadPdf={(cert) => {
                  void downloadPdfAsync(cert);
                }}
                onViewAllRecords={() => setActiveTab('records')}
                onOpenMorbidity={() => setActiveTab('morbidity')}
              />
            )}

            {activeTab === 'certificate-form' && (
              <CertificateForm
                key={editingCert?.id || prefillWorker?.workerId || 'new-cert'}
                initialCert={editingCert}
                prefillWorker={prefillWorker}
                nextRegNumber={nextRegNumber}
                workers={workers}
                protocolTemplates={protocolTemplates}
                currentUser={currentUser}
                onSaveTemplates={handleSaveTemplates}
                onRestoreDefaultTemplates={handleRestoreDefaultTemplates}
                onSaveCertificate={handleSaveCertificate}
                onCancel={() => {
                  setEditingCert(null);
                  setPrefillWorker(null);
                  setActiveTab('dashboard');
                }}
                onNotify={notify}
              />
            )}

            {activeTab === 'morbidity' && (
              <MorbidityMatrixView
                sharedWorkers={workers}
                canEdit={canEdit}
                onSyncWorkerProfile={(w) => handleUpsertWorker(w, true)}
                onRequestConfirm={requestConfirm}
                onNotify={notify}
              />
            )}

            {activeTab === 'workers' && (
              <WorkersDirectoryView
                workers={workers}
                canEdit={canEdit}
                onUpsertWorker={handleUpsertWorker}
                onDeleteWorker={handleDeleteWorker}
                onEvaluateWorker={(w) => openNewCertificate(w)}
                onNotify={notify}
              />
            )}

            {activeTab === 'records' && (
              <CertificateRecordsView
                records={records}
                canEdit={canEdit}
                isAdmin={isAdmin}
                onOpenPreview={(cert) => setPreviewCert(cert)}
                onDownloadPdf={(cert) => {
                  void downloadPdfAsync(cert);
                }}
                onEdit={(cert) => {
                  setEditingCert(cert);
                  setPrefillWorker(null);
                  setActiveTab('certificate-form');
                }}
                onDelete={handleDeleteCertificate}
                onClearAll={handleClearAllCertificates}
                onNotify={notify}
              />
            )}

            {activeTab === 'users' && isAdmin && (
              <UsersManagementView
                users={users}
                onRegisterUser={handleRegisterNewUser}
                onOpenEditUser={(u) => setEditingUserModal(u)}
                onDeleteUser={handleDeleteUser}
              />
            )}
          </Suspense>
        </main>
      </div>

      {/* Modals & Toasts */}
      <Suspense fallback={null}>
        {previewCert && (
          <CertificatePreviewModal
            cert={previewCert}
            onClose={() => setPreviewCert(null)}
            onDownloadPdf={(cert) => {
              void downloadPdfAsync(cert);
            }}
          />
        )}

        {editingUserModal && (
          <PasswordModal
            user={editingUserModal}
            onClose={() => setEditingUserModal(null)}
            onSave={handleSaveUserEdit}
          />
        )}

        {confirmState.open && (
          <ConfirmModal
            open={confirmState.open}
            title={confirmState.title}
            message={confirmState.message}
            confirmLabel={confirmState.confirmLabel}
            onCancel={() =>
              setConfirmState((prev) => ({ ...prev, open: false }))
            }
            onConfirm={() => {
              const fn = confirmState.onConfirm;
              setConfirmState((prev) => ({ ...prev, open: false }));
              fn();
            }}
          />
        )}
      </Suspense>

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) =>
          setToasts((prev) => prev.filter((t) => t.id !== id))
        }
      />
    </div>
  );
}
