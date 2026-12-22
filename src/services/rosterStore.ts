import { STAT_KEYS, STORAGE_KEY } from '../data/rois';
import type { RosterCache, SavedUnit, UnitFormState, UnitStats } from '../types/unit';

export function readRosterCache(): RosterCache {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as RosterCache) : {};
  } catch {
    return {};
  }
}

export function writeRosterCache(data: RosterCache): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

export function clearRosterCache(): void {
  localStorage.removeItem(STORAGE_KEY);
}

export function createEmptyUnitForm(): UnitFormState {
  return {
    name: '',
    class: '',
    lv: '',
    hp: '',
    mov: '',
    rating: '',
    str: '',
    mag: '',
    spd: '',
    dex: '',
    def: '',
    res: '',
    lck: '',
    cha: '',
  };
}

export function unitToFormState(unit: SavedUnit): UnitFormState {
  return {
    name: unit.name,
    class: unit.class,
    lv: String(unit.lv),
    hp: String(unit.hp),
    mov: String(unit.mov),
    rating: String(unit.rating),
    str: String(unit.stats.str),
    mag: String(unit.stats.mag),
    spd: String(unit.stats.spd),
    dex: String(unit.stats.dex),
    def: String(unit.stats.def),
    res: String(unit.stats.res),
    lck: String(unit.stats.lck),
    cha: String(unit.stats.cha),
  };
}

export function computeChecksum(form: UnitFormState): {
  sum: number;
  rating: number;
  isValid: boolean;
} {
  const rating = parseInt(form.rating, 10) || 0;
  const sum = STAT_KEYS.reduce((acc, k) => acc + (parseInt(form[k], 10) || 0), 0);
  return { sum, rating, isValid: rating > 0 && sum === rating };
}

export function formStateToSavedUnit(form: UnitFormState): SavedUnit {
  const name = form.name.trim();
  const unitClass = form.class.trim() || 'Unknown';
  const lv = parseInt(form.lv, 10) || 1;
  const hp = parseInt(form.hp, 10) || 0;
  const mov = parseInt(form.mov, 10) || 0;
  const rating = parseInt(form.rating, 10) || 0;

  const stats = {} as UnitStats;
  for (const k of STAT_KEYS) {
    stats[k] = parseInt(form[k], 10) || 0;
  }

  const statSum = Object.values(stats).reduce((a, b) => a + b, 0);

  return {
    name,
    class: unitClass,
    lv,
    hp,
    mov,
    rating,
    ratingVerified: rating > 0 && statSum === rating,
    stats,
    updatedAt: new Date().toISOString(),
  };
}

export function downloadRosterJson(roster: RosterCache): void {
  const payload = {
    game: "Fire Emblem: Fortune's Weave",
    exportedAt: new Date().toISOString(),
    storageKey: STORAGE_KEY,
    units: roster,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `fortunes_weave_roster_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function copyRosterJson(roster: RosterCache): Promise<boolean> {
  const jsonStr = JSON.stringify(roster, null, 2);

  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(jsonStr);
      return true;
    } catch {
      // Fall back to execCommand below
    }
  }

  const ta = document.createElement('textarea');
  ta.value = jsonStr;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    ta.remove();
  }
}
