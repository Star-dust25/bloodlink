export interface DynamicColumnConfig<T extends string> {
  id: T;
  label: string;
  width: number;
  minWidth: number;
}

export const MAX_DYNAMIC_COL_WIDTH = 440;

export function readStorageKey(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

export function saveStorageKey(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
    }
  } catch {
    // noop en entornos restringidos
  }
}

export function removeStorageKey(key: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(key);
    }
  } catch {
    // noop
  }
}

export function loadStoredColumns<T extends string>(
  storageKey: string,
  defaults: readonly DynamicColumnConfig<T>[]
): DynamicColumnConfig<T>[] {
  const fallback = defaults.map((c) => ({ ...c }));
  try {
    const raw = readStorageKey(storageKey);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Array<{ id?: T; width?: number }>;
    if (!Array.isArray(parsed) || parsed.length !== defaults.length) return fallback;

    const byId = new Map(defaults.map((c) => [c.id, c]));
    const seen = new Set<T>();
    const rebuilt: DynamicColumnConfig<T>[] = [];

    for (const item of parsed) {
      if (!item?.id || seen.has(item.id)) return fallback;
      const base = byId.get(item.id);
      if (!base) return fallback;
      seen.add(item.id);
      const w =
        typeof item.width === 'number' && Number.isFinite(item.width)
          ? Math.min(MAX_DYNAMIC_COL_WIDTH, Math.max(base.minWidth, Math.round(item.width)))
          : base.width;
      rebuilt.push({ ...base, width: w });
    }
    return rebuilt;
  } catch {
    return fallback;
  }
}

export function saveStoredColumns<T extends string>(
  storageKey: string,
  cols: readonly DynamicColumnConfig<T>[]
): void {
  const compact = cols.map((c) => ({ id: c.id, width: c.width }));
  saveStorageKey(storageKey, JSON.stringify(compact));
}

export function computeDropEdge<T extends string>(
  cols: readonly DynamicColumnConfig<T>[],
  draggedId: T | null,
  dropTargetId: T | null,
  targetColId: T
): 'before' | 'after' | null {
  if (!draggedId || !dropTargetId || dropTargetId !== targetColId || draggedId === targetColId) {
    return null;
  }
  const fromIdx = cols.findIndex((c) => c.id === draggedId);
  const toIdx = cols.findIndex((c) => c.id === targetColId);
  if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return null;
  return fromIdx > toIdx ? 'before' : 'after';
}

export function createColumnDragGhost(label: string): HTMLElement {
  const ghost = document.createElement('div');
  ghost.className = 'col-drag-ghost';

  const svgNs = 'http://www.w3.org/2000/svg';
  const grip = document.createElementNS(svgNs, 'svg');
  grip.setAttribute('width', '10');
  grip.setAttribute('height', '14');
  grip.setAttribute('viewBox', '0 0 10 14');
  grip.setAttribute('fill', 'currentColor');
  grip.setAttribute('aria-hidden', 'true');
  for (const [cx, cy] of [
    ['2.5', '3'],
    ['7.5', '3'],
    ['2.5', '7'],
    ['7.5', '7'],
    ['2.5', '11'],
    ['7.5', '11'],
  ]) {
    const dot = document.createElementNS(svgNs, 'circle');
    dot.setAttribute('cx', cx);
    dot.setAttribute('cy', cy);
    dot.setAttribute('r', '1.2');
    grip.appendChild(dot);
  }

  const text = document.createElement('span');
  text.textContent = label;

  ghost.appendChild(grip);
  ghost.appendChild(text);
  return ghost;
}

export function buildPaginationItems(
  currentPage: number,
  totalPages: number
): Array<number | 'ellipsis'> {
  if (totalPages <= 5) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }

  const items: Array<number | 'ellipsis'> = [1];
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(totalPages - 1, currentPage + 1);

  if (start > 2) items.push('ellipsis');
  for (let p = start; p <= end; p++) items.push(p);
  if (end < totalPages - 1) items.push('ellipsis');
  items.push(totalPages);

  return items;
}
