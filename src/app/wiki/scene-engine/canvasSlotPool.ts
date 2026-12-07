/**
 * Hard-capped LRU pool of live in-place WebGL canvas slots (max <= 2 active contexts).
 * Evicted slots capture one static snapshot image in-place before releasing their WebGL
 * context, preventing multi-figure pages from exhausting browser WebGL limits with 0 scroll tear.
 */
export const MAX_ACTIVE_CANVAS_SLOTS = 2;

const SNAPSHOT_ATTR = "data-frozen-snapshot";

export interface CanvasSlotEntry {
  readonly id: string;
  readonly host: HTMLElement;
  pinned?: boolean;
  captureSnapshot: () => string | null;
  evict: () => void;
}

const activeSlots = new Map<string, CanvasSlotEntry>();

export function clearFrozenSnapshot(host: HTMLElement): void {
  const existing = host.querySelector<HTMLElement>(`[${SNAPSHOT_ATTR}="true"]`);
  existing?.remove();
}

export function stampFrozenSnapshot(host: HTMLElement, dataUrl: string | null): void {
  clearFrozenSnapshot(host);
  if (!dataUrl || typeof document === "undefined") return;
  const img = document.createElement("img");
  img.setAttribute(SNAPSHOT_ATTR, "true");
  img.alt = "";
  img.setAttribute("aria-hidden", "true");
  img.src = dataUrl;
  img.style.position = "absolute";
  img.style.inset = "0";
  img.style.width = "100%";
  img.style.height = "100%";
  img.style.objectFit = "contain";
  img.style.pointerEvents = "none";
  img.style.zIndex = "0";
  host.prepend(img);
}

/** Capture a WebGL canvas as a PNG data URL safely (returns null if tainted/unavailable). */
export function captureCanvasDataUrl(host: HTMLElement): string | null {
  const canvas = host.querySelector("canvas");
  if (!canvas || canvas.width === 0 || canvas.height === 0) return null;
  try {
    return canvas.toDataURL("image/png");
  } catch {
    return null;
  }
}

export function acquireCanvasSlot(entry: CanvasSlotEntry): void {
  clearFrozenSnapshot(entry.host);
  if (activeSlots.has(entry.id)) {
    activeSlots.delete(entry.id);
  }
  activeSlots.set(entry.id, entry);

  while (activeSlots.size > MAX_ACTIVE_CANVAS_SLOTS) {
    let victim: CanvasSlotEntry | undefined;
    for (const candidate of activeSlots.values()) {
      if (candidate.id === entry.id || candidate.pinned) continue;
      victim = candidate;
      break;
    }
    if (!victim) break;
    activeSlots.delete(victim.id);
    const snap = victim.captureSnapshot();
    try {
      victim.evict();
    } finally {
      stampFrozenSnapshot(victim.host, snap);
    }
  }
}

export function touchCanvasSlot(id: string): void {
  const existing = activeSlots.get(id);
  if (!existing) return;
  activeSlots.delete(id);
  activeSlots.set(id, existing);
}

export function setCanvasSlotPinned(id: string, pinned: boolean): void {
  const existing = activeSlots.get(id);
  if (existing) existing.pinned = pinned;
}

export function releaseCanvasSlot(id: string, preserveSnapshot = false): void {
  const existing = activeSlots.get(id);
  if (!existing) return;
  activeSlots.delete(id);
  if (preserveSnapshot) {
    const snap = existing.captureSnapshot();
    stampFrozenSnapshot(existing.host, snap);
  } else {
    clearFrozenSnapshot(existing.host);
  }
}

export function getActiveCanvasSlotCount(): number {
  return activeSlots.size;
}
