const FIELD_HISTORY_STORAGE_KEY = 'pecs_sso_field_phrase_history_v1';
const MAX_PHRASES_PER_FIELD = 150;

export function normalizeSuggestionText(text: string): string {
  return String(text || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function loadFieldHistory(): Record<string, string[]> {
  try {
    const raw = localStorage.getItem(FIELD_HISTORY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, string[]> = {};
    Object.entries(parsed).forEach(([k, v]) => {
      if (Array.isArray(v)) {
        out[k] = v
          .map((item) => String(item || '').trim())
          .filter((item) => item.length >= 2);
      }
    });
    return out;
  } catch {
    return {};
  }
}

export function saveFieldHistory(history: Record<string, string[]>): Record<string, string[]> {
  const sanitized: Record<string, string[]> = {};
  if (history && typeof history === 'object') {
    Object.entries(history).forEach(([k, v]) => {
      if (!k || !Array.isArray(v)) return;
      const cleaned = v
        .map((item) => String(item || '').trim())
        .filter((item) => item.length >= 2)
        .slice(0, MAX_PHRASES_PER_FIELD);
      if (cleaned.length > 0) {
        sanitized[k] = cleaned;
      }
    });
  }
  try {
    localStorage.setItem(FIELD_HISTORY_STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // ignore quota errors
  }
  return sanitized;
}

function writeFieldHistory(history: Record<string, string[]>): void {
  saveFieldHistory(history);
}

export function recordFieldPhrases(
  entries: Array<{ key: string; value: string }>
): Record<string, string[]> {
  const history = loadFieldHistory();
  let changed = false;

  entries.forEach(({ key, value }) => {
    const clean = String(value || '').trim();
    if (!key || clean.length < 2) return;
    const normClean = normalizeSuggestionText(clean);
    const existing = history[key] || [];
    const filtered = existing.filter(
      (item) => normalizeSuggestionText(item) !== normClean
    );
    history[key] = [clean, ...filtered].slice(0, MAX_PHRASES_PER_FIELD);
    changed = true;
  });

  if (changed) {
    writeFieldHistory(history);
  }
  return history;
}

export function recordFieldPhrase(
  key: string,
  value: string
): Record<string, string[]> {
  return recordFieldPhrases([{ key, value }]);
}

export function removeFieldPhrase(
  key: string,
  value: string
): Record<string, string[]> {
  const history = loadFieldHistory();
  const normTarget = normalizeSuggestionText(value);
  if (!history[key]) return history;
  history[key] = history[key].filter(
    (item) => normalizeSuggestionText(item) !== normTarget
  );
  writeFieldHistory(history);
  return history;
}

export function mergeUniquePhrases(
  ...lists: Array<Array<string | undefined | null>>
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  lists.forEach((list) => {
    list.forEach((raw) => {
      const clean = String(raw || '').trim();
      if (clean.length < 2) return;
      const norm = normalizeSuggestionText(clean);
      if (seen.has(norm)) return;
      seen.add(norm);
      result.push(clean);
    });
  });

  return result;
}

export interface SuggestionMatchResult {
  items: string[];
  prefix: string;
}

export function filterPhraseSuggestions(
  candidates: string[],
  rawQuery: string,
  maxItems = 8
): SuggestionMatchResult {
  const trimmedFull = rawQuery.trim();
  if (!trimmedFull) {
    return { items: [], prefix: '' };
  }

  const rankCandidates = (qNorm: string) => {
    const startsWith: string[] = [];
    const wordStartsWith: string[] = [];
    const contains: string[] = [];

    candidates.forEach((candidate) => {
      const candNorm = normalizeSuggestionText(candidate);
      if (!candNorm || candNorm === qNorm) return;
      if (candNorm.startsWith(qNorm)) {
        startsWith.push(candidate);
      } else {
        const words = candNorm.split(/[\s,;/()\-]+/);
        if (words.some((w) => w.startsWith(qNorm))) {
          wordStartsWith.push(candidate);
        } else if (candNorm.includes(qNorm)) {
          contains.push(candidate);
        }
      }
    });

    return [...startsWith, ...wordStartsWith, ...contains].slice(0, maxItems);
  };

  const fullNorm = normalizeSuggestionText(trimmedFull);
  const fullMatches = rankCandidates(fullNorm);
  if (fullMatches.length > 0) {
    return { items: fullMatches, prefix: '' };
  }

  // If the user is typing a comma-separated list (e.g. multiple medications or notes),
  // match the active trailing segment after the last comma.
  const lastCommaIdx = rawQuery.lastIndexOf(',');
  if (lastCommaIdx >= 0) {
    const prefix = rawQuery.slice(0, lastCommaIdx + 1) + ' ';
    const segment = rawQuery.slice(lastCommaIdx + 1).trim();
    if (segment.length >= 2) {
      const segMatches = rankCandidates(normalizeSuggestionText(segment));
      if (segMatches.length > 0) {
        return { items: segMatches, prefix };
      }
    }
  }

  return { items: [], prefix: '' };
}
