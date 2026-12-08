import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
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
  USERS: 'usuarios_autorizados',
  WORKERS: 'trabajadores_pecs',
  CONFIG: 'configuracion_sso',
  MORBIDITY: 'morbilidad_mensual',
} as const;

export const PROTOCOLS_DOC_ID = 'protocolos_medicos_personalizados';

let appInstance: FirebaseApp | null = null;
let dbInstance: Firestore | null = null;

export function getDb(): Firestore | null {
  if (dbInstance) return dbInstance;
  try {
    appInstance = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
    dbInstance = getFirestore(appInstance);
    return dbInstance;
  } catch (err) {
    console.error('Firebase init failed:', err);
    return null;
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

export async function deleteDocFromCloud(colName: string, docId: string): Promise<void> {
  const db = getDb();
  if (!db) return;
  try {
    await deleteDoc(doc(db, colName, docId));
  } catch (err) {
    console.warn('Cloud delete warning:', err);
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
