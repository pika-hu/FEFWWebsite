import type { RosterCache } from './unit';

export const MAX_SAVE_SLOTS = 25;

export type AppPage = 'extractor' | 'saved-rosters';

export interface SaveSlot {
  slotId: number;
  name: string;
  savedAt: string;
  unitCount: number;
  roster: RosterCache;
}

export type SaveSlotMap = Partial<Record<number, SaveSlot>>;
