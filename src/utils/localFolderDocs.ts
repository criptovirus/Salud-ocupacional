export type LocalDocKind = 'pdf' | 'excel' | 'word' | 'image' | 'other';

export interface LocalFolderDocEntry {
  id: string;
  name: string;
  relativePath: string;
  folderPath: string;
  kind: LocalDocKind;
  ext: string;
  size: number;
  lastModified: number;
  file?: File;
  fileHandle?: FileSystemFileHandle;
  sessionOnly?: boolean;
}

export interface ParsedExcelSheet {
  name: string;
  rows: string[][];
}

export interface ParsedWordPreview {
  html: string;
  isLegacyDoc: boolean;
  warnings: string[];
}

export interface StyledExcelCell {
  row: number;
  col: number;
  value: string;
  originalValue: string;
  isFormula?: boolean;
  bgColor?: string;
  textColor?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  fontSize?: number;
  align?: 'left' | 'center' | 'right';
  vAlign?: 'top' | 'middle' | 'bottom';
  wrapText?: boolean;
  borderTop?: boolean;
  borderRight?: boolean;
  borderBottom?: boolean;
  borderLeft?: boolean;
  colSpan?: number;
  rowSpan?: number;
  hiddenByMerge?: boolean;
}

export interface StyledExcelSheet {
  name: string;
  colWidths: number[];
  rowHeights: number[];
  grid: StyledExcelCell[][];
}

export interface WordXmlParagraph {
  id: string;
  path: number[];
  text: string;
  originalText: string;
  align?: 'left' | 'center' | 'right' | 'justify';
  bold?: boolean;
  isHeading?: boolean;
  fontSize?: number;
  color?: string;
  isBullet?: boolean;
}

export interface WordXmlTableCell {
  colSpan: number;
  rowSpan: number;
  hiddenByMerge?: boolean;
  bgColor?: string;
  paragraphs: WordXmlParagraph[];
}

export type WordXmlBlock =
  | { kind: 'paragraph'; paragraph: WordXmlParagraph }
  | { kind: 'table'; id: string; rows: WordXmlTableCell[][] };

const SUPPORTED_EXT_MAP: Record<string, LocalDocKind> = {
  pdf: 'pdf',
  xlsx: 'excel',
  xls: 'excel',
  xlsm: 'excel',
  xlsb: 'excel',
  ods: 'excel',
  csv: 'excel',
  docx: 'word',
  doc: 'word',
  odt: 'word',
  rtf: 'word',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  webp: 'image',
  gif: 'image',
  bmp: 'image',
  tif: 'image',
  tiff: 'image',
  heic: 'image',
  heif: 'image',
  svg: 'image',
  avif: 'image',
};

const IDB_DB_NAME = 'pecs_local_folder_handles_v1';
const IDB_STORE_NAME = 'handles';
const IDB_DOCS_STORE_NAME = 'worker_docs';
const IDB_DB_VERSION = 2;
const IDB_KEY_PREFIX = 'clinical_history_worker_';
const SAVED_FOLDER_NAME_PREFIX = 'pecs_local_folder_name_v2_';
export const MASTER_FOLDER_IDB_KEY = '__master_root__';
const MASTER_FOLDER_NAME_KEY = 'pecs_master_folder_name_v1';

function getWorkerHandleKey(workerId: string): string {
  const clean = String(workerId || '').trim();
  return clean ? `${IDB_KEY_PREFIX}${clean}` : `${IDB_KEY_PREFIX}default`;
}

export function saveMasterFolderName(name: string): void {
  try {
    if (name.trim()) {
      localStorage.setItem(MASTER_FOLDER_NAME_KEY, name.trim());
    } else {
      localStorage.removeItem(MASTER_FOLDER_NAME_KEY);
    }
  } catch {
    // ignore
  }
}

export function loadMasterFolderName(): string {
  try {
    return localStorage.getItem(MASTER_FOLDER_NAME_KEY) || '';
  } catch {
    return '';
  }
}

export function saveLastFolderNameToLocal(workerId: string, name: string): void {
  try {
    const cleanId = String(workerId || '').trim();
    if (!cleanId) return;
    const key = `${SAVED_FOLDER_NAME_PREFIX}${cleanId}`;
    if (name.trim()) {
      localStorage.setItem(key, name.trim());
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore
  }
}

export function loadLastFolderNameFromLocal(workerId: string): string {
  try {
    const cleanId = String(workerId || '').trim();
    if (!cleanId) return '';
    return localStorage.getItem(`${SAVED_FOLDER_NAME_PREFIX}${cleanId}`) || '';
  } catch {
    return '';
  }
}

const IGNORED_OS_EXTS = new Set(['lnk', 'url', 'tmp', 'bak', 'part', 'crdownload', 'ini', 'db']);

export function detectLocalDocKind(filename: string): {
  kind: LocalDocKind;
  ext: string;
} | null {
  const clean = String(filename || '').trim();
  if (!clean || clean.startsWith('.') || clean.startsWith('~$') || clean.startsWith('~')) {
    return null;
  }
  const lower = clean.toLowerCase();
  if (lower === 'thumbs.db' || lower === 'desktop.ini' || lower === 'icon\r') return null;
  const dotIdx = lower.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx === lower.length - 1) {
    return { kind: 'other', ext: 'archivo' };
  }
  const ext = lower.slice(dotIdx + 1);
  if (IGNORED_OS_EXTS.has(ext)) return null;
  const kind = SUPPORTED_EXT_MAP[ext] || 'other';
  return { kind, ext };
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function normalizeMatchText(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const SPANISH_STOPWORDS = new Set(['DE', 'DEL', 'LA', 'LAS', 'LOS', 'Y', 'E', 'EN']);

function extractNameTokens(raw: string): string[] {
  return normalizeMatchText(raw)
    .split(' ')
    .filter((tok) => tok.length >= 2 && !SPANISH_STOPWORDS.has(tok));
}

export function matchLocalDocToWorker(
  entry: Pick<LocalFolderDocEntry, 'name' | 'relativePath' | 'folderPath'>,
  workerName: string,
  workerId: string
): { matched: boolean; score: number; matchedFolder?: string } {
  const cleanId = normalizeMatchText(workerId).replace(/\s+/g, '');
  const compactPath = normalizeMatchText(entry.relativePath).replace(/\s+/g, '');

  if (cleanId.length >= 5 && compactPath.includes(cleanId)) {
    return {
      matched: true,
      score: 100,
      matchedFolder: entry.folderPath || undefined,
    };
  }

  const workerTokens = extractNameTokens(workerName);
  if (workerTokens.length === 0) return { matched: false, score: 0 };

  const requiredHits = workerTokens.length === 1 ? 1 : 2;
  const segments = entry.relativePath.split('/').filter(Boolean);

  // Check folder segments first (e.g., subfolder named after the worker)
  for (let i = 0; i < segments.length - 1; i++) {
    const segNorm = ` ${normalizeMatchText(segments[i])} `;
    let hits = 0;
    workerTokens.forEach((tok) => {
      if (segNorm.includes(` ${tok} `)) hits += 1;
    });
    if (hits >= requiredHits || (hits === 1 && workerTokens.length <= 2 && segNorm.trim().length >= 4)) {
      const bonus = hits === workerTokens.length ? 30 : 0;
      return {
        matched: true,
        score: 50 + hits * 10 + bonus,
        matchedFolder: segments.slice(0, i + 1).join('/'),
      };
    }
  }

  // Fallback: match against full relativePath + filename
  const fullNorm = ` ${normalizeMatchText(entry.relativePath)} `;
  let fullHits = 0;
  workerTokens.forEach((tok) => {
    if (fullNorm.includes(` ${tok} `)) fullHits += 1;
  });
  if (fullHits >= requiredHits) {
    return {
      matched: true,
      score: 20 + fullHits * 10,
      matchedFolder: entry.folderPath || undefined,
    };
  }

  return { matched: false, score: 0 };
}

export function isDirectoryPickerSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker ===
      'function'
  );
}

function openHandlesDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_DB_NAME, IDB_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
        db.createObjectStore(IDB_STORE_NAME);
      }
      if (!db.objectStoreNames.contains(IDB_DOCS_STORE_NAME)) {
        db.createObjectStore(IDB_DOCS_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

export interface StoredWorkerLocalDocRecord {
  id: string;
  name: string;
  relativePath: string;
  folderPath: string;
  kind: LocalDocKind;
  ext: string;
  size: number;
  lastModified: number;
  sessionOnly?: boolean;
  fileBlob?: Blob;
  mimeType?: string;
}

export interface StoredWorkerLocalCache {
  folderName: string;
  connectionMode: 'none' | 'input-tree' | 'fs-api';
  folders: string[];
  docs: StoredWorkerLocalDocRecord[];
}

export async function saveWorkerLocalCacheToIDB(
  workerId: string,
  payload: {
    folderName: string;
    connectionMode: 'none' | 'input-tree' | 'fs-api';
    folders: string[];
    entries: LocalFolderDocEntry[];
  }
): Promise<void> {
  try {
    const cleanId = String(workerId || '').trim();
    if (!cleanId) return;
    const docs: StoredWorkerLocalDocRecord[] = [];
    for (const entry of payload.entries) {
      let fileBlob: Blob | undefined = entry.file;
      if (!fileBlob && entry.fileHandle) {
        try {
          fileBlob = await entry.fileHandle.getFile();
        } catch {
          // skip unreadable handle
        }
      }
      docs.push({
        id: entry.id,
        name: entry.name,
        relativePath: entry.relativePath,
        folderPath: entry.folderPath,
        kind: entry.kind,
        ext: entry.ext,
        size: entry.size,
        lastModified: entry.lastModified,
        sessionOnly: entry.sessionOnly,
        fileBlob,
        mimeType: entry.file?.type || '',
      });
    }
    const db = await openHandlesDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_DOCS_STORE_NAME, 'readwrite');
      tx.objectStore(IDB_DOCS_STORE_NAME).put(
        {
          folderName: payload.folderName,
          connectionMode: payload.connectionMode,
          folders: payload.folders,
          docs,
        } satisfies StoredWorkerLocalCache,
        getWorkerHandleKey(cleanId)
      );
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore IDB quota/serialization errors silently
  }
}

export async function loadWorkerLocalCacheFromIDB(workerId: string): Promise<{
  folderName: string;
  connectionMode: 'none' | 'input-tree' | 'fs-api';
  folders: string[];
  entries: LocalFolderDocEntry[];
} | null> {
  try {
    const cleanId = String(workerId || '').trim();
    if (!cleanId) return null;
    const db = await openHandlesDb();
    const raw = await new Promise<StoredWorkerLocalCache | null>((resolve) => {
      const tx = db.transaction(IDB_DOCS_STORE_NAME, 'readonly');
      const req = tx.objectStore(IDB_DOCS_STORE_NAME).get(getWorkerHandleKey(cleanId));
      req.onsuccess = () => resolve((req.result as StoredWorkerLocalCache) || null);
      req.onerror = () => resolve(null);
    });
    db.close();
    if (!raw) return null;

    const entries: LocalFolderDocEntry[] = (raw.docs || []).map((d) => {
      const fileObj = d.fileBlob
        ? new File([d.fileBlob], d.name, {
            type: d.mimeType || d.fileBlob.type || 'application/octet-stream',
            lastModified: d.lastModified || Date.now(),
          })
        : undefined;
      return {
        id: d.id,
        name: d.name,
        relativePath: d.relativePath,
        folderPath: d.folderPath,
        kind: d.kind,
        ext: d.ext,
        size: d.size,
        lastModified: d.lastModified,
        sessionOnly: d.sessionOnly,
        file: fileObj,
      };
    });

    return {
      folderName: raw.folderName || '',
      connectionMode: raw.connectionMode || 'none',
      folders: raw.folders || [],
      entries,
    };
  } catch {
    return null;
  }
}

export async function clearWorkerLocalCacheFromIDB(workerId: string): Promise<void> {
  try {
    const cleanId = String(workerId || '').trim();
    if (!cleanId) return;
    const db = await openHandlesDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_DOCS_STORE_NAME, 'readwrite');
      tx.objectStore(IDB_DOCS_STORE_NAME).delete(getWorkerHandleKey(cleanId));
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // ignore
  }
}

export async function saveDirectoryHandleToIndexedDB(
  handle: FileSystemDirectoryHandle,
  workerId: string
): Promise<void> {
  try {
    const cleanId = String(workerId || '').trim();
    if (!cleanId) return;
    const db = await openHandlesDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      tx.objectStore(IDB_STORE_NAME).put(handle, getWorkerHandleKey(cleanId));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore IDB errors silently
  }
}

export async function loadSavedDirectoryHandle(
  workerId: string
): Promise<FileSystemDirectoryHandle | null> {
  try {
    const cleanId = String(workerId || '').trim();
    if (!cleanId) return null;
    const db = await openHandlesDb();
    const handle = await new Promise<FileSystemDirectoryHandle | null>((resolve) => {
      const tx = db.transaction(IDB_STORE_NAME, 'readonly');
      const req = tx.objectStore(IDB_STORE_NAME).get(getWorkerHandleKey(cleanId));
      req.onsuccess = () => resolve((req.result as FileSystemDirectoryHandle) || null);
      req.onerror = () => resolve(null);
    });
    db.close();
    return handle;
  } catch {
    return null;
  }
}

export async function clearSavedDirectoryHandle(workerId: string): Promise<void> {
  try {
    const cleanId = String(workerId || '').trim();
    if (!cleanId) return;
    const db = await openHandlesDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      tx.objectStore(IDB_STORE_NAME).delete(getWorkerHandleKey(cleanId));
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // ignore
  }
}

export async function saveMasterDirectoryHandleToIDB(
  handle: FileSystemDirectoryHandle
): Promise<void> {
  try {
    const db = await openHandlesDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      tx.objectStore(IDB_STORE_NAME).put(handle, MASTER_FOLDER_IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore IDB errors silently
  }
}

export async function loadMasterDirectoryHandle(): Promise<FileSystemDirectoryHandle | null> {
  try {
    const db = await openHandlesDb();
    const handle = await new Promise<FileSystemDirectoryHandle | null>((resolve) => {
      const tx = db.transaction(IDB_STORE_NAME, 'readonly');
      const req = tx.objectStore(IDB_STORE_NAME).get(MASTER_FOLDER_IDB_KEY);
      req.onsuccess = () => resolve((req.result as FileSystemDirectoryHandle) || null);
      req.onerror = () => resolve(null);
    });
    db.close();
    return handle;
  } catch {
    return null;
  }
}

export async function clearMasterDirectoryHandle(): Promise<void> {
  try {
    const db = await openHandlesDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      tx.objectStore(IDB_STORE_NAME).delete(MASTER_FOLDER_IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // ignore
  }
}

export async function queryDirectoryPermission(
  handle: FileSystemDirectoryHandle,
  mode: 'read' | 'readwrite'
): Promise<boolean> {
  try {
    const h = handle as unknown as {
      queryPermission?: (opts: { mode: string }) => Promise<string>;
    };
    if (typeof h.queryPermission === 'function') {
      const cur = await h.queryPermission({ mode });
      return cur === 'granted';
    }
    return false;
  } catch {
    return false;
  }
}

export type DirectoryPermissionResult =
  | { granted: true; status: 'granted' }
  | {
      granted: false;
      status: 'denied' | 'prompt' | 'not-allowed' | 'security-error' | 'error';
      message: string;
    };

export async function ensureDirectoryPermissionDetailed(
  handle: FileSystemDirectoryHandle,
  mode: 'read' | 'readwrite'
): Promise<DirectoryPermissionResult> {
  const folderName = handle?.name || 'la carpeta';
  try {
    const h = handle as unknown as {
      queryPermission?: (opts: { mode: string }) => Promise<string>;
      requestPermission?: (opts: { mode: string }) => Promise<string>;
    };
    if (typeof h.queryPermission === 'function') {
      const cur = await h.queryPermission({ mode });
      if (cur === 'granted') return { granted: true, status: 'granted' };
    }
    if (typeof h.requestPermission === 'function') {
      const req = await h.requestPermission({ mode });
      if (req === 'granted') return { granted: true, status: 'granted' };
      return {
        granted: false,
        status: req === 'prompt' ? 'prompt' : 'denied',
        message:
          mode === 'readwrite'
            ? `Permiso de escritura denegado para "${folderName}". Acepta "Editar archivos" en el aviso del navegador o vuelve a conectar la Carpeta Maestra.`
            : `Permiso de lectura denegado para "${folderName}".`,
      };
    }
    return { granted: true, status: 'granted' };
  } catch (err) {
    const domName = err instanceof DOMException ? err.name : '';
    if (domName === 'SecurityError') {
      return {
        granted: false,
        status: 'security-error',
        message: `El navegador bloqueó el acceso de escritura a "${folderName}" (si estás en vista integrada, abre la aplicación en una pestaña directa de Chrome o Edge).`,
      };
    }
    if (domName === 'NotAllowedError') {
      return {
        granted: false,
        status: 'not-allowed',
        message: `El navegador rechazó el permiso de escritura para "${folderName}". Haz clic en "Guardar PDF + Excel en carpeta" o vuelve a conectar la Carpeta Maestra.`,
      };
    }
    return {
      granted: false,
      status: 'error',
      message:
        err instanceof Error
          ? err.message
          : `No se pudo verificar el permiso de "${folderName}".`,
    };
  }
}

export async function ensureDirectoryPermission(
  handle: FileSystemDirectoryHandle,
  mode: 'read' | 'readwrite'
): Promise<boolean> {
  const res = await ensureDirectoryPermissionDetailed(handle, mode);
  return res.granted;
}

function normalizeRelFolderPath(raw: string): string {
  return String(raw || '')
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '')
    .replace(/\/+/g, '/');
}

async function readDirectoryEntriesSafe(
  dirHandle: FileSystemDirectoryHandle
): Promise<{ entries: FileSystemHandle[]; hadError: boolean }> {
  const entries: FileSystemHandle[] = [];
  let hadError = false;
  const h = dirHandle as unknown as {
    values?: () => AsyncIterable<FileSystemHandle>;
    entries?: () => AsyncIterable<[string, FileSystemHandle]>;
  };

  if (typeof h.values === 'function') {
    let iterator: AsyncIterator<FileSystemHandle> | null = null;
    try {
      iterator = h.values()[Symbol.asyncIterator]();
      while (true) {
        const step = await iterator.next();
        if (step.done) break;
        if (step.value) entries.push(step.value);
      }
    } catch {
      hadError = true;
    }
    if (entries.length > 0 || !hadError) {
      return { entries, hadError };
    }
  }

  if (typeof h.entries === 'function') {
    try {
      const iterator = h.entries()[Symbol.asyncIterator]();
      while (true) {
        const step = await iterator.next();
        if (step.done) break;
        const val = step.value?.[1];
        if (val) entries.push(val);
      }
      return { entries, hadError: false };
    } catch {
      return { entries, hadError: true };
    }
  }

  return { entries, hadError };
}

async function getFileWithTimeout(
  fh: FileSystemFileHandle,
  timeoutMs = 800
): Promise<File | undefined> {
  let timerId: number | undefined;
  try {
    const filePromise = fh.getFile();
    const timeoutPromise = new Promise<undefined>((resolve) => {
      timerId = window.setTimeout(() => resolve(undefined), timeoutMs);
    });
    return await Promise.race([filePromise, timeoutPromise]);
  } catch {
    return undefined;
  } finally {
    if (timerId !== undefined) window.clearTimeout(timerId);
  }
}

export async function scanDirectoryTree(
  rootHandle: FileSystemDirectoryHandle,
  maxDepth = 8
): Promise<{
  docs: LocalFolderDocEntry[];
  folders: string[];
  skippedFolders: string[];
}> {
  const docs: LocalFolderDocEntry[] = [];
  const folders: string[] = [];
  const skippedFolders: string[] = [];
  const folderSet = new Set<string>();
  const MAX_DIRS = 500;
  let visitedDirs = 0;

  async function walk(
    dirHandle: FileSystemDirectoryHandle,
    prefix: string,
    depth: number
  ): Promise<void> {
    if (depth > maxDepth || visitedDirs >= MAX_DIRS) return;
    visitedDirs += 1;

    const { entries: items, hadError } = await readDirectoryEntriesSafe(dirHandle);
    if (hadError && items.length === 0) {
      skippedFolders.push(prefix || rootHandle.name || 'Raíz');
      return;
    }

    const childDirs: Array<{ handle: FileSystemDirectoryHandle; path: string }> = [];
    const childFiles: Array<{
      handle: FileSystemFileHandle;
      name: string;
      detected: { kind: LocalDocKind; ext: string };
    }> = [];

    for (const entry of items) {
      const name = entry.name || '';
      if (!name || name.startsWith('.') || name.startsWith('~$')) continue;
      if (entry.kind === 'directory') {
        const nextPrefix = normalizeRelFolderPath(prefix ? `${prefix}/${name}` : name);
        if (nextPrefix && !folderSet.has(nextPrefix)) {
          folderSet.add(nextPrefix);
          folders.push(nextPrefix);
          childDirs.push({
            handle: entry as FileSystemDirectoryHandle,
            path: nextPrefix,
          });
        }
      } else if (entry.kind === 'file') {
        const detected = detectLocalDocKind(name);
        if (!detected) continue;
        childFiles.push({
          handle: entry as FileSystemFileHandle,
          name,
          detected,
        });
      }
    }

    const cleanPrefix = normalizeRelFolderPath(prefix);

    // Registrar los archivos de la carpeta actual sin bloquear por OneDrive/archivos lentos
    for (const f of childFiles) {
      const fileObj = await getFileWithTimeout(f.handle, 800);
      const relPath = cleanPrefix ? `${cleanPrefix}/${f.name}` : f.name;
      docs.push({
        id: `fs_${relPath}`,
        name: f.name,
        relativePath: relPath,
        folderPath: cleanPrefix,
        kind: f.detected.kind,
        ext: f.detected.ext,
        size: fileObj?.size ?? 0,
        lastModified: fileObj?.lastModified ?? 0,
        file: fileObj,
        fileHandle: f.handle,
      });
    }

    // Recorrer subcarpetas descubiertas
    for (const sub of childDirs) {
      if (visitedDirs >= MAX_DIRS) break;
      await walk(sub.handle, sub.path, depth + 1);
    }
  }

  await walk(rootHandle, '', 0);
  return {
    docs: docs.sort((a, b) => a.relativePath.localeCompare(b.relativePath)),
    folders: folders.sort((a, b) => a.localeCompare(b)),
    skippedFolders,
  };
}

export async function scanDirectoryHandle(
  rootHandle: FileSystemDirectoryHandle,
  maxDepth = 8
): Promise<LocalFolderDocEntry[]> {
  const res = await scanDirectoryTree(rootHandle, maxDepth);
  return res.docs;
}

export async function scanDirectoryFolders(
  rootHandle: FileSystemDirectoryHandle,
  maxDepth = 10
): Promise<string[]> {
  const folders: string[] = [];

  async function walkDirs(
    dirHandle: FileSystemDirectoryHandle,
    prefix: string,
    depth: number
  ): Promise<void> {
    if (depth > maxDepth) return;
    const { entries: items } = await readDirectoryEntriesSafe(dirHandle);
    for (const entry of items) {
      const name = entry.name || '';
      if (!name || name.startsWith('.') || name.startsWith('~$')) continue;
      if (entry.kind === 'directory') {
        const nextPrefix = normalizeRelFolderPath(prefix ? `${prefix}/${name}` : name);
        if (nextPrefix) {
          folders.push(nextPrefix);
          await walkDirs(entry as FileSystemDirectoryHandle, nextPrefix, depth + 1);
        }
      }
    }
  }

  try {
    await walkDirs(rootHandle, '', 0);
  } catch {
    // ignore partial scan issues
  }
  return folders.sort((a, b) => a.localeCompare(b));
}

export function extractSubfoldersFromEntries(
  entries: Array<Pick<LocalFolderDocEntry, 'folderPath'>>
): string[] {
  const set = new Set<string>();
  entries.forEach((entry) => {
    const parts = (entry.folderPath || '').split('/').filter(Boolean);
    for (let i = 0; i < parts.length; i++) {
      set.add(parts.slice(0, i + 1).join('/'));
    }
  });
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

export function scanFileListFromInput(files: FileList): {
  rootFolderName: string;
  entries: LocalFolderDocEntry[];
  folders: string[];
} {
  const entries: LocalFolderDocEntry[] = [];
  const folderSet = new Set<string>();
  let rootFolderName = 'Carpeta PC';

  Array.from(files).forEach((file, idx) => {
    const rawRel =
      (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    const parts = rawRel.split('/').filter(Boolean);
    if (parts.length > 1 && idx === 0) {
      rootFolderName = parts[0];
    } else if (parts.length > 1 && rootFolderName === 'Carpeta PC') {
      rootFolderName = parts[0];
    }

    const relWithoutRoot = parts.length > 1 ? parts.slice(1).join('/') : file.name;
    const folderParts = relWithoutRoot.split('/');
    folderParts.pop();

    // Registrar TODAS las subcarpetas encontradas aunque contengan otros tipos de archivos
    for (let i = 0; i < folderParts.length; i++) {
      const seg = folderParts[i];
      if (!seg || seg.startsWith('.')) break;
      folderSet.add(folderParts.slice(0, i + 1).join('/'));
    }

    if (file.name.startsWith('.') || file.name.startsWith('~$')) return;
    const detected = detectLocalDocKind(file.name);
    if (!detected) return;

    entries.push({
      id: `fl_${idx}_${relWithoutRoot}`,
      name: file.name,
      relativePath: relWithoutRoot,
      folderPath: folderParts.join('/'),
      kind: detected.kind,
      ext: detected.ext,
      size: file.size,
      lastModified: file.lastModified,
      file,
    });
  });

  return {
    rootFolderName,
    entries: entries.sort((a, b) => a.relativePath.localeCompare(b.relativePath)),
    folders: Array.from(folderSet).sort((a, b) => a.localeCompare(b)),
  };
}

function sanitizeWindowsFolderName(name: string): string {
  return (
    name
      .replace(/[<>:"/\\|?*]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || 'TRABAJADOR'
  );
}

export async function findWorkerSubdirectoryHandle(
  rootHandle: FileSystemDirectoryHandle,
  workerName: string,
  workerId: string
): Promise<{ dirHandle: FileSystemDirectoryHandle; folderName: string } | null> {
  try {
    const iterable = rootHandle as unknown as {
      values: () => AsyncIterable<FileSystemHandle>;
    };
    for await (const entry of iterable.values()) {
      if (entry.kind !== 'directory') continue;
      const check = matchLocalDocToWorker(
        {
          name: 'probe.pdf',
          relativePath: `${entry.name}/probe.pdf`,
          folderPath: entry.name,
        },
        workerName,
        workerId
      );
      if (check.matched) {
        return {
          dirHandle: entry as FileSystemDirectoryHandle,
          folderName: entry.name,
        };
      }
    }
  } catch {
    // ignore permission or iteration issues
  }
  return null;
}

function scoreMasterFolderCandidate(
  folderName: string,
  ancestorPath: string,
  workerName: string,
  workerId: string,
  workArea?: string
): number {
  const cleanId = normalizeMatchText(workerId).replace(/\s+/g, '');
  const compactFolder = normalizeMatchText(folderName).replace(/\s+/g, '');
  let score = 0;

  if (cleanId.length >= 5 && compactFolder.includes(cleanId)) {
    score = 120;
  } else {
    const workerTokens = extractNameTokens(workerName);
    if (workerTokens.length === 0) return 0;
    const requiredHits = workerTokens.length === 1 ? 1 : 2;
    const folderNorm = ` ${normalizeMatchText(folderName)} `;
    let hits = 0;
    workerTokens.forEach((tok) => {
      if (folderNorm.includes(` ${tok} `)) hits += 1;
    });
    if (hits < requiredHits) return 0;
    const bonus = hits === workerTokens.length ? 30 : 0;
    score = 50 + hits * 15 + bonus;
  }

  if (score > 0 && workArea && ancestorPath) {
    const areaTokens = extractNameTokens(workArea);
    const ancNorm = ` ${normalizeMatchText(ancestorPath)} `;
    if (areaTokens.some((tok) => ancNorm.includes(` ${tok} `))) {
      score += 15;
    }
  }

  return score;
}

export async function findWorkerSubfolderInMaster(
  masterHandle: FileSystemDirectoryHandle,
  workerName: string,
  workerId: string,
  workArea?: string,
  maxDepth = 3
): Promise<{
  dirHandle: FileSystemDirectoryHandle;
  folderName: string;
  relativePath: string;
  detectedArea: string;
} | null> {
  type MasterMatchCandidate = {
    dirHandle: FileSystemDirectoryHandle;
    folderName: string;
    relativePath: string;
    detectedArea: string;
    score: number;
  };
  const state: { best: MasterMatchCandidate | null } = { best: null };

  async function walk(
    dirHandle: FileSystemDirectoryHandle,
    parentRel: string,
    depth: number
  ): Promise<void> {
    if (depth > maxDepth) return;
    const { entries: items } = await readDirectoryEntriesSafe(dirHandle);
    for (const entry of items) {
      if (entry.kind !== 'directory') continue;
      if (entry.name.startsWith('.') || entry.name.startsWith('~$')) continue;

      const subHandle = entry as FileSystemDirectoryHandle;
      const relPath = parentRel ? `${parentRel}/${entry.name}` : entry.name;
      const score = scoreMasterFolderCandidate(
        entry.name,
        parentRel,
        workerName,
        workerId,
        workArea
      );

      if (score > 0 && (!state.best || score > state.best.score)) {
        state.best = {
          dirHandle: subHandle,
          folderName: entry.name,
          relativePath: relPath,
          detectedArea: parentRel,
          score,
        };
      }

      if (depth < maxDepth) {
        await walk(subHandle, relPath, depth + 1);
      }
    }
  }

  try {
    await walk(masterHandle, '', 1);
  } catch {
    // ignore partial walk errors
  }

  if (!state.best) return null;
  return {
    dirHandle: state.best.dirHandle,
    folderName: state.best.folderName,
    relativePath: state.best.relativePath,
    detectedArea: state.best.detectedArea,
  };
}

export function extractWorkerDocsFromMasterTree(
  allEntries: LocalFolderDocEntry[],
  allFolders: string[],
  workerName: string,
  workerId: string,
  workArea?: string
): {
  matchedFolderPath: string;
  folderName: string;
  detectedArea: string;
  entries: LocalFolderDocEntry[];
  folders: string[];
} | null {
  const candidatePaths = new Set<string>();
  allFolders.forEach((fp) => {
    const clean = fp.replace(/^\/+|\/+$/g, '');
    if (clean) candidatePaths.add(clean);
  });
  allEntries.forEach((e) => {
    const parts = (e.folderPath || '').split('/').filter(Boolean);
    for (let i = 0; i < parts.length; i++) {
      candidatePaths.add(parts.slice(0, i + 1).join('/'));
    }
  });

  let bestPath = '';
  let bestScore = 0;

  candidatePaths.forEach((fullPath) => {
    const parts = fullPath.split('/').filter(Boolean);
    if (parts.length === 0 || parts.length > 4) return;
    const folderName = parts[parts.length - 1];
    const ancestorPath = parts.slice(0, -1).join('/');
    const score = scoreMasterFolderCandidate(
      folderName,
      ancestorPath,
      workerName,
      workerId,
      workArea
    );
    if (score > bestScore) {
      bestScore = score;
      bestPath = fullPath;
    }
  });

  if (!bestPath || bestScore <= 0) return null;

  const prefix = `${bestPath}/`;
  const parts = bestPath.split('/');
  const folderName = parts[parts.length - 1] || bestPath;
  const detectedArea = parts.slice(0, -1).join('/');

  const workerEntries: LocalFolderDocEntry[] = allEntries
    .filter((e) => e.folderPath === bestPath || e.folderPath.startsWith(prefix))
    .map((e) => {
      const subFolder =
        e.folderPath === bestPath ? '' : e.folderPath.slice(prefix.length);
      const subRel = e.relativePath.startsWith(prefix)
        ? e.relativePath.slice(prefix.length)
        : subFolder
          ? `${subFolder}/${e.name}`
          : e.name;
      return {
        ...e,
        folderPath: subFolder,
        relativePath: subRel,
      };
    });

  const workerFolders = allFolders
    .filter((f) => f.startsWith(prefix))
    .map((f) => f.slice(prefix.length))
    .filter(Boolean);

  return {
    matchedFolderPath: bestPath,
    folderName,
    detectedArea,
    entries: workerEntries,
    folders: workerFolders,
  };
}

export async function saveFileIntoWorkerLocalFolder(
  rootHandle: FileSystemDirectoryHandle,
  workerName: string,
  workerId: string,
  file: File
): Promise<{
  ok: boolean;
  savedPath: string;
  alreadyExisted?: boolean;
  error?: string;
}> {
  try {
    const canWrite = await ensureDirectoryPermission(rootHandle, 'readwrite');
    if (!canWrite) {
      return {
        ok: false,
        savedPath: '',
        error: 'Permiso de escritura denegado en la carpeta local.',
      };
    }

    // Look for an existing subfolder in root matching the worker's name or ID
    const existingSub = await findWorkerSubdirectoryHandle(
      rootHandle,
      workerName,
      workerId
    );
    let targetDirHandle = existingSub?.dirHandle || null;
    let targetFolderName = existingSub?.folderName || '';

    if (!targetDirHandle) {
      targetFolderName = sanitizeWindowsFolderName(workerName);
      targetDirHandle = await rootHandle.getDirectoryHandle(targetFolderName, {
        create: true,
      });
    }

    // Read file bytes into memory BEFORE opening createWritable() so picking a file
    // already located inside the target directory never truncates its own source stream.
    try {
      const existingHandle = await targetDirHandle.getFileHandle(file.name, {
        create: false,
      });
      const existingFile = await existingHandle.getFile();
      if (
        existingFile.size === file.size &&
        existingFile.lastModified === file.lastModified
      ) {
        return {
          ok: true,
          savedPath: `${targetFolderName}/${file.name}`,
          alreadyExisted: true,
        };
      }
    } catch {
      // File does not exist yet in target folder
    }

    const buffer = await file.arrayBuffer();
    const fileHandle = await targetDirHandle.getFileHandle(file.name, {
      create: true,
    });
    const writable = await fileHandle.createWritable();
    await writable.write(buffer);
    await writable.close();

    return {
      ok: true,
      savedPath: `${targetFolderName}/${file.name}`,
    };
  } catch (err) {
    return {
      ok: false,
      savedPath: '',
      error: err instanceof Error ? err.message : 'No se pudo escribir el archivo en disco.',
    };
  }
}

export async function createSubfolderInDirectory(
  rootHandle: FileSystemDirectoryHandle,
  parentPath: string,
  newFolderName: string
): Promise<{ ok: boolean; folderPath: string; error?: string }> {
  const cleanName = sanitizeWindowsFolderName(newFolderName);
  if (!cleanName) {
    return {
      ok: false,
      folderPath: '',
      error: 'Ingresa un nombre válido para la carpeta.',
    };
  }
  try {
    const canWrite = await ensureDirectoryPermission(rootHandle, 'readwrite');
    if (!canWrite) {
      return {
        ok: false,
        folderPath: '',
        error: 'Permiso de escritura denegado para crear carpetas en tu PC.',
      };
    }
    const parentSegments = (parentPath || '').split('/').filter(Boolean);
    let currentDir = rootHandle;
    for (const seg of parentSegments) {
      currentDir = await currentDir.getDirectoryHandle(seg, { create: true });
    }
    await currentDir.getDirectoryHandle(cleanName, { create: true });
    const fullPath = parentSegments.length > 0 ? `${parentSegments.join('/')}/${cleanName}` : cleanName;
    return { ok: true, folderPath: fullPath };
  } catch (err) {
    return {
      ok: false,
      folderPath: '',
      error:
        err instanceof Error
          ? err.message
          : 'No se pudo crear la subcarpeta en la carpeta conectada.',
    };
  }
}

export async function saveFileDirectlyIntoDirectory(
  rootHandle: FileSystemDirectoryHandle,
  file: File,
  targetSubfolderPath = ''
): Promise<{
  ok: boolean;
  savedPath: string;
  alreadyExisted?: boolean;
  error?: string;
}> {
  try {
    const perm = await ensureDirectoryPermissionDetailed(rootHandle, 'readwrite');
    if (!perm.granted) {
      return {
        ok: false,
        savedPath: '',
        error: perm.message,
      };
    }

    const folderLabel = rootHandle.name || 'Carpeta';
    const subSegments = (targetSubfolderPath || '').split('/').filter(Boolean);
    let targetDirHandle = rootHandle;
    for (const seg of subSegments) {
      targetDirHandle = await targetDirHandle.getDirectoryHandle(seg, { create: true });
    }
    const relPrefix = subSegments.length > 0 ? `${subSegments.join('/')}/` : '';

    try {
      const existingHandle = await targetDirHandle.getFileHandle(file.name, {
        create: false,
      });
      const existingFile = await existingHandle.getFile();
      if (
        existingFile.size === file.size &&
        existingFile.lastModified === file.lastModified
      ) {
        return {
          ok: true,
          savedPath: `${relPrefix}${file.name}`,
          alreadyExisted: true,
        };
      }
    } catch {
      // File does not exist yet in target folder
    }

    const buffer = await file.arrayBuffer();
    const fileHandle = await targetDirHandle.getFileHandle(file.name, {
      create: true,
    });
    const writable = await fileHandle.createWritable();
    await writable.write(buffer);
    await writable.close();

    return {
      ok: true,
      savedPath: `${folderLabel}/${relPrefix}${file.name}`,
    };
  } catch (err) {
    return {
      ok: false,
      savedPath: '',
      error: err instanceof Error ? err.message : 'No se pudo escribir el archivo en disco.',
    };
  }
}

export async function parseExcelFilePreview(
  file: File
): Promise<ParsedExcelSheet[]> {
  const XLSX = await import('xlsx');
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(new Uint8Array(buf), { type: 'array' });
  return wb.SheetNames.map((sheetName) => {
    const ws = wb.Sheets[sheetName];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: '',
      raw: false,
    });
    const rows = matrix
      .slice(0, 500)
      .map((row) => (Array.isArray(row) ? row.map((cell) => String(cell ?? '')) : []));
    return {
      name: sheetName,
      rows,
    };
  });
}

export async function buildExcelBlobFromSheets(
  sheets: ParsedExcelSheet[],
  originalExt: string
): Promise<{ blob: Blob; targetExt: string }> {
  const XLSX = await import('xlsx');
  const normalizedExt = originalExt.toLowerCase();

  if (normalizedExt === 'csv') {
    const firstRows = sheets[0]?.rows || [['']];
    const ws = XLSX.utils.aoa_to_sheet(firstRows);
    const csv = XLSX.utils.sheet_to_csv(ws);
    return {
      blob: new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }),
      targetExt: 'csv',
    };
  }

  const wb = XLSX.utils.book_new();
  const usedNames = new Set<string>();
  const sourceSheets = sheets.length > 0 ? sheets : [{ name: 'Hoja1', rows: [['']] }];

  sourceSheets.forEach((sh, idx) => {
    let baseName = (sh.name || `Hoja${idx + 1}`)
      .replace(/[\\/?*[\]:]/g, ' ')
      .trim()
      .slice(0, 31);
    if (!baseName) baseName = `Hoja${idx + 1}`;
    let finalName = baseName;
    let suffix = 1;
    while (usedNames.has(finalName.toLowerCase())) {
      const tag = `_${suffix++}`;
      finalName = `${baseName.slice(0, 31 - tag.length)}${tag}`;
    }
    usedNames.add(finalName.toLowerCase());
    const ws = XLSX.utils.aoa_to_sheet(sh.rows.length > 0 ? sh.rows : [['']]);
    XLSX.utils.book_append_sheet(wb, ws, finalName);
  });

  const out = XLSX.write(wb, {
    bookType: 'xlsx',
    type: 'array',
  }) as ArrayBuffer;

  return {
    blob: new Blob([out], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    targetExt: 'xlsx',
  };
}

export function sanitizeWordHtml(rawHtml: string): string {
  if (typeof DOMParser === 'undefined') return rawHtml;
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawHtml || '<p></p>', 'text/html');

  doc
    .querySelectorAll('script, style, iframe, object, embed, link, meta, base')
    .forEach((el) => el.remove());

  doc.body.querySelectorAll('*').forEach((el) => {
    Array.from(el.attributes).forEach((attr) => {
      const name = attr.name.toLowerCase();
      const val = attr.value.trim().toLowerCase();
      if (name.startsWith('on')) {
        el.removeAttribute(attr.name);
      } else if (
        (name === 'href' || name === 'src') &&
        (val.startsWith('javascript:') || val.startsWith('vbscript:'))
      ) {
        el.removeAttribute(attr.name);
      }
    });
  });

  const cleaned = doc.body.innerHTML.trim();
  return cleaned || '<p><br></p>';
}

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function extractReadableTextFromLegacyDoc(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const decoderUtf16 = new TextDecoder('utf-16le', { fatal: false });
  const raw16 = decoderUtf16.decode(bytes);
  const utf16Lines = raw16
    .split(/[\r\n\u0007\u000b\u000c]+/)
    .map((line) => line.replace(/[^\x20-\x7E\u00A0-\u024F\t ]+/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((line) => line.length >= 4 && /[a-zA-ZáéíóúÁÉÍÓÚñÑ]/.test(line));

  if (utf16Lines.length >= 3) {
    return utf16Lines.slice(0, 400).map((l) => `<p>${escapeHtmlText(l)}</p>`).join('');
  }

  const decoderLatin = new TextDecoder('latin1');
  const rawLatin = decoderLatin.decode(bytes);
  const latinLines = rawLatin
    .split(/[\r\n]+/)
    .map((line) => line.replace(/[^\x20-\x7E\u00A0-\u024F ]+/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((line) => line.length >= 5 && /[a-zA-ZáéíóúÁÉÍÓÚñÑ]{3,}/.test(line));

  if (latinLines.length > 0) {
    return latinLines.slice(0, 400).map((l) => `<p>${escapeHtmlText(l)}</p>`).join('');
  }

  return '<p>No se pudo extraer texto legible de este archivo .doc binario antiguo. Puedes escribir el contenido aquí y guardarlo como documento .docx.</p>';
}

export async function parseWordFilePreview(file: File): Promise<ParsedWordPreview> {
  const arrayBuffer = await file.arrayBuffer();
  const headerBytes = new Uint8Array(arrayBuffer.slice(0, 4));
  const isZipBasedDocx = headerBytes[0] === 0x50 && headerBytes[1] === 0x4b;
  const isDocExt = file.name.toLowerCase().endsWith('.doc');

  if (isDocExt && !isZipBasedDocx) {
    return {
      html: sanitizeWordHtml(extractReadableTextFromLegacyDoc(arrayBuffer)),
      isLegacyDoc: true,
      warnings: [
        'Archivo .doc formato antiguo detectado. Al guardar cambios se creará una versión moderna editable (.docx).',
      ],
    };
  }

  const mammothMod = await import('mammoth');
  const mammoth =
    (mammothMod as unknown as { default?: typeof mammothMod }).default ?? mammothMod;
  const result = await mammoth.convertToHtml({ arrayBuffer });
  const warnings = (result.messages || [])
    .filter((m) => m.type === 'warning')
    .map((m) => m.message)
    .slice(0, 5);

  return {
    html: sanitizeWordHtml(result.value),
    isLegacyDoc: false,
    warnings,
  };
}

interface InlineFormatState {
  bold?: boolean;
  italics?: boolean;
  underline?: boolean;
  strike?: boolean;
}

export async function buildWordDocxBlobFromHtml(html: string): Promise<Blob> {
  const {
    AlignmentType,
    BorderStyle,
    Document,
    HeadingLevel,
    LevelFormat,
    Packer,
    Paragraph,
    Table,
    TableCell,
    TableRow,
    TextRun,
    UnderlineType,
    WidthType,
  } = await import('docx');

  const safeHtml = sanitizeWordHtml(html);
  const parser = new DOMParser();
  const parsed = parser.parseFromString(safeHtml, 'text/html');

  const getAlignment = (el: Element | null) => {
    if (!el) return undefined;
    const alignAttr = (el.getAttribute('align') || '').toLowerCase();
    const styleAlign = ((el as HTMLElement).style?.textAlign || '').toLowerCase();
    const val = styleAlign || alignAttr;
    if (val === 'center') return AlignmentType.CENTER;
    if (val === 'right' || val === 'end') return AlignmentType.RIGHT;
    if (val === 'justify') return AlignmentType.JUSTIFIED;
    if (val === 'left' || val === 'start') return AlignmentType.LEFT;
    return undefined;
  };

  const collectTextRuns = (
    node: Node,
    fmt: InlineFormatState = {}
  ): InstanceType<typeof TextRun>[] => {
    if (node.nodeType === Node.TEXT_NODE) {
      const txt = node.textContent ?? '';
      if (!txt) return [];
      return [
        new TextRun({
          text: txt,
          bold: fmt.bold,
          italics: fmt.italics,
          underline: fmt.underline ? { type: UnderlineType.SINGLE } : undefined,
          strike: fmt.strike,
        }),
      ];
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return [];
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    if (tag === 'br') {
      return [new TextRun({ break: 1 })];
    }

    const nextFmt: InlineFormatState = {
      bold:
        fmt.bold ||
        tag === 'strong' ||
        tag === 'b' ||
        el.style?.fontWeight === 'bold' ||
        Number(el.style?.fontWeight || 0) >= 600,
      italics:
        fmt.italics ||
        tag === 'em' ||
        tag === 'i' ||
        el.style?.fontStyle === 'italic',
      underline:
        fmt.underline ||
        tag === 'u' ||
        (el.style?.textDecoration || '').includes('underline'),
      strike:
        fmt.strike ||
        tag === 's' ||
        tag === 'del' ||
        tag === 'strike' ||
        (el.style?.textDecoration || '').includes('line-through'),
    };

    const runs: InstanceType<typeof TextRun>[] = [];
    el.childNodes.forEach((child) => {
      runs.push(...collectTextRuns(child, nextFmt));
    });
    return runs;
  };

  const children: Array<InstanceType<typeof Paragraph> | InstanceType<typeof Table>> = [];

  const processBlockElement = (el: HTMLElement) => {
    const tag = el.tagName.toLowerCase();

    if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') {
      const heading =
        tag === 'h1'
          ? HeadingLevel.HEADING_1
          : tag === 'h2'
            ? HeadingLevel.HEADING_2
            : HeadingLevel.HEADING_3;
      const runs = collectTextRuns(el);
      children.push(
        new Paragraph({
          heading,
          alignment: getAlignment(el),
          children: runs.length > 0 ? runs : [new TextRun('')],
          spacing: { after: 140 },
        })
      );
      return;
    }

    if (tag === 'ul' || tag === 'ol') {
      const isOrdered = tag === 'ol';
      Array.from(el.children).forEach((li) => {
        if (li.tagName.toLowerCase() !== 'li') return;
        const runs = collectTextRuns(li);
        children.push(
          new Paragraph({
            alignment: getAlignment(li as HTMLElement),
            children: runs.length > 0 ? runs : [new TextRun('')],
            spacing: { after: 80 },
            ...(isOrdered
              ? { numbering: { reference: 'word-ordered-list', level: 0 } }
              : { bullet: { level: 0 } }),
          })
        );
      });
      return;
    }

    if (tag === 'table') {
      const trNodes = Array.from(el.querySelectorAll('tr'));
      if (trNodes.length === 0) return;
      const rows = trNodes.map((tr) => {
        const cellNodes = Array.from(tr.children).filter((c) => {
          const ct = c.tagName.toLowerCase();
          return ct === 'td' || ct === 'th';
        });
        const cells = (cellNodes.length > 0 ? cellNodes : [tr]).map((cellEl) => {
          const isHeader = cellEl.tagName.toLowerCase() === 'th';
          const runs = collectTextRuns(cellEl, { bold: isHeader });
          return new TableCell({
            children: [
              new Paragraph({
                alignment: getAlignment(cellEl),
                children: runs.length > 0 ? runs : [new TextRun('')],
              }),
            ],
            borders: {
              top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
              bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
              left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
              right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
            },
          });
        });
        return new TableRow({ children: cells });
      });

      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows,
        })
      );
      return;
    }

    // If a generic container holds nested block elements (e.g. pasted <div><p>...</p></div>), walk children
    const hasBlockChildren = Array.from(el.children).some((child) =>
      ['p', 'div', 'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'table', 'blockquote'].includes(
        child.tagName.toLowerCase()
      )
    );
    if (tag === 'div' && hasBlockChildren) {
      Array.from(el.childNodes).forEach((child) => {
        if (child.nodeType === Node.ELEMENT_NODE) {
          processBlockElement(child as HTMLElement);
        } else if (child.nodeType === Node.TEXT_NODE && (child.textContent || '').trim()) {
          children.push(
            new Paragraph({
              children: [new TextRun(child.textContent || '')],
              spacing: { after: 120 },
            })
          );
        }
      });
      return;
    }

    const runs = collectTextRuns(el);
    children.push(
      new Paragraph({
        alignment: getAlignment(el),
        children: runs.length > 0 ? runs : [new TextRun('')],
        spacing: { after: 120 },
      })
    );
  };

  parsed.body.childNodes.forEach((node) => {
    if (node.nodeType === Node.ELEMENT_NODE) {
      processBlockElement(node as HTMLElement);
    } else if (node.nodeType === Node.TEXT_NODE && (node.textContent || '').trim()) {
      children.push(
        new Paragraph({
          children: [new TextRun(node.textContent || '')],
          spacing: { after: 120 },
        })
      );
    }
  });

  if (children.length === 0) {
    children.push(new Paragraph({ children: [new TextRun('')] }));
  }

  const doc = new Document({
    numbering: {
      config: [
        {
          reference: 'word-ordered-list',
          levels: [
            {
              level: 0,
              format: LevelFormat.DECIMAL,
              text: '%1.',
              alignment: AlignmentType.START,
            },
          ],
        },
      ],
    },
    sections: [
      {
        children,
      },
    ],
  });

  return await Packer.toBlob(doc);
}

async function resolveDirectoryForEntry(
  rootHandle: FileSystemDirectoryHandle,
  folderPath: string
): Promise<FileSystemDirectoryHandle> {
  const segments = (folderPath || '').split('/').filter(Boolean);
  let dir = rootHandle;
  for (const seg of segments) {
    dir = await dir.getDirectoryHandle(seg, { create: false });
  }
  return dir;
}

export async function overwriteLocalFileOnDisk(
  entry: LocalFolderDocEntry,
  rootHandle: FileSystemDirectoryHandle | null,
  blob: Blob,
  overrideFileName?: string
): Promise<{
  ok: boolean;
  file?: File;
  fileHandle?: FileSystemFileHandle;
  savedFileName: string;
  writtenToDisk: boolean;
  error?: string;
}> {
  const targetName = overrideFileName || entry.name;
  try {
    if (entry.fileHandle && targetName === entry.name) {
      const handleWithPerm = entry.fileHandle as unknown as {
        queryPermission?: (opts: { mode: string }) => Promise<string>;
        requestPermission?: (opts: { mode: string }) => Promise<string>;
      };
      let canWrite = true;
      if (typeof handleWithPerm.queryPermission === 'function') {
        const cur = await handleWithPerm.queryPermission({ mode: 'readwrite' });
        if (cur !== 'granted' && typeof handleWithPerm.requestPermission === 'function') {
          const req = await handleWithPerm.requestPermission({ mode: 'readwrite' });
          canWrite = req === 'granted';
        }
      }
      if (!canWrite && rootHandle) {
        canWrite = await ensureDirectoryPermission(rootHandle, 'readwrite');
      }
      if (canWrite) {
        const buf = await blob.arrayBuffer();
        const writable = await entry.fileHandle.createWritable();
        await writable.write(buf);
        await writable.close();
        const updatedFile = await entry.fileHandle.getFile();
        return {
          ok: true,
          file: updatedFile,
          fileHandle: entry.fileHandle,
          savedFileName: targetName,
          writtenToDisk: true,
        };
      }
    }

    if (rootHandle) {
      const canWriteRoot = await ensureDirectoryPermission(rootHandle, 'readwrite');
      if (canWriteRoot) {
        const targetDir = await resolveDirectoryForEntry(rootHandle, entry.folderPath);
        const fh = await targetDir.getFileHandle(targetName, { create: true });
        const buf = await blob.arrayBuffer();
        const writable = await fh.createWritable();
        await writable.write(buf);
        await writable.close();
        const updatedFile = await fh.getFile();
        return {
          ok: true,
          file: updatedFile,
          fileHandle: fh,
          savedFileName: targetName,
          writtenToDisk: true,
        };
      }
    }

    const memFile = new File([blob], targetName, {
      type: blob.type || entry.file?.type || 'application/octet-stream',
      lastModified: Date.now(),
    });
    return {
      ok: true,
      file: memFile,
      savedFileName: targetName,
      writtenToDisk: false,
    };
  } catch (err) {
    return {
      ok: false,
      savedFileName: targetName,
      writtenToDisk: false,
      error:
        err instanceof Error
          ? err.message
          : 'No se pudieron guardar los cambios en el archivo.',
    };
  }
}

export async function deleteLocalFileFromDirectory(
  rootHandle: FileSystemDirectoryHandle,
  entry: LocalFolderDocEntry
): Promise<{ ok: boolean; error?: string }> {
  try {
    const canWrite = await ensureDirectoryPermission(rootHandle, 'readwrite');
    if (!canWrite) {
      return {
        ok: false,
        error: 'Permiso de escritura denegado para eliminar archivos en la carpeta.',
      };
    }
    const targetDir = await resolveDirectoryForEntry(rootHandle, entry.folderPath);
    await targetDir.removeEntry(entry.name);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'No se pudo eliminar el archivo de la carpeta local.',
    };
  }
}

function argbToCssHex(argb?: string): string | undefined {
  if (!argb || typeof argb !== 'string') return undefined;
  const clean = argb.trim().replace(/^#/, '');
  if (clean.length === 8) {
    if (clean.slice(0, 2).toUpperCase() === '00') return undefined;
    return `#${clean.slice(2)}`;
  }
  if (clean.length === 6) {
    return `#${clean}`;
  }
  return undefined;
}

function colLettersToIndex(letters: string): number {
  let num = 0;
  for (let i = 0; i < letters.length; i++) {
    num = num * 26 + (letters.charCodeAt(i) - 64);
  }
  return num;
}

function parseA1CellRef(ref: string): { row: number; col: number } | null {
  const m = /^([A-Z]+)(\d+)$/i.exec(ref.trim());
  if (!m) return null;
  return {
    col: colLettersToIndex(m[1].toUpperCase()),
    row: parseInt(m[2], 10),
  };
}

function formatExcelCellValueToText(val: unknown): {
  text: string;
  isFormula: boolean;
} {
  if (val === null || val === undefined) return { text: '', isFormula: false };
  if (val instanceof Date) {
    const d = String(val.getUTCDate()).padStart(2, '0');
    const m = String(val.getUTCMonth() + 1).padStart(2, '0');
    const y = val.getUTCFullYear();
    return { text: `${d}/${m}/${y}`, isFormula: false };
  }
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if ('richText' in obj && Array.isArray(obj.richText)) {
      const txt = obj.richText
        .map((seg) =>
          seg && typeof seg === 'object' && 'text' in seg
            ? String((seg as { text?: unknown }).text ?? '')
            : ''
        )
        .join('');
      return { text: txt, isFormula: false };
    }
    if ('formula' in obj || 'sharedFormula' in obj) {
      const res = obj.result;
      if (res === null || res === undefined) return { text: '', isFormula: true };
      if (res instanceof Date) {
        const d = String(res.getUTCDate()).padStart(2, '0');
        const m = String(res.getUTCMonth() + 1).padStart(2, '0');
        const y = res.getUTCFullYear();
        return { text: `${d}/${m}/${y}`, isFormula: true };
      }
      if (typeof res === 'object' && 'error' in (res as Record<string, unknown>)) {
        return {
          text: String((res as Record<string, unknown>).error ?? ''),
          isFormula: true,
        };
      }
      return { text: String(res), isFormula: true };
    }
    if ('hyperlink' in obj || 'text' in obj) {
      return {
        text: String(obj.text ?? obj.hyperlink ?? ''),
        isFormula: false,
      };
    }
    if ('error' in obj) {
      return { text: String(obj.error ?? ''), isFormula: false };
    }
    return { text: '', isFormula: false };
  }
  return { text: String(val), isFormula: false };
}

export async function parseFormattedExcelWorkbook(
  file: File
): Promise<StyledExcelSheet[]> {
  const buf = await file.arrayBuffer();
  const header = new Uint8Array(buf.slice(0, 4));
  const isZipXlsx = header[0] === 0x50 && header[1] === 0x4b;

  if (!isZipXlsx) {
    const basic = await parseExcelFilePreview(file);
    return basic.map((sh) => {
      const maxCols = Math.max(
        1,
        sh.rows.reduce((mx, r) => Math.max(mx, r.length), 0)
      );
      const grid: StyledExcelCell[][] = (sh.rows.length > 0 ? sh.rows : [['']]).map(
        (r, rIdx) =>
          Array.from({ length: maxCols }, (_, cIdx) => {
            const v = r[cIdx] ?? '';
            return {
              row: rIdx + 1,
              col: cIdx + 1,
              value: v,
              originalValue: v,
              bold: rIdx === 0,
              bgColor: rIdx === 0 ? '#f1f5f9' : undefined,
              borderTop: true,
              borderRight: true,
              borderBottom: true,
              borderLeft: true,
            };
          })
      );
      return {
        name: sh.name,
        colWidths: Array.from({ length: maxCols }, () => 130),
        rowHeights: grid.map(() => 30),
        grid,
      };
    });
  }

  const ExcelJSMod = await import('exceljs');
  const ExcelJS =
    (ExcelJSMod as unknown as { default?: typeof ExcelJSMod }).default ?? ExcelJSMod;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);

  return wb.worksheets.map((ws) => {
    const mergeEntries: Array<{
      sr: number;
      sc: number;
      er: number;
      ec: number;
    }> = [];
    let maxMergeRow = 0;
    let maxMergeCol = 0;

    const rawMerges = (ws.model as { merges?: string[] } | undefined)?.merges || [];
    rawMerges.forEach((rangeStr) => {
      const [startRef, endRef] = rangeStr.split(':');
      if (!startRef || !endRef) return;
      const start = parseA1CellRef(startRef);
      const end = parseA1CellRef(endRef);
      if (!start || !end) return;
      mergeEntries.push({
        sr: start.row,
        sc: start.col,
        er: end.row,
        ec: end.col,
      });
      maxMergeRow = Math.max(maxMergeRow, end.row);
      maxMergeCol = Math.max(maxMergeCol, end.col);
    });

    const maxRow = Math.min(
      350,
      Math.max(1, ws.actualRowCount || 0, ws.rowCount || 0, maxMergeRow)
    );
    const maxCol = Math.min(
      50,
      Math.max(1, ws.actualColumnCount || 0, ws.columnCount || 0, maxMergeCol)
    );

    const mergeMasterMap = new Map<string, { colSpan: number; rowSpan: number }>();
    const mergeHiddenSet = new Set<string>();
    mergeEntries.forEach(({ sr, sc, er, ec }) => {
      if (sr > maxRow || sc > maxCol) return;
      const clampedEr = Math.min(er, maxRow);
      const clampedEc = Math.min(ec, maxCol);
      mergeMasterMap.set(`${sr}:${sc}`, {
        colSpan: clampedEc - sc + 1,
        rowSpan: clampedEr - sr + 1,
      });
      for (let r = sr; r <= clampedEr; r++) {
        for (let c = sc; c <= clampedEc; c++) {
          if (r === sr && c === sc) continue;
          mergeHiddenSet.add(`${r}:${c}`);
        }
      }
    });

    const colWidths: number[] = [];
    for (let c = 1; c <= maxCol; c++) {
      const w = ws.getColumn(c).width;
      const px = w ? Math.round(w * 7.6) : 112;
      colWidths.push(Math.max(64, Math.min(340, px)));
    }

    const rowHeights: number[] = [];
    const grid: StyledExcelCell[][] = [];

    for (let r = 1; r <= maxRow; r++) {
      const excelRow = ws.getRow(r);
      const h = excelRow.height;
      rowHeights.push(h ? Math.max(26, Math.min(180, Math.round(h * 1.33))) : 28);

      const rowCells: StyledExcelCell[] = [];
      for (let c = 1; c <= maxCol; c++) {
        const key = `${r}:${c}`;
        const cell = excelRow.getCell(c);
        const { text, isFormula } = formatExcelCellValueToText(cell.value);
        const fill = cell.fill as
          | { type?: string; fgColor?: { argb?: string } }
          | undefined;
        const bgColor =
          fill?.type === 'pattern' ? argbToCssHex(fill.fgColor?.argb) : undefined;
        const font = cell.font as
          | {
              bold?: boolean;
              italic?: boolean;
              underline?: boolean | string;
              size?: number;
              color?: { argb?: string };
            }
          | undefined;
        const align = cell.alignment as
          | {
              horizontal?: string;
              vertical?: string;
              wrapText?: boolean;
            }
          | undefined;
        const border = cell.border as
          | {
              top?: { style?: string };
              right?: { style?: string };
              bottom?: { style?: string };
              left?: { style?: string };
            }
          | undefined;

        const mappedAlign =
          align?.horizontal === 'center'
            ? 'center'
            : align?.horizontal === 'right'
              ? 'right'
              : 'left';
        const mappedVAlign =
          align?.vertical === 'top'
            ? 'top'
            : align?.vertical === 'bottom'
              ? 'bottom'
              : 'middle';

        const span = mergeMasterMap.get(key);
        rowCells.push({
          row: r,
          col: c,
          value: text,
          originalValue: text,
          isFormula,
          bgColor,
          textColor: argbToCssHex(font?.color?.argb),
          bold: Boolean(font?.bold),
          italic: Boolean(font?.italic),
          underline: Boolean(font?.underline),
          fontSize: typeof font?.size === 'number' ? font.size : undefined,
          align: mappedAlign,
          vAlign: mappedVAlign,
          wrapText: Boolean(align?.wrapText),
          borderTop: Boolean(border?.top?.style),
          borderRight: Boolean(border?.right?.style),
          borderBottom: Boolean(border?.bottom?.style),
          borderLeft: Boolean(border?.left?.style),
          colSpan: span?.colSpan,
          rowSpan: span?.rowSpan,
          hiddenByMerge: mergeHiddenSet.has(key),
        });
      }
      grid.push(rowCells);
    }

    return {
      name: ws.name,
      colWidths,
      rowHeights,
      grid,
    };
  });
}

function parseExcelInputValue(raw: string): string | number | null {
  if (raw === '') return null;
  const trimmed = raw.trim();
  // Preservar cédulas o códigos con cero a la izquierda como texto
  if (/^-?\d+(\.\d+)?$/.test(trimmed) && !/^0\d/.test(trimmed)) {
    const n = Number(trimmed);
    if (Number.isFinite(n)) return n;
  }
  return raw;
}

export async function patchOriginalExcelWorkbook(
  originalFile: File | undefined,
  editedSheets: StyledExcelSheet[],
  originalExt: string
): Promise<{ blob: Blob; targetExt: string }> {
  const normalizedExt = originalExt.toLowerCase();
  if (!originalFile || normalizedExt !== 'xlsx') {
    const simpleSheets: ParsedExcelSheet[] = editedSheets.map((sh) => ({
      name: sh.name,
      rows: sh.grid.map((row) => row.map((cell) => cell.value)),
    }));
    return buildExcelBlobFromSheets(simpleSheets, originalExt);
  }

  const buf = await originalFile.arrayBuffer();
  const header = new Uint8Array(buf.slice(0, 4));
  const isZipXlsx = header[0] === 0x50 && header[1] === 0x4b;
  if (!isZipXlsx) {
    const simpleSheets: ParsedExcelSheet[] = editedSheets.map((sh) => ({
      name: sh.name,
      rows: sh.grid.map((row) => row.map((cell) => cell.value)),
    }));
    return buildExcelBlobFromSheets(simpleSheets, originalExt);
  }

  const ExcelJSMod = await import('exceljs');
  const ExcelJS =
    (ExcelJSMod as unknown as { default?: typeof ExcelJSMod }).default ?? ExcelJSMod;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);

  editedSheets.forEach((sh, sIdx) => {
    const ws =
      wb.getWorksheet(sh.name) ||
      wb.worksheets[sIdx] ||
      wb.addWorksheet(sh.name || `Hoja${sIdx + 1}`);

    sh.grid.forEach((row) => {
      row.forEach((cellState) => {
        if (cellState.hiddenByMerge) return;
        if (cellState.value === cellState.originalValue) return;
        const targetCell = ws.getCell(cellState.row, cellState.col);
        targetCell.value = parseExcelInputValue(cellState.value);
      });
    });
  });

  const out = await wb.xlsx.writeBuffer();
  return {
    blob: new Blob([out], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    targetExt: 'xlsx',
  };
}

export async function renderDocxExactPreview(
  file: File,
  container: HTMLElement
): Promise<void> {
  const arrayBuffer = await file.arrayBuffer();
  const { renderAsync } = await import('docx-preview');
  container.innerHTML = '';
  await renderAsync(arrayBuffer, container, undefined, {
    inWrapper: true,
    hideWrapperOnPrint: true,
    ignoreWidth: false,
    ignoreHeight: false,
    ignoreFonts: false,
    breakPages: true,
    renderHeaders: true,
    renderFooters: true,
    renderFootnotes: true,
    renderEndnotes: true,
    useBase64URL: true,
    experimental: false,
  });
}

const WORD_W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

function findDirectChildByLocalName(parent: Element, localName: string): Element | null {
  for (let i = 0; i < parent.children.length; i++) {
    const ch = parent.children[i];
    if (ch.localName === localName) return ch;
  }
  return null;
}

function extractWordParagraphInfo(
  pEl: Element,
  path: number[],
  id: string
): WordXmlParagraph {
  const pPr = findDirectChildByLocalName(pEl, 'pPr');
  let align: WordXmlParagraph['align'];
  let isHeading = false;
  let isBullet = false;

  if (pPr) {
    const jc = findDirectChildByLocalName(pPr, 'jc');
    const jcVal = jc?.getAttribute('w:val') || jc?.getAttribute('val') || '';
    if (jcVal === 'center') align = 'center';
    else if (jcVal === 'right' || jcVal === 'end') align = 'right';
    else if (jcVal === 'both') align = 'justify';
    else if (jcVal === 'left' || jcVal === 'start') align = 'left';

    const pStyle = findDirectChildByLocalName(pPr, 'pStyle');
    const styleVal = (pStyle?.getAttribute('w:val') || pStyle?.getAttribute('val') || '').toLowerCase();
    if (styleVal.includes('heading') || styleVal.includes('titulo') || styleVal.includes('title')) {
      isHeading = true;
    }

    if (findDirectChildByLocalName(pPr, 'numPr')) {
      isBullet = true;
    }
  }

  let bold = false;
  let fontSize: number | undefined;
  let color: string | undefined;
  const parts: string[] = [];

  const collectRunContent = (node: Element) => {
    for (let i = 0; i < node.children.length; i++) {
      const ch = node.children[i];
      if (ch.localName === 'r') {
        const rPr = findDirectChildByLocalName(ch, 'rPr');
        if (rPr) {
          const bEl = findDirectChildByLocalName(rPr, 'b');
          if (bEl && bEl.getAttribute('w:val') !== '0' && bEl.getAttribute('w:val') !== 'false') {
            bold = true;
          }
          const szEl = findDirectChildByLocalName(rPr, 'sz');
          const szVal = Number(szEl?.getAttribute('w:val') || szEl?.getAttribute('val') || 0);
          if (szVal > 0 && !fontSize) {
            fontSize = Math.round(szVal / 2);
          }
          const colEl = findDirectChildByLocalName(rPr, 'color');
          const colVal = colEl?.getAttribute('w:val') || colEl?.getAttribute('val') || '';
          if (colVal && colVal.toLowerCase() !== 'auto' && /^[0-9a-fA-F]{6}$/.test(colVal)) {
            color = `#${colVal}`;
          }
        }
        for (let j = 0; j < ch.children.length; j++) {
          const rc = ch.children[j];
          if (rc.localName === 't') {
            parts.push(rc.textContent || '');
          } else if (rc.localName === 'br' || rc.localName === 'cr') {
            parts.push('\n');
          } else if (rc.localName === 'tab') {
            parts.push('  ');
          }
        }
      } else if (ch.localName === 'hyperlink' || ch.localName === 'sdtContent' || ch.localName === 'sdt') {
        collectRunContent(ch);
      }
    }
  };

  collectRunContent(pEl);
  const text = parts.join('');

  return {
    id,
    path,
    text,
    originalText: text,
    align,
    bold,
    isHeading,
    fontSize,
    color,
    isBullet,
  };
}

export async function parseWordXmlBlocks(file: File): Promise<{
  blocks: WordXmlBlock[];
  isLegacyDoc: boolean;
}> {
  const buf = await file.arrayBuffer();
  const header = new Uint8Array(buf.slice(0, 4));
  const isZipDocx = header[0] === 0x50 && header[1] === 0x4b;
  if (!isZipDocx) {
    return { blocks: [], isLegacyDoc: true };
  }

  const JSZipMod = await import('jszip');
  const JSZip = (JSZipMod as unknown as { default?: typeof JSZipMod }).default ?? JSZipMod;
  const zip = await JSZip.loadAsync(buf);
  const docFile = zip.file('word/document.xml');
  if (!docFile) {
    return { blocks: [], isLegacyDoc: false };
  }

  const xmlStr = await docFile.async('string');
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(xmlStr, 'application/xml');
  const body = xmlDoc.getElementsByTagNameNS(WORD_W_NS, 'body')[0] || xmlDoc.getElementsByTagName('w:body')[0];
  if (!body) {
    return { blocks: [], isLegacyDoc: false };
  }

  const blocks: WordXmlBlock[] = [];
  let uid = 0;

  const collectParagraphsInContainer = (
    container: Element,
    basePath: number[],
    out: WordXmlParagraph[]
  ) => {
    for (let i = 0; i < container.children.length; i++) {
      const ch = container.children[i];
      const nextPath = [...basePath, i];
      if (ch.localName === 'p') {
        out.push(extractWordParagraphInfo(ch, nextPath, `wp_${uid++}`));
      } else if (ch.localName === 'tbl' || ch.localName === 'tr' || ch.localName === 'tc' || ch.localName === 'sdt' || ch.localName === 'sdtContent') {
        collectParagraphsInContainer(ch, nextPath, out);
      }
    }
  };

  const buildTableBlock = (tblEl: Element, tblPath: number[]): WordXmlBlock => {
    const rawRows: WordXmlTableCell[][] = [];
    const activeVMergeMaster = new Map<number, WordXmlTableCell>();

    for (let i = 0; i < tblEl.children.length; i++) {
      const trEl = tblEl.children[i];
      if (trEl.localName !== 'tr') continue;
      const trPath = [...tblPath, i];
      const rowCells: WordXmlTableCell[] = [];
      let logicalCol = 0;

      for (let j = 0; j < trEl.children.length; j++) {
        const tcEl = trEl.children[j];
        if (tcEl.localName !== 'tc') continue;
        const tcPath = [...trPath, j];
        const tcPr = findDirectChildByLocalName(tcEl, 'tcPr');

        let colSpan = 1;
        let bgColor: string | undefined;
        let vMergeState: 'none' | 'restart' | 'continue' = 'none';

        if (tcPr) {
          const gs = findDirectChildByLocalName(tcPr, 'gridSpan');
          const gsVal = Number(gs?.getAttribute('w:val') || gs?.getAttribute('val') || 1);
          if (gsVal > 1) colSpan = gsVal;

          const shd = findDirectChildByLocalName(tcPr, 'shd');
          const fillVal = shd?.getAttribute('w:fill') || shd?.getAttribute('fill') || '';
          if (fillVal && fillVal.toLowerCase() !== 'auto' && /^[0-9a-fA-F]{6}$/.test(fillVal)) {
            bgColor = `#${fillVal}`;
          }

          const vm = findDirectChildByLocalName(tcPr, 'vMerge');
          if (vm) {
            const vmVal = (vm.getAttribute('w:val') || vm.getAttribute('val') || '').toLowerCase();
            vMergeState = vmVal === 'restart' ? 'restart' : 'continue';
          }
        }

        const cellParagraphs: WordXmlParagraph[] = [];
        collectParagraphsInContainer(tcEl, tcPath, cellParagraphs);

        const cellObj: WordXmlTableCell = {
          colSpan,
          rowSpan: 1,
          bgColor,
          paragraphs: cellParagraphs,
        };

        if (vMergeState === 'continue') {
          const master = activeVMergeMaster.get(logicalCol);
          if (master) {
            master.rowSpan += 1;
            cellObj.hiddenByMerge = true;
          }
        } else {
          for (let c = 0; c < colSpan; c++) {
            if (vMergeState === 'restart') {
              activeVMergeMaster.set(logicalCol + c, cellObj);
            } else {
              activeVMergeMaster.delete(logicalCol + c);
            }
          }
        }

        rowCells.push(cellObj);
        logicalCol += colSpan;
      }

      if (rowCells.length > 0) {
        rawRows.push(rowCells);
      }
    }

    return {
      kind: 'table',
      id: `wtbl_${uid++}`,
      rows: rawRows,
    };
  };

  const walkBodyContainer = (container: Element, basePath: number[]) => {
    for (let i = 0; i < container.children.length; i++) {
      const ch = container.children[i];
      const nextPath = [...basePath, i];
      if (ch.localName === 'p') {
        blocks.push({
          kind: 'paragraph',
          paragraph: extractWordParagraphInfo(ch, nextPath, `wp_${uid++}`),
        });
      } else if (ch.localName === 'tbl') {
        blocks.push(buildTableBlock(ch, nextPath));
      } else if (ch.localName === 'sdt' || ch.localName === 'sdtContent') {
        walkBodyContainer(ch, nextPath);
      }
    }
  };

  walkBodyContainer(body, []);
  return { blocks, isLegacyDoc: false };
}

export async function patchOriginalDocxWithBlocks(
  originalFile: File,
  blocks: WordXmlBlock[]
): Promise<Blob> {
  const buf = await originalFile.arrayBuffer();
  const JSZipMod = await import('jszip');
  const JSZip = (JSZipMod as unknown as { default?: typeof JSZipMod }).default ?? JSZipMod;
  const zip = await JSZip.loadAsync(buf);
  const docFile = zip.file('word/document.xml');
  if (!docFile) {
    throw new Error('No se encontró word/document.xml dentro del documento.');
  }

  const xmlStr = await docFile.async('string');
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(xmlStr, 'application/xml');
  const body = xmlDoc.getElementsByTagNameNS(WORD_W_NS, 'body')[0] || xmlDoc.getElementsByTagName('w:body')[0];
  if (!body) {
    throw new Error('Estructura de documento Word inválida.');
  }

  const allParagraphs: WordXmlParagraph[] = [];
  blocks.forEach((b) => {
    if (b.kind === 'paragraph') {
      allParagraphs.push(b.paragraph);
    } else {
      b.rows.forEach((r) => {
        r.forEach((cell) => {
          cell.paragraphs.forEach((p) => allParagraphs.push(p));
        });
      });
    }
  });

  allParagraphs.forEach((pItem) => {
    if (pItem.text === pItem.originalText) return;

    let target: Element | null = body;
    for (const idx of pItem.path) {
      if (!target || idx < 0 || idx >= target.children.length) {
        target = null;
        break;
      }
      target = target.children[idx];
    }
    if (!target || target.localName !== 'p') return;

    // Preservar <w:rPr> del primer run existente (tipografía, tamaño, negrita, color)
    let templateRPr: Element | null = null;
    const toRemove: Element[] = [];
    for (let i = 0; i < target.children.length; i++) {
      const ch = target.children[i];
      if (ch.localName === 'r' || ch.localName === 'hyperlink') {
        if (!templateRPr) {
          const rEl = ch.localName === 'r' ? ch : findDirectChildByLocalName(ch, 'r');
          const rPr = rEl ? findDirectChildByLocalName(rEl, 'rPr') : null;
          if (rPr) templateRPr = rPr.cloneNode(true) as Element;
        }
        toRemove.push(ch);
      }
    }

    toRemove.forEach((el) => target?.removeChild(el));

    const newRun = xmlDoc.createElementNS(WORD_W_NS, 'w:r');
    if (templateRPr) {
      newRun.appendChild(templateRPr);
    }

    const lines = pItem.text.split('\n');
    lines.forEach((line, idx) => {
      if (idx > 0) {
        newRun.appendChild(xmlDoc.createElementNS(WORD_W_NS, 'w:br'));
      }
      const tEl = xmlDoc.createElementNS(WORD_W_NS, 'w:t');
      tEl.setAttribute('xml:space', 'preserve');
      tEl.textContent = line;
      newRun.appendChild(tEl);
    });

    target.appendChild(newRun);
  });

  const serializer = new XMLSerializer();
  const updatedXml = serializer.serializeToString(xmlDoc);
  zip.file('word/document.xml', updatedXml);

  return await zip.generateAsync({
    type: 'blob',
    mimeType:
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}
