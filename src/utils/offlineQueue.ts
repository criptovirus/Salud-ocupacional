export interface OfflineSyncItem {
  id: string;
  label: string;
  module: string;
  createdAt: string;
  retries: number;
}

const OFFLINE_QUEUE_KEY = 'pecs_offline_sync_queue_v1';
export const OFFLINE_QUEUE_EVENT = 'pecs-offline-queue-changed';

export function loadOfflineQueue(): OfflineSyncItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is OfflineSyncItem =>
        Boolean(item && typeof item === 'object' && typeof item.id === 'string')
    );
  } catch {
    return [];
  }
}

function persistOfflineQueue(items: OfflineSyncItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(items.slice(-100)));
  } catch {
    // ignore storage quota errors
  }
  window.dispatchEvent(new CustomEvent(OFFLINE_QUEUE_EVENT, { detail: items }));
}

export function enqueueOfflinePending(module: string, label: string): OfflineSyncItem[] {
  const current = loadOfflineQueue();
  const existingIdx = current.findIndex((x) => x.module === module);
  const entry: OfflineSyncItem = {
    id: `off_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    label,
    module,
    createdAt: new Date().toISOString(),
    retries: 0,
  };
  const next =
    existingIdx >= 0
      ? current.map((item, idx) => (idx === existingIdx ? entry : item))
      : [...current, entry];
  persistOfflineQueue(next);
  return next;
}

export function clearOfflinePendingByModule(module: string): OfflineSyncItem[] {
  const current = loadOfflineQueue();
  const next = current.filter((x) => x.module !== module);
  if (next.length !== current.length) {
    persistOfflineQueue(next);
  }
  return next;
}

export function clearAllOfflinePending(): OfflineSyncItem[] {
  persistOfflineQueue([]);
  return [];
}

export function getIsBrowserOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}
