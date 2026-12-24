import { KNOWN_CHARACTERS, KNOWN_CLASSES } from '../data/dictionaries';

export function cleanAlphaText(str: string): string {
  return (str || '').replace(/[^a-zA-Z\s'-]/g, '').replace(/\s+/g, ' ').trim();
}

export function levenshtein(a: string, b: string): number {
  const dp: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] =
        a[i - 1] === b[j - 1]
          ? dp[i - 1][j - 1]
          : Math.min(dp[i - 1][j - 1] + 1, dp[i][j - 1] + 1, dp[i - 1][j] + 1);
    }
  }
  return dp[a.length][b.length];
}

// Common 2-char <-> 1-char serif OCR confusions (e.g. "Ivyaine" -> "Nydine")
const MULTI_CHAR_CONFUSIONS: ReadonlyArray<readonly [string, string, number]> = [
  ['iv', 'n', 0.65],
  ['ri', 'n', 0.65],
  ['ii', 'n', 0.65],
  ['fi', 'n', 0.70],
  ['rn', 'm', 0.55],
  ['nn', 'm', 0.65],
  ['ni', 'm', 0.70],
  ['in', 'm', 0.70],
  ['cl', 'd', 0.60],
  ['ol', 'd', 0.65],
  ['vv', 'w', 0.55],
  ['li', 'h', 0.65],
  ['tl', 'h', 0.70],
  ['ij', 'y', 0.70],
];

// Single-char visual similarity groups in serif fonts (discounted substitution cost)
const SINGLE_CHAR_GROUPS: readonly string[] = [
  'iljt1',
  'adoec',
  'uvn',
  'nhm',
  'rtf',
  'sge',
  'bdh',
  'pq',
  'ck',
];

function singleSubCost(a: string, b: string): number {
  if (a === b) return 0;
  for (const group of SINGLE_CHAR_GROUPS) {
    if (group.includes(a) && group.includes(b)) return 0.5;
  }
  return 1.0;
}

/**
 * OCR-aware weighted edit distance that discounts common serif OCR mistakes
 * like "Iv" <-> "N", "rn" <-> "m", "cl" <-> "d", and "a" <-> "d".
 */
export function ocrWeightedDistance(rawA: string, rawB: string): number {
  const a = rawA.toLowerCase();
  const b = rawB.toLowerCase();
  const m = a.length;
  const n = b.length;

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(Infinity));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      let best = Math.min(
        dp[i - 1][j] + 1.0,
        dp[i][j - 1] + 1.0,
        dp[i - 1][j - 1] + singleSubCost(a[i - 1], b[j - 1]),
      );

      // Adjacent transposition (e.g. "ni" <-> "in")
      if (i >= 2 && j >= 2 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, dp[i - 2][j - 2] + 0.75);
      }

      // 2-char in `a` <-> 1-char in `b`
      if (i >= 2) {
        const pairA = a[i - 2] + a[i - 1];
        const charB = b[j - 1];
        for (const [two, one, cost] of MULTI_CHAR_CONFUSIONS) {
          if (pairA === two && charB === one) {
            best = Math.min(best, dp[i - 2][j - 1] + cost);
          }
        }
      }

      // 1-char in `a` <-> 2-char in `b`
      if (j >= 2) {
        const charA = a[i - 1];
        const pairB = b[j - 2] + b[j - 1];
        for (const [two, one, cost] of MULTI_CHAR_CONFUSIONS) {
          if (charA === one && pairB === two) {
            best = Math.min(best, dp[i - 1][j - 2] + cost);
          }
        }
      }

      dp[i][j] = best;
    }
  }

  return dp[m][n];
}

function maxWeightedDistanceForLength(wordLength: number): number {
  if (wordLength <= 2) return 0.5;
  if (wordLength <= 4) return 1.1;
  if (wordLength <= 7) return 2.0;
  return 2.6;
}

export function snapToDictionary(
  raw: string,
  dict: readonly string[],
  maxDist = 3,
  scaleByLength = false,
): string {
  if (!raw) return '';
  let best = raw;
  let bestDist = Infinity;
  const target = raw.toLowerCase();

  for (const candidate of dict) {
    const dist = ocrWeightedDistance(target, candidate);
    if (dist < bestDist) {
      bestDist = dist;
      best = candidate;
    }
  }

  const limit = scaleByLength
    ? Math.min(maxDist, maxWeightedDistanceForLength(Math.min(raw.length, best.length)))
    : maxDist;

  return bestDist <= limit ? best : raw;
}

export interface NameResolutionOptions {
  cachedNames?: readonly string[];
  protagonistName?: string;
}

export interface ResolvedNameResult {
  name: string;
  matchedKnown: boolean;
  matchedBy: 'protagonist' | 'dictionary' | 'cached' | 'raw';
  distance: number;
}

/**
 * Resolves an OCR'd character name using OCR-confusion weighted distance with priority:
 * 1. Configured Protagonist / Avatar name
 * 2. Pre-defined KNOWN_CHARACTERS dictionary
 * 3. Already-cached roster names
 * 4. Raw cleaned OCR text (marked matchedKnown = false so strict auto-merge rejects garbage)
 */
export function resolveCharacterNameDetailed(
  rawText: string,
  options: NameResolutionOptions = {},
): ResolvedNameResult {
  const cleaned = cleanAlphaText(rawText);
  if (!cleaned) {
    return { name: '', matchedKnown: false, matchedBy: 'raw', distance: Infinity };
  }

  // 1. Protagonist / Avatar name check
  const protagonist = options.protagonistName?.trim();
  if (protagonist) {
    const dist = ocrWeightedDistance(cleaned, protagonist);
    const limit = maxWeightedDistanceForLength(Math.min(cleaned.length, protagonist.length));
    if (dist <= limit) {
      return { name: protagonist, matchedKnown: true, matchedBy: 'protagonist', distance: dist };
    }
  }

  // 2. Known roster dictionary (OCR-weighted so e.g. "Ivyaine" -> "Nydine" at dist 1.15)
  let bestKnown = '';
  let bestKnownDist = Infinity;
  for (const candidate of KNOWN_CHARACTERS) {
    const dist = ocrWeightedDistance(cleaned, candidate);
    if (dist < bestKnownDist) {
      bestKnownDist = dist;
      bestKnown = candidate;
    }
  }

  if (bestKnown) {
    const limit = maxWeightedDistanceForLength(Math.min(cleaned.length, bestKnown.length));
    // Also reject wildly different lengths (e.g. "EE" vs "Mu" or "Io")
    const lenRatio = Math.max(cleaned.length, bestKnown.length) / Math.max(1, Math.min(cleaned.length, bestKnown.length));
    if (bestKnownDist <= limit && lenRatio <= 1.65) {
      return { name: bestKnown, matchedKnown: true, matchedBy: 'dictionary', distance: bestKnownDist };
    }
  }

  // 3. Already-cached roster names (preserves custom names across tabs if user manually saved one)
  if (options.cachedNames && options.cachedNames.length > 0) {
    let bestCached = '';
    let bestCachedDist = Infinity;
    for (const cached of options.cachedNames) {
      const dist = ocrWeightedDistance(cleaned, cached);
      if (dist < bestCachedDist) {
        bestCachedDist = dist;
        bestCached = cached;
      }
    }
    if (bestCached) {
      const limit = Math.min(1.6, maxWeightedDistanceForLength(Math.min(cleaned.length, bestCached.length)));
      if (bestCachedDist <= limit) {
        return { name: bestCached, matchedKnown: true, matchedBy: 'cached', distance: bestCachedDist };
      }
    }
  }

  return { name: cleaned, matchedKnown: false, matchedBy: 'raw', distance: bestKnownDist };
}

export function resolveCharacterName(
  rawText: string,
  options: NameResolutionOptions = {},
): string {
  return resolveCharacterNameDetailed(rawText, options).name;
}

export function isKnownOrProtagonistName(
  name: string,
  protagonistName?: string,
): boolean {
  const target = name.trim().toLowerCase();
  if (!target) return false;
  if (protagonistName?.trim().toLowerCase() === target) return true;
  return KNOWN_CHARACTERS.some((c) => c.toLowerCase() === target);
}

export interface ResolvedClassResult {
  name: string;
  matchedKnown: boolean;
  distance: number;
}

export function isKnownClassName(className: string): boolean {
  const target = className.trim().toLowerCase();
  if (!target) return false;
  return KNOWN_CLASSES.some((c) => c.toLowerCase() === target);
}

export function resolveClassNameDetailed(rawText: string): ResolvedClassResult {
  const cleaned = cleanAlphaText(rawText).replace(/^[A-Za-z]\s+/, '');
  if (!cleaned) {
    return { name: '', matchedKnown: false, distance: Infinity };
  }

  // Unit List classes can have 1-2 trailing movement/armor icons right after the text
  // (e.g. "Castle Knight [boot][shield]"), which Tesseract may read as 1-3 char trailing tokens.
  const tokens = cleaned.split(' ');
  const candidates: string[] = [cleaned];
  for (let drop = 1; drop <= 2 && tokens.length - drop >= 1; drop++) {
    const trailing = tokens.slice(tokens.length - drop);
    if (trailing.every((t) => t.length <= 3)) {
      candidates.push(tokens.slice(0, tokens.length - drop).join(' '));
    }
  }

  let bestMatch = cleaned;
  let bestCand = cleaned;
  let bestDist = Infinity;

  for (const cand of candidates) {
    for (const known of KNOWN_CLASSES) {
      const dist = ocrWeightedDistance(cand, known);
      if (dist < bestDist) {
        bestDist = dist;
        bestMatch = known;
        bestCand = cand;
      }
    }
  }

  const minLen = Math.min(bestCand.length, bestMatch.length);
  const maxLen = Math.max(bestCand.length, bestMatch.length);
  const lenRatio = maxLen / Math.max(1, minLen);
  const limit = Math.min(3.5, Math.max(1.2, minLen * 0.45));

  if (bestDist <= limit && lenRatio <= 1.75) {
    return { name: bestMatch, matchedKnown: true, distance: bestDist };
  }

  return { name: cleaned, matchedKnown: false, distance: bestDist };
}

export function resolveClassName(rawText: string): string {
  return resolveClassNameDetailed(rawText).name;
}
