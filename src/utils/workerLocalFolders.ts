export const WORKER_SUBFOLDERS = [
  '1. EXAMENES OCUPACIONALES',
  '2. CERTIFICADOS MEDICOS DE REPOSO',
  '3. HCU Y CERTIFICADOS FIRMADOS',
] as const;

const IDB_NAME = 'sdso_local_folders_db';
const IDB_VERSION = 1;
const STORE_NAME = 'handles';
const BASE_DIR_KEY = 'workers_base_dir';

type FsPermissionState = 'granted' | 'prompt' | 'denied';

interface DirectoryHandleWithPermissions extends FileSystemDirectoryHandle {
  queryPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<FsPermissionState>;
  requestPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<FsPermissionState>;
}

interface WindowWithDirectoryPicker extends Window {
  showDirectoryPicker?: (options?: {
    id?: string;
    mode?: 'read' | 'readwrite';
    startIn?: 'desktop' | 'documents' | 'downloads' | 'music' | 'pictures' | 'videos';
  }) => Promise<FileSystemDirectoryHandle>;
}

export function isFileSystemAccessSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return typeof (window as WindowWithDirectoryPicker).showDirectoryPicker === 'function';
}

export function sanitizeFolderName(raw: string): string {
  const cleaned = String(raw || '')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '');
  if (!cleaned) return 'TRABAJADOR_SIN_NOMBRE';
  return cleaned.slice(0, 120).replace(/[. ]+$/g, '') || 'TRABAJADOR_SIN_NOMBRE';
}

function openFoldersDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadSavedBaseDirectoryHandle(): Promise<FileSystemDirectoryHandle | null> {
  const db = await openFoldersDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(BASE_DIR_KEY);
      req.onsuccess = () => {
        resolve((req.result as FileSystemDirectoryHandle) || null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveBaseDirectoryHandle(
  handle: FileSystemDirectoryHandle
): Promise<void> {
  const db = await openFoldersDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(handle, BASE_DIR_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearSavedBaseDirectoryHandle(): Promise<void> {
  const db = await openFoldersDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(BASE_DIR_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getDirectoryPermissionState(
  handle: FileSystemDirectoryHandle
): Promise<FsPermissionState> {
  try {
    const h = handle as DirectoryHandleWithPermissions;
    if (typeof h.queryPermission === 'function') {
      return await h.queryPermission({ mode: 'readwrite' });
    }
    return 'granted';
  } catch {
    return 'prompt';
  }
}

export async function ensureDirectoryWritePermission(
  handle: FileSystemDirectoryHandle
): Promise<boolean> {
  try {
    const h = handle as DirectoryHandleWithPermissions;
    if (typeof h.queryPermission === 'function') {
      const current = await h.queryPermission({ mode: 'readwrite' });
      if (current === 'granted') return true;
    }
    if (typeof h.requestPermission === 'function') {
      const next = await h.requestPermission({ mode: 'readwrite' });
      return next === 'granted';
    }
    return true;
  } catch {
    return false;
  }
}

export async function pickBaseDirectory(): Promise<FileSystemDirectoryHandle> {
  const picker = (window as WindowWithDirectoryPicker).showDirectoryPicker;
  if (typeof picker !== 'function') {
    throw new Error(
      'Tu navegador no permite elegir carpetas locales. Usa Google Chrome o Microsoft Edge.'
    );
  }
  const handle = await picker({
    id: 'sdso-workers-folder',
    mode: 'readwrite',
    startIn: 'documents',
  });
  await saveBaseDirectoryHandle(handle);
  return handle;
}

export interface CreateWorkerFolderResult {
  ok: boolean;
  folderName: string;
  reason?: 'permission' | 'error';
  message?: string;
}

export async function createWorkerFolderStructure(
  baseHandle: FileSystemDirectoryHandle,
  workerName: string
): Promise<CreateWorkerFolderResult> {
  const folderName = sanitizeFolderName(workerName);
  try {
    const hasPermission = await ensureDirectoryWritePermission(baseHandle);
    if (!hasPermission) {
      return {
        ok: false,
        folderName,
        reason: 'permission',
        message: 'Permiso de escritura pendiente en la carpeta seleccionada.',
      };
    }

    const workerDir = await baseHandle.getDirectoryHandle(folderName, {
      create: true,
    });
    for (const sub of WORKER_SUBFOLDERS) {
      await workerDir.getDirectoryHandle(sub, { create: true });
    }

    return { ok: true, folderName };
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'No se pudieron crear las carpetas locales.';
    return {
      ok: false,
      folderName,
      reason: 'error',
      message: msg,
    };
  }
}
