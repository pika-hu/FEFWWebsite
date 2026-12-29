import { createScheduler, createWorker, PSM, type Scheduler, type Worker } from 'tesseract.js';
import { getSingleUnitRois } from '../data/rois';
import type {
  BoostedStatMap,
  CalibrationSettings,
  DigitTemplateBank,
  RoiDef,
  RoiKey,
  SingleUnitLayout,
  StatKey,
  UnitFormState,
  ViewportRect,
} from '../types/unit';
import {
  countLoadedTemplates,
  decodeTemplateVectors,
  matchNumberWithDetails,
  type FieldOcrMeta,
} from './digitTemplates';
import { buildSingleUnitPatch, getAdjustedRoi } from './imagePrep';
import {
  cleanAlphaText,
  resolveCharacterNameDetailed,
  resolveClassNameDetailed,
  type NameResolutionOptions,
} from './nameMatcher';
import { normalizeBoostedStats } from './rosterStore';

let persistentWorker: Worker | null = null;
let alphaSchedulerPromise: Promise<Scheduler> | null = null;

export async function getOcrWorker(): Promise<Worker> {
  if (!persistentWorker) {
    persistentWorker = await createWorker('eng');
  }
  return persistentWorker;
}

/**
 * Parallel 2-worker Tesseract scheduler pre-configured for alpha text (Names & Classes).
 * Warmed up in parallel with getDisplayMedia() so first-page scans have zero startup stall.
 */
export function getAlphaOcrScheduler(poolSize = 2): Promise<Scheduler> {
  if (!alphaSchedulerPromise) {
    alphaSchedulerPromise = (async () => {
      const scheduler = createScheduler();
      const workers = await Promise.all(
        Array.from({ length: poolSize }, async () => {
          const w = await createWorker('eng');
          await w.setParameters({
            tessedit_char_whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz '-",
            tessedit_pageseg_mode: PSM.SINGLE_LINE,
          });
          return w;
        }),
      );
      for (const w of workers) {
        scheduler.addWorker(w);
      }
      return scheduler;
    })();
  }
  return alphaSchedulerPromise;
}

export async function warmupAlphaOcrScheduler(): Promise<void> {
  await getAlphaOcrScheduler(2);
}

export interface AlphaOcrResult {
  text: string;
  confidence: number;
}

export async function recognizeAlphaBatch(
  images: readonly (Blob | HTMLCanvasElement)[],
): Promise<AlphaOcrResult[]> {
  if (images.length === 0) return [];
  const scheduler = await getAlphaOcrScheduler(2);
  const results = await Promise.all(
    images.map((img) => scheduler.addJob('recognize', img)),
  );
  return results.map((res) => ({
    text: res.data.text.trim(),
    confidence: res.data.confidence,
  }));
}

export async function recognizeNumericFallback(
  image: Blob | HTMLCanvasElement,
): Promise<number | null> {
  const worker = await getOcrWorker();
  await worker.setParameters({
    tessedit_char_whitelist: '0123456789',
    tessedit_pageseg_mode: PSM.SINGLE_LINE,
  });
  const {
    data: { text },
  } = await worker.recognize(image);
  const digits = text.replace(/\D/g, '');
  return digits ? parseInt(digits, 10) : null;
}

export interface ExtractionCallbacks {
  onStatus: (label: string, tone?: 'working' | 'matching') => void;
  onField: (key: RoiKey, value: string) => void;
}

export interface TemplateMatchOptions {
  enabled: boolean;
  templates: DigitTemplateBank;
}

export interface SingleUnitExtractionResult {
  form: UnitFormState;
  boostedStats: BoostedStatMap;
  fieldMeta: Partial<Record<StatKey | 'rating', FieldOcrMeta>>;
  nameMatchedKnown: boolean;
  classMatchedKnown: boolean;
}

export async function extractUnitStats(
  sourceCanvas: HTMLCanvasElement,
  viewport: ViewportRect,
  calibration: CalibrationSettings,
  callbacks: ExtractionCallbacks,
  templateOptions?: TemplateMatchOptions,
  nameOptions?: NameResolutionOptions,
  layout: SingleUnitLayout = 'view-status',
): Promise<SingleUnitExtractionResult> {
  callbacks.onStatus('Loading OCR...', 'working');
  const worker = await getOcrWorker();
  const rois = getSingleUnitRois(layout);

  const extracted: UnitFormState = {
    name: '',
    class: '',
    lv: '',
    hp: '',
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

  const rawBoosted: BoostedStatMap = {};
  const fieldMeta: Partial<Record<StatKey | 'rating', FieldOcrMeta>> = {};

  // 1. Scan Numeric Fields First (Template Matching if enabled, with Tesseract fallback)
  const useTpl =
    Boolean(templateOptions?.enabled) &&
    Boolean(templateOptions?.templates) &&
    countLoadedTemplates(templateOptions!.templates) > 0;

  const preDecodedTemplates = useTpl
    ? await decodeTemplateVectors(templateOptions!.templates)
    : undefined;

  let numericParamsConfigured = false;

  for (const [key, baseRoi] of Object.entries(rois) as [RoiKey, RoiDef][]) {
    if (baseRoi.kind !== 'num') continue;
    const { canvas: patch, isBoosted } = buildSingleUnitPatch(
      sourceCanvas,
      getAdjustedRoi(baseRoi, viewport, calibration),
      key,
      layout,
      calibration.threshold,
    );

    const isChecksumField = key !== 'lv' && key !== 'hp';
    if (isBoosted && isChecksumField) {
      rawBoosted[key as StatKey | 'rating'] = true;
    }

    let parsedNum: number | null = null;
    let matchMeta: FieldOcrMeta = {
      usedFallback: false,
      minScore: 1,
      minMargin: 1,
      alternatives: [],
    };

    if (useTpl && templateOptions?.templates) {
      callbacks.onStatus(`Matching ${baseRoi.label}...`, 'matching');
      const detailed = await matchNumberWithDetails(
        patch,
        templateOptions.templates,
        preDecodedTemplates,
      );
      parsedNum = detailed.value;
      if (parsedNum !== null && !Number.isNaN(parsedNum)) {
        matchMeta = {
          usedFallback: false,
          minScore: detailed.minScore,
          minMargin: detailed.minMargin,
          alternatives: detailed.alternatives,
        };
      }
    }

    let parsedStr: string;
    if (parsedNum !== null && !Number.isNaN(parsedNum)) {
      parsedStr = String(parsedNum);
    } else {
      matchMeta = {
        usedFallback: true,
        minScore: 0,
        minMargin: 0,
        alternatives: [],
      };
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

    if (isChecksumField) {
      fieldMeta[key as StatKey | 'rating'] = matchMeta;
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
  const { canvas: namePatch } = buildSingleUnitPatch(
    sourceCanvas,
    getAdjustedRoi(rois.name, viewport, calibration),
    'name',
    layout,
    calibration.threshold,
  );
  const nameRes = await worker.recognize(namePatch);
  let resolvedName = resolveCharacterNameDetailed(nameRes.data.text, nameOptions);

  // Belt-and-suspenders guard on Stats screen: if faint epithet leaked through on a dim capture,
  // check the leftmost 1-2 tokens against the known/protagonist/cached name list.
  if (layout === 'stats' && !resolvedName.matchedKnown) {
    const tokens = cleanAlphaText(nameRes.data.text).split(' ').filter(Boolean);
    if (tokens.length >= 2) {
      const firstOne = resolveCharacterNameDetailed(tokens[0], nameOptions);
      if (firstOne.matchedKnown) {
        resolvedName = firstOne;
      } else if (tokens.length >= 3) {
        const firstTwo = resolveCharacterNameDetailed(tokens.slice(0, 2).join(' '), nameOptions);
        if (firstTwo.matchedKnown) {
          resolvedName = firstTwo;
        }
      }
    }
  }

  extracted.name = resolvedName.name;
  callbacks.onField('name', extracted.name);

  // Class (strip any 1-char stray artifact if flanking icon touches edge)
  callbacks.onStatus('Reading Class...', 'working');
  const { canvas: classPatch } = buildSingleUnitPatch(
    sourceCanvas,
    getAdjustedRoi(rois.class, viewport, calibration),
    'class',
    layout,
    calibration.threshold,
  );
  const classRes = await worker.recognize(classPatch);
  const resolvedClass = resolveClassNameDetailed(classRes.data.text);
  extracted.class = resolvedClass.name;
  callbacks.onField('class', extracted.class);

  return {
    form: extracted,
    boostedStats: normalizeBoostedStats(rawBoosted) ?? {},
    fieldMeta,
    nameMatchedKnown: resolvedName.matchedKnown,
    classMatchedKnown: resolvedClass.matchedKnown,
  };
}
