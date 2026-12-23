import { PSM } from 'tesseract.js';
import { STAT_KEYS } from '../data/rois';
import {
  UNIT_LIST_BASIC_COLS,
  UNIT_LIST_NAME_COL,
  UNIT_LIST_ROW_COUNT,
  UNIT_LIST_STATUS_COLS,
  type UnitListTab,
} from '../data/unitListLayout';
import type {
  BoostedStatMap,
  CalibrationSettings,
  DigitTemplateBank,
  StatKey,
  UnitStats,
  ViewportRect,
} from '../types/unit';
import {
  countLoadedTemplates,
  decodeTemplateVectors,
  matchNumberWithTemplates,
} from './digitTemplates';
import {
  resolveCharacterName,
  resolveClassName,
  type NameResolutionOptions,
} from './nameMatcher';
import { getOcrWorker } from './ocr';
import {
  buildAdaptiveCellPatch,
  getUnitListCellRect,
  isUnitListRowPopulated,
} from './unitListPrep';

export type EditableUnitStats = Record<StatKey, number | null>;

export interface ExtractedStatusRow {
  rowIndex: number;
  empty: boolean;
  skipped?: boolean;
  name: string;
  rawName: string;
  unitClass: string;
  lv: number | null;
  hp: number | null;
  valid: boolean;
  warnings: string[];
  selected: boolean;
}

export interface ExtractedBasicStatsRow {
  rowIndex: number;
  empty: boolean;
  skipped?: boolean;
  name: string;
  rawName: string;
  stats: EditableUnitStats;
  rating: number | null;
  statSum: number;
  ratingVerified: boolean;
  boostedStats: BoostedStatMap;
  valid: boolean;
  warnings: string[];
  selected: boolean;
}

export function revalidateStatusRow(row: ExtractedStatusRow): ExtractedStatusRow {
  if (row.empty) return { ...row, valid: false, warnings: [], selected: false };
  const warnings: string[] = [];
  if (!row.name.trim()) warnings.push('Missing name');
  if (!row.unitClass.trim()) warnings.push('Missing class');
  if (row.lv === null || row.lv < 1 || row.lv > 99) warnings.push('Check Lv');
  if (row.hp === null || row.hp < 1 || row.hp > 150) warnings.push('Check HP');
  const valid = warnings.length === 0;
  return {
    ...row,
    valid,
    warnings,
    selected: !row.valid && valid ? true : row.selected,
  };
}

export function revalidateBasicStatsRow(row: ExtractedBasicStatsRow): ExtractedBasicStatsRow {
  if (row.empty) return { ...row, valid: false, warnings: [], selected: false };
  const warnings: string[] = [];
  let statSum = 0;
  for (const k of STAT_KEYS) {
    const val = row.stats[k];
    if (val === null) {
      warnings.push(`Check ${k.toUpperCase()}`);
    } else {
      statSum += val;
    }
  }
  const ratingVerified = row.rating !== null && row.rating > 0 && statSum === row.rating;
  if (!row.name.trim()) warnings.push('Missing name');
  if (!ratingVerified) {
    warnings.push(
      row.rating === null ? 'Missing Rating' : `Sum ${statSum} ≠ Rating ${row.rating}`,
    );
  }
  const valid = Boolean(row.name.trim()) && ratingVerified && warnings.length === 0;
  return {
    ...row,
    statSum,
    ratingVerified,
    valid,
    warnings,
    selected: !row.valid && valid ? true : row.selected,
  };
}

export function editableStatsToUnitStats(stats: EditableUnitStats): UnitStats {
  return {
    str: stats.str ?? 0,
    mag: stats.mag ?? 0,
    spd: stats.spd ?? 0,
    dex: stats.dex ?? 0,
    def: stats.def ?? 0,
    res: stats.res ?? 0,
    lck: stats.lck ?? 0,
    cha: stats.cha ?? 0,
  };
}

export type UnitListExtractionResult =
  | {
      tab: 'status';
      elapsedMs: number;
      rows: ExtractedStatusRow[];
    }
  | {
      tab: 'basic';
      elapsedMs: number;
      rows: ExtractedBasicStatsRow[];
    };

export interface UnitListExtractOptions {
  viewport: ViewportRect;
  calibration: Pick<CalibrationSettings, 'offsetX' | 'offsetY'>;
  contrastDelta: number;
  useTemplates: boolean;
  templates: DigitTemplateBank;
  nameOptions?: NameResolutionOptions;
  skipRowIndices?: ReadonlySet<number>;
  onProgress?: (statusText: string) => void;
}

async function readNumericCell(
  patchCanvas: HTMLCanvasElement,
  useTemplates: boolean,
  templates: DigitTemplateBank,
  preDecodedTemplates: Record<string, Float32Array> | undefined,
  configureNumericWorker: () => Promise<void>,
): Promise<number | null> {
  if (useTemplates) {
    const matched = await matchNumberWithTemplates(patchCanvas, templates, preDecodedTemplates);
    if (matched !== null && !Number.isNaN(matched)) {
      return matched;
    }
  }

  // Fallback to Tesseract for any unrecognized digit
  await configureNumericWorker();
  const worker = await getOcrWorker();
  const {
    data: { text },
  } = await worker.recognize(patchCanvas);
  const digits = text.replace(/\D/g, '');
  return digits ? parseInt(digits, 10) : null;
}

export async function extractUnitListPage(
  sourceCanvas: HTMLCanvasElement,
  tab: UnitListTab,
  options: UnitListExtractOptions,
): Promise<UnitListExtractionResult> {
  const start = performance.now();
  const { viewport, calibration, contrastDelta, templates, nameOptions, skipRowIndices, onProgress } =
    options;

  onProgress?.('Loading OCR engine...');
  const worker = await getOcrWorker();

  const useTpl = options.useTemplates && countLoadedTemplates(templates) > 0;
  const preDecodedTemplates = useTpl ? await decodeTemplateVectors(templates) : undefined;

  let activeWhitelist: 'none' | 'num' | 'alpha' = 'none';
  const ensureAlphaWhitelist = async () => {
    if (activeWhitelist === 'alpha') return;
    await worker.setParameters({
      tessedit_char_whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz '-",
      tessedit_pageseg_mode: PSM.SINGLE_LINE,
    });
    activeWhitelist = 'alpha';
  };
  const ensureNumericWhitelist = async () => {
    if (activeWhitelist === 'num') return;
    await worker.setParameters({
      tessedit_char_whitelist: '0123456789',
      tessedit_pageseg_mode: PSM.SINGLE_LINE,
    });
    activeWhitelist = 'num';
  };

  if (tab === 'status') {
    const rows: ExtractedStatusRow[] = [];
    const classCol = UNIT_LIST_STATUS_COLS[1];
    const hpCol = UNIT_LIST_STATUS_COLS[2];
    const lvCol = UNIT_LIST_STATUS_COLS[3];

    for (let r = 0; r < UNIT_LIST_ROW_COUNT; r++) {
      if (skipRowIndices?.has(r)) {
        rows.push({
          rowIndex: r,
          empty: false,
          skipped: true,
          name: '',
          rawName: '',
          unitClass: '',
          lv: null,
          hp: null,
          valid: false,
          warnings: [],
          selected: false,
        });
        continue;
      }

      onProgress?.(`Scanning Status row ${r + 1} / ${UNIT_LIST_ROW_COUNT}...`);

      if (!isUnitListRowPopulated(sourceCanvas, r, viewport, calibration, contrastDelta)) {
        rows.push({
          rowIndex: r,
          empty: true,
          name: '',
          rawName: '',
          unitClass: '',
          lv: null,
          hp: null,
          valid: false,
          warnings: [],
          selected: false,
        });
        continue;
      }

      // Text fields (Name & Class)
      await ensureAlphaWhitelist();
      const namePatch = buildAdaptiveCellPatch(
        sourceCanvas,
        getUnitListCellRect(UNIT_LIST_NAME_COL, r, viewport, calibration),
        { contrastDelta },
      );
      const nameRes = await worker.recognize(namePatch.canvas);
      const rawName = nameRes.data.text.trim();
      const name = resolveCharacterName(rawName, nameOptions);

      const classPatch = buildAdaptiveCellPatch(
        sourceCanvas,
        getUnitListCellRect(classCol, r, viewport, calibration),
        { contrastDelta },
      );
      const classRes = await worker.recognize(classPatch.canvas);
      const unitClass = resolveClassName(classRes.data.text);

      // Numeric fields (Max HP & Lv)
      const hpPatch = buildAdaptiveCellPatch(
        sourceCanvas,
        getUnitListCellRect(hpCol, r, viewport, calibration),
        { contrastDelta, stripSuperscripts: true },
      );
      const hp = await readNumericCell(
        hpPatch.canvas,
        useTpl,
        templates,
        preDecodedTemplates,
        ensureNumericWhitelist,
      );

      const lvPatch = buildAdaptiveCellPatch(
        sourceCanvas,
        getUnitListCellRect(lvCol, r, viewport, calibration),
        { contrastDelta, stripSuperscripts: true },
      );
      const lv = await readNumericCell(
        lvPatch.canvas,
        useTpl,
        templates,
        preDecodedTemplates,
        ensureNumericWhitelist,
      );

      const warnings: string[] = [];
      if (!name) warnings.push('Missing name');
      if (!unitClass) warnings.push('Missing class');
      if (lv === null || lv < 1 || lv > 99) warnings.push('Check Lv');
      if (hp === null || hp < 1 || hp > 150) warnings.push('Check HP');

      const valid = warnings.length === 0;
      rows.push({
        rowIndex: r,
        empty: false,
        name,
        rawName,
        unitClass,
        lv,
        hp,
        valid,
        warnings,
        selected: valid,
      });
    }

    return {
      tab: 'status',
      elapsedMs: Math.round(performance.now() - start),
      rows,
    };
  }

  // Basic Stats tab (11 rows x 8 stats + Rating)
  const rows: ExtractedBasicStatsRow[] = [];
  const statCols = UNIT_LIST_BASIC_COLS.slice(1); // str..cha + rating

  for (let r = 0; r < UNIT_LIST_ROW_COUNT; r++) {
    if (skipRowIndices?.has(r)) {
      rows.push({
        rowIndex: r,
        empty: false,
        skipped: true,
        name: '',
        rawName: '',
        stats: {
          str: null,
          mag: null,
          spd: null,
          dex: null,
          def: null,
          res: null,
          lck: null,
          cha: null,
        },
        rating: null,
        statSum: 0,
        ratingVerified: false,
        boostedStats: {},
        valid: false,
        warnings: [],
        selected: false,
      });
      continue;
    }

    onProgress?.(`Scanning Basic Stats row ${r + 1} / ${UNIT_LIST_ROW_COUNT}...`);

    if (!isUnitListRowPopulated(sourceCanvas, r, viewport, calibration, contrastDelta)) {
      rows.push({
        rowIndex: r,
        empty: true,
        name: '',
        rawName: '',
        stats: {
          str: null,
          mag: null,
          spd: null,
          dex: null,
          def: null,
          res: null,
          lck: null,
          cha: null,
        },
        rating: null,
        statSum: 0,
        ratingVerified: false,
        boostedStats: {},
        valid: false,
        warnings: [],
        selected: false,
      });
      continue;
    }

    // 1. Read Name via Tesseract
    await ensureAlphaWhitelist();
    const namePatch = buildAdaptiveCellPatch(
      sourceCanvas,
      getUnitListCellRect(UNIT_LIST_NAME_COL, r, viewport, calibration),
      { contrastDelta },
    );
    const nameRes = await worker.recognize(namePatch.canvas);
    const rawName = nameRes.data.text.trim();
    const name = resolveCharacterName(rawName, nameOptions);

    // 2. Read 8 stats + Rating via Template Matching (with ▲ stripping & Tesseract fallback)
    const stats: EditableUnitStats = {
      str: null,
      mag: null,
      spd: null,
      dex: null,
      def: null,
      res: null,
      lck: null,
      cha: null,
    };
    const boostedStats: BoostedStatMap = {};
    let rating: number | null = null;
    const warnings: string[] = [];

    for (const col of statCols) {
      const patchRes = buildAdaptiveCellPatch(
        sourceCanvas,
        getUnitListCellRect(col, r, viewport, calibration),
        { contrastDelta, stripSuperscripts: true },
      );

      const val = await readNumericCell(
        patchRes.canvas,
        useTpl,
        templates,
        preDecodedTemplates,
        ensureNumericWhitelist,
      );

      const colKey = col.key as StatKey | 'rating';
      if (patchRes.isBoosted) {
        boostedStats[colKey] = true;
      }

      if (colKey === 'rating') {
        rating = val;
      } else {
        stats[colKey] = val;
        if (val === null) warnings.push(`Check ${col.label}`);
      }
    }

    const statSum = STAT_KEYS.reduce((acc, k) => acc + (stats[k] ?? 0), 0);
    const ratingVerified = rating !== null && rating > 0 && statSum === rating;

    if (!name) warnings.push('Missing name');
    if (!ratingVerified) {
      warnings.push(
        rating === null
          ? 'Missing Rating'
          : `Sum ${statSum} ≠ Rating ${rating}`,
      );
    }

    const valid = Boolean(name) && ratingVerified && warnings.length === 0;
    rows.push({
      rowIndex: r,
      empty: false,
      name,
      rawName,
      stats,
      rating,
      statSum,
      ratingVerified,
      boostedStats,
      valid,
      warnings,
      selected: valid,
    });
  }

  return {
    tab: 'basic',
    elapsedMs: Math.round(performance.now() - start),
    rows,
  };
}
