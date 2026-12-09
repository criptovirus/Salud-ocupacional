import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  Syringe,
  Table2,
  Users,
  X,
} from 'lucide-react';
import {
  BASE_PROTOCOLS,
  findWorkAreaByLabel,
  PRIMARY_OWNER_EMAIL,
  ROLE_LABELS,
  type AppTab,
  type CertificateRecord,
  type Md19Record,
  type ProtocolTemplates,
  type ToastItem,
  type UserAccount,
  type UserRole,
  type VaccineWorkerRecord,
  type WorkerProfile,
} from './types/sso';
import {
  buildImmunizationsCloudBatchOps,
  buildMorbidityCloudBatchOps,
  IMM_STORAGE_KEY,
  loadInitialImmunizationWorkers,
  loadInitialMorbidityRecords,
  MORB_STORAGE_KEY,
  normalizeMd19Record,
  normalizeVaccineWorker,
  parseImmunizationsFromCloudDocs,
  parseMorbidityFromCloudDocs,
  saveImmunizationsToLocal,
  saveMorbidityToLocal,
  type MorbidityCloudDoc,
} from './utils/clinicalCloudSync';
import { LoginScreen } from './components/LoginScreen';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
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
const ImmunizationsView = lazy(() =>
  import('./components/ImmunizationsView').then((m) => ({
    default: m.ImmunizationsView,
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
const AUTH_BOOTSTRAP_DOC_ID = 'auth_bootstrap';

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
  THEME: 'pecs_theme_mode_v1',
  NAV_LABELS: 'pecs_nav_labels_v1',
  SIDEBAR_HIDDEN: 'pecs_sidebar_hidden_v1',
};

const DEFAULT_NAV_LABELS: Record<AppTab, string> = {
  dashboard: 'Dashboard SSO',
  'certificate-form': 'Certificados Alto Riesgo',
  morbidity: 'Morbilidad MD-19',
  immunizations: 'Inmunizaciones',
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

  // Auth & Users (managed securely via Firebase Authentication)
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const pendingBootstrapNameRef = useRef<string>('');

  // Domain Data States
  const [records, setRecords] = useState<CertificateRecord[]>(() =>
    safeReadJson<CertificateRecord[]>(STORAGE_KEYS.RECORDS, [])
  );
  const [workers, setWorkers] = useState<WorkerProfile[]>(() =>
    safeReadJson<WorkerProfile[]>(STORAGE_KEYS.WORKERS, [])
  );
  const [morbidityRecords, setMorbidityRecords] = useState<Md19Record[]>(() =>
    loadInitialMorbidityRecords()
  );
  const [immunizationWorkers, setImmunizationWorkers] = useState<VaccineWorkerRecord[]>(() =>
    loadInitialImmunizationWorkers()
  );

  const workersRef = useRef<WorkerProfile[]>(workers);
  const morbidityRef = useRef<Md19Record[]>(morbidityRecords);
  const immunizationRef = useRef<VaccineWorkerRecord[]>(immunizationWorkers);
  const immChunkCountRef = useRef<number>(0);
  const morbMigratedRef = useRef<boolean>(false);
  const immMigratedRef = useRef<boolean>(false);
  const workersCloudSeenRef = useRef<boolean>(false);

  workersRef.current = workers;
  morbidityRef.current = morbidityRecords;
  immunizationRef.current = immunizationWorkers;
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
      immunizations: saved.immunizations || DEFAULT_NAV_LABELS.immunizations,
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

  // Scrub any legacy plaintext credential storage from earlier versions
  useEffect(() => {
    try {
      localStorage.removeItem('pecs_usuarios_autorizados_v2');
      localStorage.removeItem('pecs_sesion_activa_v2');
    } catch {
      // ignore
    }
  }, []);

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

  // Sincronización entre pestañas del mismo navegador
  useEffect(() => {
    const onStorage = (ev: StorageEvent) => {
      if (!ev.key || ev.newValue === null) return;
      try {
        if (ev.key === MORB_STORAGE_KEY) {
          const parsed = JSON.parse(ev.newValue);
          if (Array.isArray(parsed)) {
            setMorbidityRecords(parsed.map((item, idx) => normalizeMd19Record(item, idx)));
          }
        } else if (ev.key === IMM_STORAGE_KEY) {
          const parsed = JSON.parse(ev.newValue);
          if (Array.isArray(parsed)) {
            setImmunizationWorkers(parsed.map((item, idx) => normalizeVaccineWorker(item, idx)));
          }
        } else if (ev.key === STORAGE_KEYS.WORKERS) {
          const parsed = JSON.parse(ev.newValue);
          if (Array.isArray(parsed)) setWorkers(parsed);
        } else if (ev.key === STORAGE_KEYS.RECORDS) {
          const parsed = JSON.parse(ev.newValue);
          if (Array.isArray(parsed)) setRecords(parsed);
        }
      } catch {
        // ignore parse errors
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Firebase Authentication state observer
  useEffect(() => {
    let cancelled = false;
    let unsubAuth: (() => void) | null = null;

    const timer = window.setTimeout(async () => {
      try {
        const fb = await import('./services/firebase');
        if (cancelled) return;

        unsubAuth = fb.subscribeAuthState(async (fbUser) => {
          if (cancelled) return;

          if (!fbUser) {
            setCurrentUser(null);
            setUsers([]);
            setCloudStatus({ online: false, label: 'Sesión requerida' });
            setAuthReady(true);
            return;
          }

          setAuthError(null);
          const profileRes = await fb.getDocFromCloud<UserAccount>(
            COLLECTIONS.USERS,
            fbUser.uid
          );

          if (cancelled) return;

          if (profileRes.exists && profileRes.data) {
            const profile = profileRes.data;
            if (profile.active === false) {
              setAuthError('Tu cuenta fue desactivada por el Administrador.');
              await fb.logoutFirebase();
              setAuthReady(true);
              return;
            }
            setCurrentUser({
              ...profile,
              uid: fbUser.uid,
              email: profile.email || fbUser.email || '',
            });
            setAuthReady(true);
            return;
          }

          // First-time Admin bootstrap or verified project owner claim
          const bootstrapRes = await fb.getDocFromCloud<{ claimedByUid?: string }>(
            COLLECTIONS.CONFIG,
            AUTH_BOOTSTRAP_DOC_ID
          );
          const emailLower = (fbUser.email || '').trim().toLowerCase();
          const isVerifiedOwner =
            emailLower === PRIMARY_OWNER_EMAIL && fbUser.emailVerified;
          const canClaimFirstAdmin =
            (!bootstrapRes.exists && !bootstrapRes.error) || isVerifiedOwner;

          if (canClaimFirstAdmin) {
            const now = new Date().toISOString();
            const chosenName =
              pendingBootstrapNameRef.current.trim() ||
              fbUser.displayName ||
              'Administrador Sistema SSO';
            pendingBootstrapNameRef.current = '';

            const adminProfile: UserAccount = {
              uid: fbUser.uid,
              email: emailLower,
              username: (emailLower.split('@')[0] || 'admin.pecs').slice(0, 40),
              fullName: chosenName,
              role: 'admin',
              roleLabel: ROLE_LABELS.admin,
              isPrimaryAdmin: true,
              active: true,
              createdAt: now,
              updatedAt: now,
            };

            const savedUser = await fb.saveDocToCloud(
              COLLECTIONS.USERS,
              fbUser.uid,
              adminProfile as unknown as Record<string, unknown>
            );

            if (savedUser.ok) {
              if (!bootstrapRes.exists) {
                await fb.saveDocToCloud(
                  COLLECTIONS.CONFIG,
                  AUTH_BOOTSTRAP_DOC_ID,
                  {
                    claimedByUid: fbUser.uid,
                    claimedAt: now,
                  }
                );
              }
              setCurrentUser(adminProfile);
              notify(`Bienvenido, ${adminProfile.fullName}`, 'success');
              setAuthReady(true);
              return;
            }
          }

          pendingBootstrapNameRef.current = '';
          setAuthError(
            `La cuenta ${fbUser.email || ''} no está registrada en el sistema. Solicita al Administrador que te dé acceso.`
          );
          await fb.logoutFirebase();
          setAuthReady(true);
        });
      } catch {
        if (!cancelled) {
          setAuthError('No se pudo inicializar Firebase Authentication.');
          setAuthReady(true);
        }
      }
    }, 60);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (unsubAuth) unsubAuth();
    };
  }, [notify]);

  // Real-time Firebase Firestore subscriptions (only when authenticated)
  useEffect(() => {
    if (!currentUser) return;
    let cancelled = false;
    const unsubs: Array<(() => void) | null> = [];

    const startSync = async () => {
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
              if (cloudWorkers.length > 0) {
                workersCloudSeenRef.current = true;
                const clean = cloudWorkers
                  .filter((w) => w.workerId && w.workerName)
                  .sort((a, b) => (a.workerName || '').localeCompare(b.workerName || ''));
                setWorkers(clean);
              } else if (workersCloudSeenRef.current) {
                setWorkers([]);
              }
            }
          ),
          fb.subscribeCollection<MorbidityCloudDoc>(
            COLLECTIONS.MORBIDITY,
            (cloudDocs) => {
              const userEmail = currentUser.email || currentUser.uid;
              const isEditor = currentUser.role !== 'supervisor';

              const morbParsed = parseMorbidityFromCloudDocs(cloudDocs);
              if (morbParsed.initialized) {
                morbMigratedRef.current = true;
                setMorbidityRecords(morbParsed.records);
                saveMorbidityToLocal(morbParsed.records);
              } else if (isEditor && !morbMigratedRef.current) {
                morbMigratedRef.current = true;
                const ops = buildMorbidityCloudBatchOps(
                  [],
                  morbidityRef.current,
                  userEmail,
                  true
                );
                if (ops.length > 0) {
                  void fb.commitCloudBatch(ops);
                }
              }

              const immParsed = parseImmunizationsFromCloudDocs(cloudDocs);
              if (immParsed.initialized) {
                immMigratedRef.current = true;
                immChunkCountRef.current = immParsed.chunkCount;
                setImmunizationWorkers(immParsed.workers);
                saveImmunizationsToLocal(immParsed.workers);
              } else if (isEditor && !immMigratedRef.current) {
                immMigratedRef.current = true;
                const { ops, newChunkCount } = buildImmunizationsCloudBatchOps(
                  immunizationRef.current,
                  0,
                  userEmail
                );
                immChunkCountRef.current = newChunkCount;
                if (ops.length > 0) {
                  void fb.commitCloudBatch(ops);
                }
              }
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
                immunizations: cloudLabels.immunizations || prev.immunizations,
                workers: cloudLabels.workers || prev.workers,
                records: cloudLabels.records || prev.records,
                users: cloudLabels.users || prev.users,
              }));
            }
          )
        );

        if (currentUser.role === 'admin') {
          unsubs.push(
            fb.subscribeCollection<UserAccount>(
              COLLECTIONS.USERS,
              (cloudUsers) => {
                setUsers(cloudUsers);
              }
            )
          );
        }
      } catch {
        if (!cancelled) {
          setCloudStatus({ online: false, label: 'Modo Local' });
        }
      }
    };

    void startSync();

    return () => {
      cancelled = true;
      unsubs.forEach((fn) => {
        if (fn) fn();
      });
    };
  }, [currentUser]);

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
  const handleSignInEmail = async (
    email: string,
    password: string
  ): Promise<string | null> => {
    setAuthError(null);
    const fb = await import('./services/firebase');
    const res = await fb.signInWithEmail(email, password);
    return res.error || null;
  };

  const handleRegisterFirstAdmin = async (
    fullName: string,
    email: string,
    password: string
  ): Promise<string | null> => {
    setAuthError(null);
    pendingBootstrapNameRef.current = fullName.trim();
    const fb = await import('./services/firebase');
    const res = await fb.registerAuthAccount(email, password);
    if (res.error) {
      pendingBootstrapNameRef.current = '';
      return res.error;
    }
    return null;
  };

  const handleSignInGoogle = async (): Promise<string | null> => {
    setAuthError(null);
    const fb = await import('./services/firebase');
    const res = await fb.signInWithGoogle();
    return res.error || null;
  };

  const handleResetPassword = async (email: string) => {
    const fb = await import('./services/firebase');
    return fb.sendResetPassword(email);
  };

  const handleLogout = async () => {
    const fb = await import('./services/firebase');
    await fb.logoutFirebase();
    setCurrentUser(null);
    setUsers([]);
    setActiveTab('dashboard');
  };

  const handleSaveProfileEdit = async (
    uid: string,
    fullName: string,
    nextRole: UserRole
  ) => {
    if (fullName.length < 2) {
      notify('Ingresa un nombre válido para el usuario.', 'error');
      return;
    }

    const fb = await import('./services/firebase');
    const now = new Date().toISOString();
    const isSelf = currentUser?.uid === uid;
    const isAdminUser = currentUser?.role === 'admin';
    const target =
      users.find((u) => (u.id || u.uid || u.username) === uid || u.uid === uid) ||
      (isSelf ? currentUser : null);
    if (!target) return;

    const docId = target.id || target.uid || uid;
    const finalRole =
      isAdminUser && docId !== currentUser?.uid ? nextRole : target.role;
    const updatedTarget: UserAccount = {
      ...target,
      uid: target.uid || docId,
      fullName,
      role: finalRole,
      roleLabel: ROLE_LABELS[finalRole] || target.roleLabel,
      updatedAt: now,
    };

    const res = await fb.saveDocToCloud(
      COLLECTIONS.USERS,
      docId,
      updatedTarget as unknown as Record<string, unknown>
    );
    if (!res.ok) {
      notify(`No se pudo guardar en Firestore: ${res.error}`, 'error');
      return;
    }

    setUsers((prev) =>
      prev.map((u) => ((u.id || u.uid || u.username) === docId ? updatedTarget : u))
    );
    if (isSelf) {
      setCurrentUser(updatedTarget);
    }

    setEditingUserModal(null);
    notify(`Datos actualizados para "${fullName}".`, 'success');
  };

  const handleChangeOwnPassword = async (
    currentPassword: string,
    newPassword: string
  ) => {
    const fb = await import('./services/firebase');
    const res = await fb.updateOwnAuthPassword(currentPassword, newPassword);
    if (res.ok) {
      notify('Contraseña actualizada en Firebase Authentication.', 'success');
    }
    return res;
  };

  const handleSendUserPasswordReset = async (email: string) => {
    const fb = await import('./services/firebase');
    const res = await fb.sendResetPassword(email);
    if (res.ok) {
      notify(
        `Enlace para cambiar contraseña enviado a ${email}.`,
        'success'
      );
    } else {
      notify(res.error || 'No se pudo enviar el enlace.', 'error');
    }
  };

  const handleRegisterNewUser = async (payload: {
    fullName: string;
    email: string;
    password: string;
    role: UserRole;
  }): Promise<boolean> => {
    if (currentUser?.role !== 'admin') return false;
    const cleanEmail = payload.email.trim().toLowerCase();
    if (users.some((u) => (u.email || '').toLowerCase() === cleanEmail)) {
      notify('Ya existe un usuario registrado con ese correo.', 'error');
      return false;
    }

    const fb = await import('./services/firebase');
    const authRes = await fb.createUserAccountAsAdmin(
      cleanEmail,
      payload.password
    );
    if (!authRes.uid) {
      notify(
        authRes.error || 'No se pudo crear la cuenta en Firebase Auth.',
        'error'
      );
      return false;
    }

    const now = new Date().toISOString();
    const newUser: UserAccount = {
      uid: authRes.uid,
      email: cleanEmail,
      username: (cleanEmail.split('@')[0] || 'usuario').slice(0, 40),
      fullName: payload.fullName.trim(),
      role: payload.role,
      roleLabel: ROLE_LABELS[payload.role] || 'Usuario',
      isPrimaryAdmin: false,
      active: true,
      createdAt: now,
      updatedAt: now,
    };

    const saveRes = await fb.saveDocToCloud(
      COLLECTIONS.USERS,
      authRes.uid,
      newUser as unknown as Record<string, unknown>
    );
    if (!saveRes.ok) {
      notify(
        `Cuenta creada en Auth, pero falló Firestore: ${saveRes.error}`,
        'error'
      );
      return false;
    }

    setUsers((prev) => [...prev, newUser]);
    notify(
      `Usuario "${newUser.fullName}" creado con contraseña cifrada en Firebase.`,
      'success'
    );
    return true;
  };

  const handleDeleteUser = async (docId: string, label: string) => {
    if (currentUser?.role !== 'admin') return;
    if (!docId) {
      notify('No se encontró el identificador del usuario.', 'error');
      return;
    }
    if (docId === currentUser.uid) {
      notify('No puedes eliminar tu propia sesión activa.', 'error');
      return;
    }
    requestConfirm(
      'Revocar acceso de usuario',
      `¿Eliminar el acceso de "${label}" al Sistema Documental?`,
      async () => {
        const fb = await import('./services/firebase');
        const res = await fb.deleteDocFromCloud(COLLECTIONS.USERS, docId);
        if (!res.ok) {
          notify(
            `No se pudo eliminar de Firestore (${res.error}). Verifica que hayas publicado las últimas reglas.`,
            'error'
          );
          return;
        }
        setUsers((prev) =>
          prev.filter((u) => (u.id || u.uid || u.username) !== docId && u.uid !== docId)
        );
        notify('Usuario eliminado y acceso revocado.', 'info');
      },
      'Eliminar Usuario'
    );
  };

  // Workers directory handlers
  const mergeWorkerEntry = (
    existing: WorkerProfile | undefined,
    incoming: WorkerProfile
  ): WorkerProfile => {
    const cleanId = incoming.workerId.trim();
    const cleanName = incoming.workerName.trim();
    return {
      workerId: cleanId,
      workerName: cleanName || existing?.workerName || '',
      birthDate: incoming.birthDate || existing?.birthDate || '',
      workerAge: incoming.workerAge || existing?.workerAge || '',
      bloodType: incoming.bloodType || existing?.bloodType || '',
      workerRole: incoming.workerRole || existing?.workerRole || '',
      workArea: incoming.workArea || existing?.workArea || '',
      areaIdx:
        incoming.areaIdx !== undefined && incoming.areaIdx !== null
          ? incoming.areaIdx
          : (existing?.areaIdx ?? null),
      sexo: incoming.sexo || existing?.sexo || '',
      workerMedications: incoming.workerMedications || existing?.workerMedications || '',
      updatedAt: new Date().toISOString(),
    };
  };

  const handleUpsertWorker = useCallback(
    async (worker: WorkerProfile, silent = true) => {
      if (!worker.workerName || !worker.workerId) return;
      const cleanId = worker.workerId.trim();
      const existing = workersRef.current.find(
        (w) =>
          w.workerId === cleanId ||
          w.workerName.toLowerCase() === worker.workerName.trim().toLowerCase()
      );
      const entry = mergeWorkerEntry(existing, worker);

      setWorkers((prev) => {
        const idx = prev.findIndex(
          (w) =>
            w.workerId === cleanId ||
            w.workerName.toLowerCase() === entry.workerName.toLowerCase()
        );
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = entry;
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

  const handleBatchUpsertWorkers = useCallback(
    async (entries: WorkerProfile[]) => {
      if (!entries.length) return;
      const byId = new Map<string, WorkerProfile>();
      workersRef.current.forEach((w) => {
        if (w.workerId) byId.set(w.workerId.trim(), w);
      });

      const toSync: WorkerProfile[] = [];
      entries.forEach((inc) => {
        const cleanId = (inc.workerId || '').trim();
        const cleanName = (inc.workerName || '').trim();
        if (!cleanId || !cleanName) return;
        const existing =
          byId.get(cleanId) ||
          workersRef.current.find(
            (w) => w.workerName.trim().toLowerCase() === cleanName.toLowerCase()
          );
        const merged = mergeWorkerEntry(existing, inc);
        const changed =
          !existing ||
          existing.workerName !== merged.workerName ||
          existing.workerRole !== merged.workerRole ||
          (existing.workArea || '') !== (merged.workArea || '') ||
          (existing.workerAge || '') !== (merged.workerAge || '');

        byId.set(cleanId, merged);
        if (changed) toSync.push(merged);
      });

      if (toSync.length === 0) return;

      const updatedList = Array.from(byId.values()).sort((a, b) =>
        a.workerName.localeCompare(b.workerName)
      );
      setWorkers(updatedList);

      const fb = await import('./services/firebase');
      await fb.commitCloudBatch(
        toSync.map((entry) => ({
          type: 'set' as const,
          colName: COLLECTIONS.WORKERS,
          docId: entry.workerId,
          data: entry as unknown as Record<string, unknown>,
        }))
      );
    },
    []
  );

  const handleSaveMorbidityRecords = useCallback(
    async (nextRecords: Md19Record[], forceAllMonths = false) => {
      const prevRecords = morbidityRef.current;
      setMorbidityRecords(nextRecords);
      saveMorbidityToLocal(nextRecords);

      if (!currentUser || currentUser.role === 'supervisor') return;
      const fb = await import('./services/firebase');
      const ops = buildMorbidityCloudBatchOps(
        prevRecords,
        nextRecords,
        currentUser.email || currentUser.uid,
        forceAllMonths
      );
      if (ops.length > 0) {
        const res = await fb.commitCloudBatch(ops);
        if (!res.ok) {
          notify(`Guardado localmente. Error al sincronizar Firebase: ${res.error}`, 'error');
        }
      }
    },
    [currentUser, notify]
  );

  const handleSaveImmunizationWorkers = useCallback(
    async (nextWorkers: VaccineWorkerRecord[]) => {
      setImmunizationWorkers(nextWorkers);
      saveImmunizationsToLocal(nextWorkers);

      if (!currentUser || currentUser.role === 'supervisor') return;
      const fb = await import('./services/firebase');
      const { ops, newChunkCount } = buildImmunizationsCloudBatchOps(
        nextWorkers,
        immChunkCountRef.current,
        currentUser.email || currentUser.uid
      );
      immChunkCountRef.current = newChunkCount;
      if (ops.length > 0) {
        const res = await fb.commitCloudBatch(ops);
        if (!res.ok) {
          notify(`Guardado localmente. Error al sincronizar Firebase: ${res.error}`, 'error');
        }
      }
    },
    [currentUser, notify]
  );

  const handleSyncVaccineFromMorbidity = useCallback(
    async (payload: {
      workerName: string;
      fecha: string;
      cargo?: string;
      area?: string;
      hep?: boolean;
      tet?: boolean;
      tif?: boolean;
    }) => {
      const cleanName = payload.workerName.trim().toUpperCase();
      const fecha = (payload.fecha || '').trim();
      if (!cleanName || !fecha) return;
      if (!payload.hep && !payload.tet && !payload.tif) return;

      const list = immunizationRef.current;
      const idx = list.findIndex((w) => w.nombre.trim().toUpperCase() === cleanName);
      if (idx < 0) return;

      const target = { ...list[idx] };
      let changed = false;

      const fillNextSlot = (arr: string[]) => {
        const copy = [...arr];
        if (copy.some((v) => v.trim() === fecha)) return copy;
        const emptyIdx = copy.findIndex((v) => !v || !v.trim());
        if (emptyIdx >= 0) {
          copy[emptyIdx] = fecha;
          changed = true;
        }
        return copy;
      };

      if (payload.hep) target.hep = fillNextSlot(target.hep);
      if (payload.tet) target.tet = fillNextSlot(target.tet);
      if (payload.tif) target.tif = fillNextSlot(target.tif);

      if (!changed) return;

      const nextList = list.map((w, i) => (i === idx ? target : w));
      await handleSaveImmunizationWorkers(nextList);
      notify(`Vacuna de ${cleanName} sincronizada también en Inmunizaciones.`, 'info');
    },
    [handleSaveImmunizationWorkers, notify]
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
    safeWriteJson(STORAGE_KEYS.PROTOCOLS, templates);
    try {
      const fb = await import('./services/firebase');
      const res = await fb.saveDocToCloud(COLLECTIONS.CONFIG, PROTOCOLS_DOC_ID, {
        ...templates,
        updatedAt: new Date().toISOString(),
      });
      if (!res.ok) {
        notify(
          `Guardado en este dispositivo, pero no se pudo sincronizar en la nube (${res.error}).`,
          'info'
        );
      }
    } catch {
      // localStorage already saved
    }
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
      immunizations:
        draftNavLabels.immunizations.trim() || DEFAULT_NAV_LABELS.immunizations,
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
      id: 'immunizations',
      label: navLabels.immunizations,
      icon: Syringe,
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
        <LoginScreen
          isLoadingSession={!authReady}
          externalError={authError}
          onSignInEmail={handleSignInEmail}
          onRegisterFirstAdmin={handleRegisterFirstAdmin}
          onSignInGoogle={handleSignInGoogle}
          onResetPassword={handleResetPassword}
        />
        <OfflineIndicator />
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
            <PWAInstallButton />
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
                workers={workers}
                morbidityRecords={morbidityRecords}
                immunizationWorkers={immunizationWorkers}
                navLabels={navLabels}
                canCreate={canEdit}
                onNewEvaluation={() => openNewCertificate(null)}
                onViewAllRecords={() => setActiveTab('records')}
                onOpenMorbidity={() => setActiveTab('morbidity')}
                onOpenImmunizations={() => setActiveTab('immunizations')}
                onOpenWorkers={() => setActiveTab('workers')}
              />
            )}

            {activeTab === 'certificate-form' && (
              <CertificateForm
                key={editingCert?.id || prefillWorker?.workerId || 'new-cert'}
                initialCert={editingCert}
                prefillWorker={prefillWorker}
                records={records}
                isDark={isDark}
                nextRegNumber={nextRegNumber}
                workers={workers}
                protocolTemplates={protocolTemplates}
                currentUser={currentUser}
                onSaveTemplates={handleSaveTemplates}
                onRestoreDefaultTemplates={handleRestoreDefaultTemplates}
                onSaveCertificate={handleSaveCertificate}
                onOpenPreview={(cert) => setPreviewCert(cert)}
                onDownloadPdf={(cert) => {
                  void downloadPdfAsync(cert);
                }}
                onViewAllRecords={() => setActiveTab('records')}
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
                records={morbidityRecords}
                sharedWorkers={workers}
                immunizationWorkers={immunizationWorkers}
                canEdit={canEdit}
                isDark={isDark}
                onSaveRecords={handleSaveMorbidityRecords}
                onSyncWorkerProfile={(w) => handleUpsertWorker(w, true)}
                onSyncVaccineFromMorbidity={handleSyncVaccineFromMorbidity}
                onRequestConfirm={requestConfirm}
                onNotify={notify}
              />
            )}

            {activeTab === 'immunizations' && (
              <ImmunizationsView
                workers={immunizationWorkers}
                sharedWorkers={workers}
                canEdit={canEdit}
                isDark={isDark}
                onSaveWorkers={handleSaveImmunizationWorkers}
                onSyncWorkerProfile={(w) => {
                  const areaMatch = findWorkAreaByLabel(w.workArea);
                  return handleUpsertWorker(
                    {
                      ...w,
                      workArea: areaMatch.label || w.workArea,
                      areaIdx: areaMatch.idx ?? w.areaIdx ?? null,
                    },
                    true
                  );
                }}
                onBatchSyncWorkers={handleBatchUpsertWorkers}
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
                currentUserUid={currentUser.uid}
                onRegisterUser={handleRegisterNewUser}
                onOpenEditUser={(u) => setEditingUserModal(u)}
                onSendPasswordReset={handleSendUserPasswordReset}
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
            isSelf={editingUserModal.uid === currentUser.uid}
            canManageRoles={isAdmin}
            onClose={() => setEditingUserModal(null)}
            onSaveProfile={handleSaveProfileEdit}
            onChangeOwnPassword={handleChangeOwnPassword}
            onSendPasswordReset={handleSendUserPasswordReset}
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

      <OfflineIndicator />

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) =>
          setToasts((prev) => prev.filter((t) => t.id !== id))
        }
      />
    </div>
  );
}
