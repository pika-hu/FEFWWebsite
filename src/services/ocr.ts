import { createScheduler, createWorker, PSM, type Scheduler, type Worker } from 'tesseract.js';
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
import {
  resolveCharacterName,
  resolveClassName,
  type NameResolutionOptions,
} from './nameMatcher';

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

export async function extractUnitStats(
  sourceCanvas: HTMLCanvasElement,
  viewport: ViewportRect,
  calibration: CalibrationSettings,
  callbacks: ExtractionCallbacks,
  templateOptions?: TemplateMatchOptions,
  nameOptions?: NameResolutionOptions,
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
  extracted.name = resolveCharacterName(nameRes.data.text, nameOptions);
  callbacks.onField('name', extracted.name);

  // Class (strip any 1-char stray artifact if flanking icon touches edge)
  callbacks.onStatus('Reading Class...', 'working');
  const classPatch = buildPreprocessedPatch(
    sourceCanvas,
    getAdjustedRoi(BASE_ROIS.class, viewport, calibration),
    calibration.threshold,
  );
  const classRes = await worker.recognize(classPatch);
  extracted.class = resolveClassName(classRes.data.text);
  callbacks.onField('class', extracted.class);

  return extracted;
}
