export type LocalDocKind = 'pdf' | 'excel' | 'image';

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

const SUPPORTED_EXT_MAP: Record<string, LocalDocKind> = {
  pdf: 'pdf',
  xlsx: 'excel',
  xls: 'excel',
  csv: 'excel',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  webp: 'image',
};

const IDB_DB_NAME = 'pecs_local_folder_handles_v1';
const IDB_STORE_NAME = 'handles';
const IDB_KEY = 'clinical_history_root';

export function detectLocalDocKind(filename: string): {
  kind: LocalDocKind;
  ext: string;
} | null {
  const parts = filename.toLowerCase().split('.');
  if (parts.length < 2) return null;
  const ext = parts[parts.length - 1];
  const kind = SUPPORTED_EXT_MAP[ext];
  return kind ? { kind, ext } : null;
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
    const req = indexedDB.open(IDB_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
        db.createObjectStore(IDB_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

export async function saveDirectoryHandleToIndexedDB(
  handle: FileSystemDirectoryHandle
): Promise<void> {
  try {
    const db = await openHandlesDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      tx.objectStore(IDB_STORE_NAME).put(handle, IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore IDB errors silently
  }
}

export async function loadSavedDirectoryHandle(): Promise<FileSystemDirectoryHandle | null> {
  try {
    const db = await openHandlesDb();
    const handle = await new Promise<FileSystemDirectoryHandle | null>((resolve) => {
      const tx = db.transaction(IDB_STORE_NAME, 'readonly');
      const req = tx.objectStore(IDB_STORE_NAME).get(IDB_KEY);
      req.onsuccess = () => resolve((req.result as FileSystemDirectoryHandle) || null);
      req.onerror = () => resolve(null);
    });
    db.close();
    return handle;
  } catch {
    return null;
  }
}

export async function clearSavedDirectoryHandle(): Promise<void> {
  try {
    const db = await openHandlesDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      tx.objectStore(IDB_STORE_NAME).delete(IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // ignore
  }
}

export async function ensureDirectoryPermission(
  handle: FileSystemDirectoryHandle,
  mode: 'read' | 'readwrite'
): Promise<boolean> {
  try {
    const h = handle as unknown as {
      queryPermission?: (opts: { mode: string }) => Promise<string>;
      requestPermission?: (opts: { mode: string }) => Promise<string>;
    };
    if (typeof h.queryPermission === 'function') {
      const cur = await h.queryPermission({ mode });
      if (cur === 'granted') return true;
    }
    if (typeof h.requestPermission === 'function') {
      const req = await h.requestPermission({ mode });
      return req === 'granted';
    }
    return true;
  } catch {
    return false;
  }
}

export async function scanDirectoryHandle(
  rootHandle: FileSystemDirectoryHandle,
  maxDepth = 4
): Promise<LocalFolderDocEntry[]> {
  const results: LocalFolderDocEntry[] = [];

  async function walk(
    dirHandle: FileSystemDirectoryHandle,
    prefix: string,
    depth: number
  ): Promise<void> {
    if (depth > maxDepth) return;
    const iterable = dirHandle as unknown as {
      values: () => AsyncIterable<FileSystemHandle>;
    };
    for await (const entry of iterable.values()) {
      if (entry.name.startsWith('.') || entry.name.startsWith('~$')) continue;
      if (entry.kind === 'directory') {
        const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
        await walk(entry as FileSystemDirectoryHandle, nextPrefix, depth + 1);
      } else if (entry.kind === 'file') {
        const detected = detectLocalDocKind(entry.name);
        if (!detected) continue;
        const fh = entry as FileSystemFileHandle;
        let fileObj: File | undefined;
        let size = 0;
        let lastModified = 0;
        try {
          fileObj = await fh.getFile();
          size = fileObj.size;
          lastModified = fileObj.lastModified;
        } catch {
          // lazy load later on preview
        }
        const relPath = prefix ? `${prefix}/${entry.name}` : entry.name;
        results.push({
          id: `fs_${relPath}`,
          name: entry.name,
          relativePath: relPath,
          folderPath: prefix,
          kind: detected.kind,
          ext: detected.ext,
          size,
          lastModified,
          file: fileObj,
          fileHandle: fh,
        });
      }
    }
  }

  await walk(rootHandle, '', 0);
  return results.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
}

export function scanFileListFromInput(files: FileList): {
  rootFolderName: string;
  entries: LocalFolderDocEntry[];
} {
  const entries: LocalFolderDocEntry[] = [];
  let rootFolderName = 'Carpeta PC';

  Array.from(files).forEach((file, idx) => {
    if (file.name.startsWith('.') || file.name.startsWith('~$')) return;
    const detected = detectLocalDocKind(file.name);
    if (!detected) return;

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

export async function saveFileIntoWorkerLocalFolder(
  rootHandle: FileSystemDirectoryHandle,
  workerName: string,
  workerId: string,
  file: File
): Promise<{ ok: boolean; savedPath: string; error?: string }> {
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
    let targetDirHandle: FileSystemDirectoryHandle | null = null;
    let targetFolderName = '';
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
        targetDirHandle = entry as FileSystemDirectoryHandle;
        targetFolderName = entry.name;
        break;
      }
    }

    if (!targetDirHandle) {
      targetFolderName = sanitizeWindowsFolderName(workerName);
      targetDirHandle = await rootHandle.getDirectoryHandle(targetFolderName, {
        create: true,
      });
    }

    const fileHandle = await targetDirHandle.getFileHandle(file.name, {
      create: true,
    });
    const writable = await fileHandle.createWritable();
    await writable.write(file);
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
      .slice(0, 400)
      .map((row) => (Array.isArray(row) ? row.map((cell) => String(cell ?? '')) : []));
    return {
      name: sheetName,
      rows,
    };
  });
}
