import { STORAGE_KEY } from '../data/rois';
import { MAX_SAVE_SLOTS, type SaveSlot, type SaveSlotMap } from '../types/saveSlot';
import type { RosterCache, SavedUnit } from '../types/unit';
import { normalizeSavedUnit } from './rosterStore';

export const SAVE_SLOTS_STORAGE_KEY = 'fe_fortunes_weave_save_slots_v1';

export function cloneRoster(roster: RosterCache): RosterCache {
  const cloned: RosterCache = {};
  for (const [key, unit] of Object.entries(roster)) {
    if (!unit || typeof unit !== 'object' || !unit.name) continue;
    cloned[key] = normalizeSavedUnit({
      ...unit,
      stats: unit.stats ? { ...unit.stats } : undefined,
      boostedStats: unit.boostedStats ? { ...unit.boostedStats } : undefined,
      sources: unit.sources ? [...unit.sources] : undefined,
    });
  }
  return cloned;
}

export function readSaveSlots(): SaveSlotMap {
  try {
    const raw = localStorage.getItem(SAVE_SLOTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};

    const result: SaveSlotMap = {};
    for (let id = 1; id <= MAX_SAVE_SLOTS; id++) {
      const candidate = parsed[String(id)] as Partial<SaveSlot> | undefined;
      if (!candidate || typeof candidate !== 'object' || !candidate.roster) continue;
      const normalizedRoster = cloneRoster(candidate.roster as RosterCache);
      const unitCount = Object.keys(normalizedRoster).length;
      result[id] = {
        slotId: id,
        name:
          typeof candidate.name === 'string' && candidate.name.trim()
            ? candidate.name.trim()
            : `Slot ${id}`,
        savedAt:
          typeof candidate.savedAt === 'string' && candidate.savedAt
            ? candidate.savedAt
            : new Date().toISOString(),
        unitCount,
        roster: normalizedRoster,
      };
    }
    return result;
  } catch {
    return {};
  }
}

export function writeSaveSlots(slots: SaveSlotMap): { ok: boolean; error?: string } {
  try {
    localStorage.setItem(SAVE_SLOTS_STORAGE_KEY, JSON.stringify(slots));
    return { ok: true };
  } catch (err) {
    const message =
      err instanceof DOMException && err.name === 'QuotaExceededError'
        ? 'Browser localStorage quota exceeded. Delete unused save slots or export to JSON.'
        : 'Failed to save roster slot to localStorage.';
    return { ok: false, error: message };
  }
}

export function createSaveSlotEntry(
  slotId: number,
  name: string,
  roster: RosterCache,
): SaveSlot {
  const cloned = cloneRoster(roster);
  const trimmedName = name.trim() || `Slot ${slotId}`;
  return {
    slotId,
    name: trimmedName,
    savedAt: new Date().toISOString(),
    unitCount: Object.keys(cloned).length,
    roster: cloned,
  };
}

export function countOccupiedSlots(slots: SaveSlotMap): number {
  let count = 0;
  for (let id = 1; id <= MAX_SAVE_SLOTS; id++) {
    if (slots[id]) count++;
  }
  return count;
}

export function formatSlotTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown date';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function downloadSlotJson(slot: SaveSlot): void {
  const safeSlug = slot.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  const payload = {
    game: "Fire Emblem: Fortune's Weave",
    slotId: slot.slotId,
    slotName: slot.name,
    exportedAt: new Date().toISOString(),
    storageKey: STORAGE_KEY,
    units: slot.roster,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `fortunes_weave_slot${slot.slotId}_${safeSlug || 'roster'}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export interface ImportedRosterResult {
  roster: RosterCache;
  unitCount: number;
  suggestedName?: string;
}

/**
 * Parses either a downloaded roster export ({ units: { ... }, slotName? })
 * or a raw RosterCache JSON object copied via "Copy JSON".
 */
export function parseRosterJsonImport(rawText: string): ImportedRosterResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('File is not valid JSON.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('JSON must be a roster object or exported roster file.');
  }

  const obj = parsed as Record<string, unknown>;
  const suggestedName =
    typeof obj.slotName === 'string' && obj.slotName.trim() ? obj.slotName.trim() : undefined;

  const sourceMap =
    obj.units && typeof obj.units === 'object' && !Array.isArray(obj.units)
      ? (obj.units as Record<string, unknown>)
      : obj;

  const normalized: RosterCache = {};
  for (const [key, value] of Object.entries(sourceMap)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const candidate = value as Partial<SavedUnit>;
    if (typeof candidate.name !== 'string' || !candidate.name.trim()) continue;
    normalized[key] = normalizeSavedUnit({
      ...candidate,
      name: candidate.name.trim(),
      ratingVerified: Boolean(candidate.ratingVerified),
      updatedAt:
        typeof candidate.updatedAt === 'string' && candidate.updatedAt
          ? candidate.updatedAt
          : new Date().toISOString(),
    });
  }

  const unitCount = Object.keys(normalized).length;
  if (unitCount === 0) {
    throw new Error('No valid unit entries were found in that JSON file.');
  }

  return { roster: normalized, unitCount, suggestedName };
}
