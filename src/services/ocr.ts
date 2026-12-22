import { createWorker, PSM, type Worker } from 'tesseract.js';
import { KNOWN_CLASSES, KNOWN_CHARACTERS } from '../data/dictionaries';
import { BASE_ROIS } from '../data/rois';
import type {
  CalibrationSettings,
  DigitTemplateBank,
  RoiDef,
  RoiKey,
  UnitFormState,
  ViewportRect,
} from '../types/unit';
import {
  countLoadedTemplates,
  decodeTemplateVectors,
  matchNumberWithTemplates,
} from './digitTemplates';
import { buildPreprocessedPatch, getAdjustedRoi } from './imagePrep';

let persistentWorker: Worker | null = null;

async function getOcrWorker(): Promise<Worker> {
  if (!persistentWorker) {
    persistentWorker = await createWorker('eng');
  }
  return persistentWorker;
}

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

export function snapToDictionary(
  raw: string,
  dict: readonly string[],
  maxDist = 3,
): string {
  if (!raw) return '';
  let best = raw;
  let bestDist = Infinity;
  const target = raw.toLowerCase();
  for (const candidate of dict) {
    const dist = levenshtein(target, candidate.toLowerCase());
    if (dist < bestDist) {
      bestDist = dist;
      best = candidate;
    }
  }
  return bestDist <= maxDist ? best : raw;
}

export interface ExtractionCallbacks {
  onStatus: (label: string, tone?: 'working' | 'matching') => void;
  onField: (key: RoiKey, value: string) => void;
}

export interface TemplateMatchOptions {
  enabled: boolean;
  templates: DigitTemplateBank;
}

export async function extractUnitStats(
  sourceCanvas: HTMLCanvasElement,
  viewport: ViewportRect,
  calibration: CalibrationSettings,
  callbacks: ExtractionCallbacks,
  templateOptions?: TemplateMatchOptions,
): Promise<UnitFormState> {
  callbacks.onStatus('Loading OCR...', 'working');
  const worker = await getOcrWorker();

  const extracted: UnitFormState = {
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

  // 1. Scan Numeric Fields First (Template Matching if enabled, with Tesseract fallback)
  const useTpl =
    Boolean(templateOptions?.enabled) &&
    Boolean(templateOptions?.templates) &&
    countLoadedTemplates(templateOptions!.templates) > 0;

  const preDecodedTemplates = useTpl
    ? await decodeTemplateVectors(templateOptions!.templates)
    : undefined;

  let numericParamsConfigured = false;

  for (const [key, baseRoi] of Object.entries(BASE_ROIS) as [RoiKey, RoiDef][]) {
    if (baseRoi.kind !== 'num') continue;
    const patch = buildPreprocessedPatch(
      sourceCanvas,
      getAdjustedRoi(baseRoi, viewport, calibration),
      calibration.threshold,
    );

    let parsedNum: number | null = null;

    if (useTpl && templateOptions?.templates) {
      callbacks.onStatus(`Matching ${baseRoi.label}...`, 'matching');
      parsedNum = await matchNumberWithTemplates(
        patch,
        templateOptions.templates,
        preDecodedTemplates,
      );
    }

    let parsedStr: string;
    if (parsedNum !== null && !Number.isNaN(parsedNum)) {
      parsedStr = String(parsedNum);
    } else {
      if (!numericParamsConfigured) {
        await worker.setParameters({
          tessedit_char_whitelist: '0123456789',
          tessedit_pageseg_mode: PSM.SINGLE_LINE,
        });
        numericParamsConfigured = true;
      }
      callbacks.onStatus(`Reading ${baseRoi.label}...`, 'working');
      const {
        data: { text },
      } = await worker.recognize(patch);
      const digits = text.replace(/\D/g, '');
      parsedStr = digits ? String(parseInt(digits, 10)) : '';
    }

    extracted[key] = parsedStr;
    callbacks.onField(key, parsedStr);
  }

  // 2. Scan Text Fields (Name & Class)
  await worker.setParameters({
    tessedit_char_whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz '-",
    tessedit_pageseg_mode: PSM.SINGLE_LINE,
  });

  // Name
  callbacks.onStatus('Reading Name...', 'working');
  const namePatch = buildPreprocessedPatch(
    sourceCanvas,
    getAdjustedRoi(BASE_ROIS.name, viewport, calibration),
    calibration.threshold,
  );
  const nameRes = await worker.recognize(namePatch);
  const cleanName = cleanAlphaText(nameRes.data.text);
  extracted.name = snapToDictionary(cleanName, KNOWN_CHARACTERS, 3);
  callbacks.onField('name', extracted.name);

  // Class (strip any 1-char stray artifact if flanking icon touches edge)
  callbacks.onStatus('Reading Class...', 'working');
  const classPatch = buildPreprocessedPatch(
    sourceCanvas,
    getAdjustedRoi(BASE_ROIS.class, viewport, calibration),
    calibration.threshold,
  );
  const classRes = await worker.recognize(classPatch);
  const cleanClass = cleanAlphaText(classRes.data.text)
    .replace(/^[A-Za-z]\s+/, '')
    .replace(/\s+[A-Za-z]$/, '');
  extracted.class = snapToDictionary(cleanClass, KNOWN_CLASSES, 4);
  callbacks.onField('class', extracted.class);

  return extracted;
}
