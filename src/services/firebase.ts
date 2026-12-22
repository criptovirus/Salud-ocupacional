import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
  sendPasswordResetEmail,
  updatePassword,
  EmailAuthProvider,
  reauthenticateWithCredential,
  type Auth,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  collection,
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  onSnapshot,
  writeBatch,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';

const firebaseConfig = {
  apiKey: 'AIzaSyAqoJnIwYDwWMDJLX9fzjmh9-m8x24X7dQ',
  authDomain: 'aptos-medicos.firebaseapp.com',
  projectId: 'aptos-medicos',
  storageBucket: 'aptos-medicos.firebasestorage.app',
  messagingSenderId: '128962935915',
  appId: '1:128962935915:web:544592aa128bb4d855852e',
  measurementId: 'G-36DQNJ0N6H',
};

export const COLLECTIONS = {
  CERTIFICATES: 'evaluaciones_alto_riesgo',
  PUBLIC_CERTS: 'certificados_publicos',
  PUBLIC_BOTIQUINES: 'botiquines_publicos',
  USERS: 'usuarios_autorizados',
  WORKERS: 'trabajadores_pecs',
  CONFIG: 'configuracion_sso',
  MORBIDITY: 'morbilidad_mensual',
} as const;

export const PROTOCOLS_DOC_ID = 'protocolos_medicos_personalizados';
export const AUTH_BOOTSTRAP_DOC_ID = 'auth_bootstrap';

let appInstance: FirebaseApp | null = null;
let dbInstance: Firestore | null = null;
let authInstance: Auth | null = null;

function ensureApp(): FirebaseApp | null {
  if (appInstance) return appInstance;
  try {
    appInstance = getApps().find((a) => a.name === '[DEFAULT]') || initializeApp(firebaseConfig);
    return appInstance;
  } catch (err) {
    console.error('Firebase init failed:', err);
    return null;
  }
}

export function getDb(): Firestore | null {
  if (dbInstance) return dbInstance;
  const app = ensureApp();
  if (!app) return null;
  try {
    dbInstance = initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    });
    return dbInstance;
  } catch {
    try {
      dbInstance = getFirestore(app);
      return dbInstance;
    } catch (err) {
      console.error('Firestore init failed:', err);
      return null;
    }
  }
}

export function getFirebaseAuth(): Auth | null {
  if (authInstance) return authInstance;
  const app = ensureApp();
  if (!app) return null;
  try {
    authInstance = getAuth(app);
    return authInstance;
  } catch (err) {
    console.error('Firebase Auth init failed:', err);
    return null;
  }
}

export function formatAuthError(err: unknown): string {
  const e = err as { code?: string; message?: string };
  const code = e?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Correo o contraseña incorrectos.';
    case 'auth/invalid-email':
      return 'Ingresa un correo electrónico válido.';
    case 'auth/email-already-in-use':
      return 'Ese correo ya está registrado en Firebase Authentication.';
    case 'auth/weak-password':
      return 'La contraseña debe tener al menos 6 caracteres.';
    case 'auth/too-many-requests':
      return 'Demasiados intentos fallidos. Espera unos minutos o restablece tu contraseña.';
    case 'auth/popup-closed-by-user':
      return 'Se cerró la ventana de inicio de sesión con Google.';
    case 'auth/operation-not-allowed':
      return 'Activa este método de inicio de sesión en Firebase Console → Authentication → Sign-in method.';
    case 'auth/unauthorized-domain':
      return `Autoriza el dominio "${typeof window !== 'undefined' ? window.location.hostname : ''}" en Firebase Console → Authentication → Settings → Authorized domains.`;
    case 'auth/requires-recent-login':
      return 'Por seguridad, vuelve a ingresar tu contraseña actual para confirmar el cambio.';
    default:
      return e?.message || 'Error de autenticación con Firebase.';
  }
}

export function subscribeAuthState(
  callback: (user: FirebaseUser | null) => void
): Unsubscribe | null {
  const auth = getFirebaseAuth();
  if (!auth) return null;
  return onAuthStateChanged(auth, callback);
}

export async function signInWithEmail(
  email: string,
  password: string
): Promise<{ user?: FirebaseUser; error?: string }> {
  const auth = getFirebaseAuth();
  if (!auth) return { error: 'Firebase Auth no inicializado.' };
  try {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    return { user: cred.user };
  } catch (err) {
    return { error: formatAuthError(err) };
  }
}

export async function registerAuthAccount(
  email: string,
  password: string
): Promise<{ user?: FirebaseUser; error?: string }> {
  const auth = getFirebaseAuth();
  if (!auth) return { error: 'Firebase Auth no inicializado.' };
  try {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    return { user: cred.user };
  } catch (err) {
    return { error: formatAuthError(err) };
  }
}

export async function signInWithGoogle(): Promise<{
  user?: FirebaseUser;
  error?: string;
}> {
  const auth = getFirebaseAuth();
  if (!auth) return { error: 'Firebase Auth no inicializado.' };
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const cred = await signInWithPopup(auth, provider);
    return { user: cred.user };
  } catch (err) {
    return { error: formatAuthError(err) };
  }
}

export async function createUserAccountAsAdmin(
  email: string,
  password: string
): Promise<{ uid?: string; linkedExisting?: boolean; error?: string }> {
  const cleanEmail = email.trim();
  const secondaryName = 'admin-user-provisioner';
  const secondaryApp =
    getApps().find((a) => a.name === secondaryName) ||
    initializeApp(firebaseConfig, secondaryName);
  const secondaryAuth = getAuth(secondaryApp);

  try {
    const cred = await createUserWithEmailAndPassword(
      secondaryAuth,
      cleanEmail,
      password
    );
    const uid = cred.user.uid;
    await signOut(secondaryAuth);
    return { uid, linkedExisting: false };
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/email-already-in-use') {
      try {
        const existingCred = await signInWithEmailAndPassword(
          secondaryAuth,
          cleanEmail,
          password
        );
        const uid = existingCred.user.uid;
        await signOut(secondaryAuth);
        return { uid, linkedExisting: true };
      } catch {
        return {
          error:
            'Ese correo ya existe en Firebase Authentication y la contraseña ingresada no coincide. Usa su contraseña actual o la opción "Vincular por UID".',
        };
      }
    }
    return { error: formatAuthError(err) };
  }
}

export async function sendResetPassword(
  email: string
): Promise<{ ok: boolean; error?: string }> {
  const auth = getFirebaseAuth();
  if (!auth) return { ok: false, error: 'Firebase Auth no inicializado.' };
  try {
    await sendPasswordResetEmail(auth, email.trim());
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatAuthError(err) };
  }
}

export async function updateOwnAuthPassword(
  currentPassword: string,
  newPassword: string
): Promise<{ ok: boolean; error?: string }> {
  const auth = getFirebaseAuth();
  const user = auth?.currentUser;
  if (!user || !user.email) {
    return { ok: false, error: 'No hay una sesión activa con correo y contraseña.' };
  }
  try {
    const cred = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, cred);
    await updatePassword(user, newPassword);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatAuthError(err) };
  }
}

export async function logoutFirebase(): Promise<void> {
  const auth = getFirebaseAuth();
  if (!auth) return;
  try {
    await signOut(auth);
  } catch (err) {
    console.warn('Sign out warning:', err);
  }
}

export async function getDocFromCloud<T>(
  colName: string,
  docId: string
): Promise<{ exists: boolean; data: T | null; error?: string }> {
  const db = getDb();
  if (!db) return { exists: false, data: null, error: 'Sin conexión' };
  try {
    const snap = await getDoc(doc(db, colName, docId));
    return {
      exists: snap.exists(),
      data: snap.exists() ? ({ id: snap.id, ...snap.data() } as T) : null,
    };
  } catch (err: unknown) {
    const e = err as { code?: string; message?: string };
    return {
      exists: false,
      data: null,
      error: e.code || e.message || 'Error al consultar',
    };
  }
}

export async function verifyCloudConnection(): Promise<{ ok: boolean; error?: string }> {
  const db = getDb();
  if (!db) return { ok: false, error: 'Firebase no inicializado' };
  try {
    await setDoc(doc(db, '_verificacion', 'ping'), {
      fecha: new Date().toISOString(),
      app: 'Sistema Documental SSO',
    });
    return { ok: true };
  } catch (err: unknown) {
    const e = err as { code?: string; message?: string };
    return { ok: false, error: e.code || e.message || 'Error de conexión' };
  }
}

export async function saveDocToCloud(
  colName: string,
  docId: string,
  data: Record<string, unknown>
): Promise<{ ok: boolean; error?: string }> {
  const db = getDb();
  if (!db) return { ok: false, error: 'Sin conexión' };
  try {
    await setDoc(doc(db, colName, docId), data);
    return { ok: true };
  } catch (err: unknown) {
    const e = err as { code?: string; message?: string };
    return { ok: false, error: e.code || e.message || 'Error al guardar' };
  }
}

export async function patchDocToCloud(
  colName: string,
  docId: string,
  data: Record<string, unknown>
): Promise<{ ok: boolean; error?: string }> {
  const db = getDb();
  if (!db) return { ok: false, error: 'Sin conexión' };
  try {
    await setDoc(doc(db, colName, docId), data, { merge: true });
    return { ok: true };
  } catch (err: unknown) {
    const e = err as { code?: string; message?: string };
    return { ok: false, error: e.code || e.message || 'Error al actualizar' };
  }
}

export function sanitizeForFirestore<T>(value: T): T {
  if (value === null || value === undefined) return '' as unknown as T;
  if (value instanceof Date) {
    return (Number.isNaN(value.getTime()) ? '' : value.toISOString()) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) =>
      item === undefined ? null : sanitizeForFirestore(item)
    ) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    Object.entries(value as Record<string, unknown>).forEach(([k, v]) => {
      if (v === undefined || typeof v === 'function' || typeof v === 'symbol') return;
      out[k] = v === null ? null : sanitizeForFirestore(v);
    });
    return out as T;
  }
  return value;
}

export interface CloudBatchOp {
  type: 'set' | 'delete';
  colName: string;
  docId: string;
  data?: Record<string, unknown>;
}

export async function commitCloudBatch(
  ops: CloudBatchOp[]
): Promise<{ ok: boolean; error?: string }> {
  const db = getDb();
  if (!db) return { ok: false, error: 'Sin conexión a Firestore' };
  if (ops.length === 0) return { ok: true };

  try {
    const CHUNK_SIZE = 420;
    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const slice = ops.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      slice.forEach((op) => {
        const ref = doc(db, op.colName, op.docId);
        if (op.type === 'delete') {
          batch.delete(ref);
        } else {
          batch.set(ref, sanitizeForFirestore(op.data || {}));
        }
      });
      await batch.commit();
    }
    return { ok: true };
  } catch (err: unknown) {
    const e = err as { code?: string; message?: string };
    return {
      ok: false,
      error: e.code || e.message || 'Error al sincronizar lote en Firestore',
    };
  }
}

export async function deleteDocFromCloud(
  colName: string,
  docId: string
): Promise<{ ok: boolean; error?: string }> {
  const db = getDb();
  if (!db) return { ok: false, error: 'Sin conexión a Firestore' };
  try {
    await deleteDoc(doc(db, colName, docId));
    return { ok: true };
  } catch (err: unknown) {
    const e = err as { code?: string; message?: string };
    console.warn('Cloud delete warning:', err);
    return { ok: false, error: e.code || e.message || 'Error al eliminar' };
  }
}

export function subscribeCollection<T>(
  colName: string,
  onData: (items: T[]) => void,
  onError?: (errCode: string) => void
): Unsubscribe | null {
  const db = getDb();
  if (!db) return null;
  return onSnapshot(
    collection(db, colName),
    (snap) => {
      const items: T[] = [];
      snap.forEach((d) => {
        items.push({ id: d.id, ...d.data() } as T);
      });
      onData(items);
    },
    (err) => {
      if (onError) onError(err.code || err.message);
    }
  );
}

export function subscribeDoc<T>(
  colName: string,
  docId: string,
  onData: (data: T | null) => void
): Unsubscribe | null {
  const db = getDb();
  if (!db) return null;
  return onSnapshot(
    doc(db, colName, docId),
    (snap) => {
      onData(snap.exists() ? (snap.data() as T) : null);
    },
    () => {}
  );
}
