import type { StatKey } from '../types/unit';

export type FullStatKey = 'hp' | StatKey;

export type ClassStatModifiers = Record<FullStatKey, number>;

const ZERO_MODIFIERS: ClassStatModifiers = {
  hp: 0,
  str: 0,
  mag: 0,
  spd: 0,
  dex: 0,
  def: 0,
  res: 0,
  lck: 0,
  cha: 0,
};

/**
 * Class Base Stat Modifiers from Fortune's Weave Planning ("Base Stat Modifiers" sheet).
 * Subtracted from raw stats when "Normalize Stats" is enabled in View Roster.
 */
export const CLASS_BASE_STAT_MODIFIERS: Record<string, ClassStatModifiers> = {
  Commoner: { ...ZERO_MODIFIERS },
  Noble: { ...ZERO_MODIFIERS },
  'Commoner / Noble': { ...ZERO_MODIFIERS },
  Gladiator: { hp: 1, str: 1, mag: 0, spd: 0, dex: 0, def: 0, res: 0, lck: 0, cha: 0 },
  Hunter: { hp: 0, str: 0, mag: 0, spd: 1, dex: 1, def: 0, res: 0, lck: 0, cha: 0 },
  Soldier: { hp: 0, str: 1, mag: 0, spd: 0, dex: 0, def: 1, res: 0, lck: 0, cha: 0 },
  'Ornius Rider': { hp: 0, str: 0, mag: 0, spd: 3, dex: 1, def: 0, res: 0, lck: 1, cha: 0 },
  Diviner: { hp: 0, str: 0, mag: 1, spd: 0, dex: 0, def: 0, res: 1, lck: 0, cha: 0 },
  Myrmidon: { hp: 1, str: 0, mag: 0, spd: 2, dex: 0, def: 0, res: -1, lck: 0, cha: 0 },
  Brigand: { hp: 3, str: 2, mag: 0, spd: 0, dex: 0, def: 1, res: -1, lck: 0, cha: 0 },
  Pugilist: { hp: 2, str: 1, mag: 0, spd: 1, dex: 0, def: 2, res: -1, lck: 0, cha: 0 },
  Archer: { hp: 0, str: 0, mag: 0, spd: 2, dex: 2, def: 1, res: 0, lck: 0, cha: 0 },
  Rogue: { hp: 0, str: 0, mag: 0, spd: 3, dex: 1, def: 0, res: 1, lck: 1, cha: -1 },
  'Armored Knight': { hp: 2, str: 1, mag: 0, spd: -2, dex: 0, def: 4, res: 0, lck: 0, cha: 0 },
  'Light Cavalry': { hp: 1, str: 1, mag: 0, spd: 1, dex: 0, def: 2, res: 0, lck: 0, cha: 1 },
  Charioteer: { hp: 3, str: 1, mag: 0, spd: -2, dex: 3, def: 3, res: 0, lck: 0, cha: 1 },
  'Armored Ornius Rider': { hp: 1, str: 0, mag: 0, spd: 2, dex: 0, def: 2, res: 0, lck: 0, cha: 0 },
  'Wing Soldier': { hp: 0, str: 0, mag: 0, spd: 4, dex: 1, def: 1, res: 2, lck: 0, cha: 1 },
  Shaman: { hp: 0, str: 0, mag: 2, spd: 1, dex: 1, def: 0, res: 2, lck: 0, cha: -1 },
  Priest: { hp: 0, str: 0, mag: 1, spd: 0, dex: 0, def: 0, res: 3, lck: 2, cha: 1 },
  Shido: { hp: 3, str: 0, mag: 0, spd: 7, dex: 3, def: 0, res: 0, lck: 0, cha: 0 },
  Dancer: { hp: 4, str: 0, mag: 0, spd: 9, dex: 5, def: 0, res: 0, lck: 0, cha: 5 },
  Warrior: { hp: 4, str: 4, mag: 0, spd: 1, dex: 0, def: 0, res: 0, lck: 0, cha: 0 },
  Blacksmith: { hp: 5, str: 1, mag: 1, spd: 1, dex: 0, def: 3, res: 1, lck: 0, cha: 0 },
  Sniper: { hp: 1, str: 0, mag: 0, spd: 5, dex: 5, def: 0, res: 0, lck: 0, cha: 0 },
  'Forest Knight': { hp: 1, str: 0, mag: 0, spd: 5, dex: 2, def: 1, res: 0, lck: 0, cha: 0 },
  Ranger: { hp: 1, str: 0, mag: 0, spd: 7, dex: 4, def: 0, res: 1, lck: 1, cha: 1 },
  Guardian: { hp: 3, str: 1, mag: 0, spd: 1, dex: 0, def: 3, res: 4, lck: 0, cha: 0 },
  Dreadnought: { hp: 5, str: 3, mag: 0, spd: -5, dex: 0, def: 9, res: -1, lck: 0, cha: 0 },
  Bardinger: { hp: 3, str: 0, mag: 0, spd: 1, dex: 0, def: 1, res: 0, lck: 0, cha: 3 },
  Cataphract: { hp: 5, str: 2, mag: 0, spd: -1, dex: 0, def: 5, res: 0, lck: 0, cha: 0 },
  Caladrius: { hp: 2, str: 0, mag: 1, spd: 3, dex: 0, def: 1, res: 2, lck: 0, cha: 0 },
  Dragoon: { hp: 2, str: 1, mag: 0, spd: 3, dex: 1, def: 1, res: 0, lck: 0, cha: 0 },
  Ovate: { hp: 1, str: 0, mag: 4, spd: 3, dex: 4, def: 0, res: 4, lck: 0, cha: -1 },
  Bishop: { hp: 1, str: 0, mag: 3, spd: 1, dex: 0, def: 0, res: 5, lck: 3, cha: 3 },
  Troubadour: { hp: 0, str: 0, mag: 1, spd: 1, dex: 1, def: 1, res: 2, lck: 0, cha: 3 },
  'Elephant Rider': { hp: 10, str: 2, mag: 0, spd: -5, dex: 3, def: 7, res: 0, lck: 0, cha: 3 },
  Battlemaster: { hp: 13, str: 6, mag: 0, spd: 2, dex: 0, def: 4, res: 0, lck: 0, cha: 0 },
  Swordmaster: { hp: 5, str: 2, mag: 0, spd: 7, dex: 7, def: 0, res: 0, lck: 0, cha: 0 },
  'High Savant': { hp: 5, str: 2, mag: 2, spd: 3, dex: 3, def: 2, res: 0, lck: 0, cha: 0 },
  'War Monk': { hp: 5, str: 2, mag: 0, spd: 5, dex: 2, def: 2, res: 4, lck: 0, cha: 0 },
  'Bow Adept': { hp: 4, str: 2, mag: 0, spd: 5, dex: 9, def: 0, res: 0, lck: 0, cha: 0 },
  'Bow Knight': { hp: 3, str: 2, mag: 0, spd: 7, dex: 5, def: 2, res: 0, lck: 0, cha: 0 },
  'Shadow Seeker': { hp: 4, str: 0, mag: 0, spd: 9, dex: 7, def: 0, res: 0, lck: 2, cha: -2 },
  Sentinel: { hp: 5, str: 4, mag: 0, spd: 2, dex: 4, def: 4, res: 5, lck: 0, cha: 0 },
  'Castle Knight': { hp: 9, str: 6, mag: 0, spd: -6, dex: 4, def: 13, res: -2, lck: 0, cha: 0 },
  Orichaldia: { hp: 7, str: 3, mag: 0, spd: 2, dex: 3, def: 2, res: 0, lck: 0, cha: 2 },
  'Great Knight': { hp: 12, str: 5, mag: 0, spd: -4, dex: 2, def: 5, res: 0, lck: 0, cha: 0 },
  'Celestial Trooper': { hp: 3, str: 0, mag: 0, spd: 5, dex: 3, def: 0, res: 5, lck: 0, cha: 2 },
  'Bau Lord': { hp: 5, str: 2, mag: 0, spd: 3, dex: 3, def: 3, res: 0, lck: 0, cha: 0 },
  Druid: { hp: 4, str: 0, mag: 7, spd: 4, dex: 7, def: 0, res: 5, lck: 0, cha: -2 },
  Wiseman: { hp: 4, str: 0, mag: 5, spd: 2, dex: 2, def: 0, res: 9, lck: 4, cha: 2 },
  Valkyrium: { hp: 2, str: 0, mag: 2, spd: 2, dex: 3, def: 2, res: 3, lck: 0, cha: 2 },
  'The Blade': { hp: 7, str: 4, mag: 4, spd: 7, dex: 7, def: 0, res: 0, lck: 0, cha: 2 },
  'The Apsara': { hp: 5, str: 2, mag: 4, spd: 7, dex: 5, def: 0, res: 0, lck: 0, cha: 9 },
  'The Eternal': { hp: 12, str: 6, mag: 0, spd: 2, dex: 1, def: 5, res: 0, lck: 0, cha: 2 },
  'The Godhand': { hp: 7, str: 4, mag: 4, spd: 5, dex: 2, def: 4, res: 5, lck: 0, cha: 2 },
  'The Calamity': { hp: 5, str: 2, mag: 4, spd: 7, dex: 5, def: 0, res: 4, lck: 4, cha: 0 },
  'The Trident': { hp: 7, str: 4, mag: 4, spd: 2, dex: 4, def: 5, res: 5, lck: 0, cha: 2 },
  'The Cavalier': { hp: 11, str: 3, mag: 0, spd: 4, dex: 5, def: 5, res: 1, lck: 0, cha: 2 },
  'The Avatar': { hp: 5, str: 0, mag: 9, spd: 2, dex: 2, def: 0, res: 9, lck: 5, cha: 2 },
};

const LOWERCASE_LOOKUP = new Map<string, ClassStatModifiers>(
  Object.entries(CLASS_BASE_STAT_MODIFIERS).map(([name, mods]) => [name.toLowerCase(), mods]),
);

export function getClassStatModifiers(className?: string): {
  modifiers: ClassStatModifiers;
  matched: boolean;
} {
  const key = className?.trim().toLowerCase();
  if (!key) {
    return { modifiers: ZERO_MODIFIERS, matched: false };
  }
  const found = LOWERCASE_LOOKUP.get(key);
  if (found) {
    return { modifiers: found, matched: true };
  }
  return { modifiers: ZERO_MODIFIERS, matched: false };
}
