import { STAT_KEYS } from '../data/rois';
import type { DetectedUnitListTab, UnitListTab } from '../data/unitListLayout';
import type { DigitTemplateBank, ViewportRect } from '../types/unit';
import type {
  WorkerBasicRowPayload,
  WorkerInboundMessage,
  WorkerOutboundMessage,
  WorkerStatusRowPayload,
  WorkerTabSelectionMode,
} from '../workers/unitListVision.worker';
import {
  resolveCharacterNameDetailed,
  resolveClassNameDetailed,
  type NameResolutionOptions,
} from './nameMatcher';
import { recognizeAlphaBatch, recognizeNumericFallback } from './ocr';
import type {
  EditableUnitStats,
  ExtractedBasicStatsRow,
  ExtractedStatusRow,
  UnitListExtractionResult,
} from './unitListOcr';

// Chromium WebCodecs MediaStreamTrackProcessor type shim (progressive enhancement)
type CloseableFrame = VideoFrame | ImageBitmap;

interface MediaStreamTrackProcessorCtor {
  new (init: { track: MediaStreamTrack }): {
    readable: ReadableStream<VideoFrame>;
  };
}

/**
 * Grabs zero-copy VideoFrames via MediaStreamTrackProcessor on Chrome/Edge (keeping only
 * the freshest frame and immediately closing dropped intermediate frames), with an automatic
 * createImageBitmap(video) fallback on Firefox/Safari.
 */
export class LiveFrameGrabber {
  private latestFrame: CloseableFrame | null = null;
  private reader: ReadableStreamDefaultReader<VideoFrame> | null = null;
  private running = false;
  private usesTrackProcessor = false;

  start(track: MediaStreamTrack): void {
    this.stop();
    const Processor = (
      globalThis as unknown as { MediaStreamTrackProcessor?: MediaStreamTrackProcessorCtor }
    ).MediaStreamTrackProcessor;

    if (!Processor) {
      this.usesTrackProcessor = false;
      return;
    }

    this.usesTrackProcessor = true;
    this.running = true;
    const processor = new Processor({ track });
    const reader = processor.readable.getReader();
    this.reader = reader;

    void (async () => {
      try {
        while (this.running) {
          const { done, value } = await reader.read();
          if (done || !value) break;
          if (!this.running) {
            value.close();
            break;
          }
          // Replace previous unconsumed frame immediately so GPU memory never accumulates
          if (this.latestFrame) {
            this.latestFrame.close();
          }
          this.latestFrame = value;
        }
      } catch {
        // Stream ended or cancelled
      }
    })();
  }

  async takeFrame(video: HTMLVideoElement): Promise<CloseableFrame | null> {
    if (this.usesTrackProcessor) {
      const f = this.latestFrame;
      this.latestFrame = null;
      return f;
    }
    if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
      return null;
    }
    return createImageBitmap(video);
  }

  stop(): void {
    this.running = false;
    if (this.latestFrame) {
      this.latestFrame.close();
      this.latestFrame = null;
    }
    if (this.reader) {
      void this.reader.cancel().catch(() => undefined);
      this.reader = null;
    }
    this.usesTrackProcessor = false;
  }
}

export type WorkerProcessOutcome =
  | {
      kind: 'status';
      detectedTab: DetectedUnitListTab;
      status: 'scrolling' | 'waiting-settle' | 'settled' | 'all-recorded' | 'ignored-tab';
    }
  | {
      kind: 'extracted';
      detectedTab: DetectedUnitListTab;
      result: UnitListExtractionResult;
      portraitHits: number;
      ocrJobsCount: number;
      verifiedPortraitBindings: { sig: Uint8Array; name: string; tab: UnitListTab }[];
    };

export interface ProcessFrameParams {
  frame: ImageBitmap | CloseableFrame;
  tabMode: WorkerTabSelectionMode;
  viewport: ViewportRect;
  offsetX: number;
  offsetY: number;
  contrastDelta: number;
  forceCapture: boolean;
  skipSettleCheck?: boolean;
  useTemplates: boolean;
  strictRosterGuard: boolean;
  nameOptions: NameResolutionOptions;
  onProgress?: (label: string) => void;
}

export class UnitListVisionClient {
  private worker: Worker | null = null;
  private readyPromise: Promise<void> | null = null;
  private nextReqId = 1;
  private pending = new Map<
    number,
    { resolve: (msg: WorkerOutboundMessage) => void; reject: (err: Error) => void }
  >();

  init(templates: DigitTemplateBank): Promise<void> {
    if (this.readyPromise) return this.readyPromise;

    this.worker = new Worker(new URL('../workers/unitListVision.worker.ts', import.meta.url), {
      type: 'module',
    });

    this.readyPromise = new Promise<void>((resolve, reject) => {
      const worker = this.worker!;
      worker.onmessage = (event: MessageEvent<WorkerOutboundMessage>) => {
        const msg = event.data;
        if (msg.type === 'ready') {
          resolve();
          return;
        }
        if (msg.type === 'error' && msg.requestId === undefined) {
          reject(new Error(msg.message));
          return;
        }
        if ('requestId' in msg && msg.requestId !== undefined) {
          const entry = this.pending.get(msg.requestId);
          if (entry) {
            this.pending.delete(msg.requestId);
            if (msg.type === 'error') {
              entry.reject(new Error(msg.message));
            } else {
              entry.resolve(msg);
            }
          }
        }
      };

      worker.onerror = (err) => {
        reject(new Error(err.message || 'Vision worker failed to initialize'));
      };

      const initMsg: WorkerInboundMessage = { type: 'init', templates };
      worker.postMessage(initMsg);
    });

    return this.readyPromise;
  }

  resetSession(): void {
    if (!this.worker) return;
    const msg: WorkerInboundMessage = { type: 'reset-session' };
    this.worker.postMessage(msg);
  }

  updateTemplates(templates: DigitTemplateBank): void {
    if (!this.worker) return;
    const msg: WorkerInboundMessage = { type: 'init', templates };
    this.worker.postMessage(msg);
  }

  bindPortraits(bindings: { sig: Uint8Array; name: string; tab: UnitListTab }[]): void {
    if (!this.worker || bindings.length === 0) return;
    const msg: WorkerInboundMessage = { type: 'bind-portraits', bindings };
    this.worker.postMessage(msg);
  }

  dispose(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.readyPromise = null;
    for (const entry of this.pending.values()) {
      entry.reject(new Error('Vision worker terminated'));
    }
    this.pending.clear();
  }

  private sendFrameToWorker(
    params: ProcessFrameParams,
  ): Promise<WorkerOutboundMessage> {
    return new Promise((resolve, reject) => {
      if (!this.worker) {
        if ('close' in params.frame && typeof params.frame.close === 'function') {
          params.frame.close();
        }
        reject(new Error('Vision worker not initialized'));
        return;
      }

      const requestId = this.nextReqId++;
      this.pending.set(requestId, { resolve, reject });

      const msg: WorkerInboundMessage = {
        type: 'process-frame',
        requestId,
        frame: params.frame,
        tabMode: params.tabMode,
        viewport: params.viewport,
        offsetX: params.offsetX,
        offsetY: params.offsetY,
        contrastDelta: params.contrastDelta,
        forceCapture: params.forceCapture,
        skipSettleCheck: params.skipSettleCheck,
        useTemplates: params.useTemplates,
      };

      // Zero-copy ownership transfer of VideoFrame / ImageBitmap
      this.worker.postMessage(msg, [params.frame as unknown as Transferable]);
    });
  }

  async processFrame(params: ProcessFrameParams): Promise<WorkerProcessOutcome> {
    const startTotal = performance.now();
    const reply = await this.sendFrameToWorker(params);

    if (reply.type === 'frame-status') {
      return {
        kind: 'status',
        detectedTab: reply.detectedTab,
        status: reply.status,
      };
    }

    if (reply.type !== 'extracted') {
      throw new Error('Unexpected worker response');
    }

    if (reply.tab === 'status') {
      return this.finalizeStatusExtraction(
        reply.rows,
        reply.detectedTab,
        startTotal,
        params,
      );
    }

    return this.finalizeBasicStatsExtraction(
      reply.rows,
      reply.detectedTab,
      startTotal,
      params,
    );
  }

  private async finalizeStatusExtraction(
    workerRows: WorkerStatusRowPayload[],
    detectedTab: DetectedUnitListTab,
    startTotal: number,
    params: ProcessFrameParams,
  ): Promise<WorkerProcessOutcome> {
    // Collect all alpha OCR blobs (Names + Classes) and run them in parallel via the 2-worker scheduler
    const alphaBlobs: Blob[] = [];
    const nameJobIndex = new Map<number, number>();
    const classJobIndex = new Map<number, number>();
    let portraitHits = 0;

    for (const r of workerRows) {
      if (r.empty || r.skipped) continue;
      if (r.portraitMatchedName) {
        portraitHits++;
      } else if (r.nameBlob) {
        nameJobIndex.set(r.rowIndex, alphaBlobs.length);
        alphaBlobs.push(r.nameBlob);
      }
      if (r.classBlob) {
        classJobIndex.set(r.rowIndex, alphaBlobs.length);
        alphaBlobs.push(r.classBlob);
      }
    }

    if (alphaBlobs.length > 0) {
      params.onProgress?.(`OCR on ${alphaBlobs.length} Status text cells (parallel)...`);
    }
    const alphaResults = await recognizeAlphaBatch(alphaBlobs);

    const rows: ExtractedStatusRow[] = [];
    const verifiedPortraitBindings: { sig: Uint8Array; name: string; tab: UnitListTab }[] = [];

    for (const wr of workerRows) {
      if (wr.empty || wr.skipped) {
        rows.push({
          rowIndex: wr.rowIndex,
          empty: wr.empty,
          skipped: wr.skipped,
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

      let name = '';
      let rawName = '';
      let matchedKnown = false;

      if (wr.portraitMatchedName) {
        name = wr.portraitMatchedName;
        rawName = wr.portraitMatchedName;
        matchedKnown = true;
      } else {
        const idx = nameJobIndex.get(wr.rowIndex);
        if (idx !== undefined) {
          rawName = alphaResults[idx]?.text || '';
          const resolved = resolveCharacterNameDetailed(rawName, params.nameOptions);
          name = resolved.name;
          matchedKnown = resolved.matchedKnown;
        }
      }

      const classIdx = classJobIndex.get(wr.rowIndex);
      const classResolved =
        classIdx !== undefined
          ? resolveClassNameDetailed(alphaResults[classIdx]?.text || '')
          : { name: '', matchedKnown: false, distance: Infinity };
      const unitClass = classResolved.name;

      const hp =
        wr.hp.value !== null
          ? wr.hp.value
          : wr.hp.fallbackBlob
            ? await recognizeNumericFallback(wr.hp.fallbackBlob)
            : null;
      const lv =
        wr.lv.value !== null
          ? wr.lv.value
          : wr.lv.fallbackBlob
            ? await recognizeNumericFallback(wr.lv.fallbackBlob)
            : null;

      const warnings: string[] = [];
      if (!name) warnings.push('Missing name');
      else if (params.strictRosterGuard && !matchedKnown) warnings.push('Unknown name');
      if (!unitClass) warnings.push('Missing class');
      else if (params.strictRosterGuard && !classResolved.matchedKnown) {
        warnings.push('Unknown class');
      }
      if (lv === null || lv < 1 || lv > 99) warnings.push('Check Lv');
      if (hp === null || hp < 1 || hp > 150) warnings.push('Check HP');

      const valid = warnings.length === 0;
      if (valid && wr.portraitSig && matchedKnown) {
        verifiedPortraitBindings.push({ sig: wr.portraitSig, name, tab: 'status' });
      }

      rows.push({
        rowIndex: wr.rowIndex,
        empty: false,
        skipped: false,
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
      kind: 'extracted',
      detectedTab,
      result: {
        tab: 'status',
        elapsedMs: Math.round(performance.now() - startTotal),
        rows,
      },
      portraitHits,
      ocrJobsCount: alphaBlobs.length,
      verifiedPortraitBindings,
    };
  }

  private async finalizeBasicStatsExtraction(
    workerRows: WorkerBasicRowPayload[],
    detectedTab: DetectedUnitListTab,
    startTotal: number,
    params: ProcessFrameParams,
  ): Promise<WorkerProcessOutcome> {
    // Only rows whose portrait wasn't already bound from Status need Name OCR!
    const alphaBlobs: Blob[] = [];
    const nameJobIndex = new Map<number, number>();
    let portraitHits = 0;

    for (const r of workerRows) {
      if (r.empty || r.skipped) continue;
      if (r.portraitMatchedName) {
        portraitHits++;
      } else if (r.nameBlob) {
        nameJobIndex.set(r.rowIndex, alphaBlobs.length);
        alphaBlobs.push(r.nameBlob);
      }
    }

    if (alphaBlobs.length > 0) {
      params.onProgress?.(`OCR on ${alphaBlobs.length} Name cell(s) (parallel)...`);
    } else {
      params.onProgress?.('Matched all names & stats via templates!');
    }

    const alphaResults = await recognizeAlphaBatch(alphaBlobs);

    const rows: ExtractedBasicStatsRow[] = [];
    const verifiedPortraitBindings: { sig: Uint8Array; name: string; tab: UnitListTab }[] = [];

    for (const wr of workerRows) {
      if (wr.empty || wr.skipped) {
        rows.push({
          rowIndex: wr.rowIndex,
          empty: wr.empty,
          skipped: wr.skipped,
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

      let name = '';
      let rawName = '';
      let matchedKnown = false;

      if (wr.portraitMatchedName) {
        name = wr.portraitMatchedName;
        rawName = wr.portraitMatchedName;
        matchedKnown = true;
      } else {
        const idx = nameJobIndex.get(wr.rowIndex);
        if (idx !== undefined) {
          rawName = alphaResults[idx]?.text || '';
          const resolved = resolveCharacterNameDetailed(rawName, params.nameOptions);
          name = resolved.name;
          matchedKnown = resolved.matchedKnown;
        }
      }

      const stats = {} as EditableUnitStats;
      const warnings: string[] = [];

      for (const k of STAT_KEYS) {
        const cell = wr.stats[k];
        const val =
          cell.value !== null
            ? cell.value
            : cell.fallbackBlob
              ? await recognizeNumericFallback(cell.fallbackBlob)
              : null;
        stats[k] = val;
        if (val === null) warnings.push(`Check ${k.toUpperCase()}`);
      }

      const rating =
        wr.rating.value !== null
          ? wr.rating.value
          : wr.rating.fallbackBlob
            ? await recognizeNumericFallback(wr.rating.fallbackBlob)
            : null;

      const statSum = STAT_KEYS.reduce((acc, k) => acc + (stats[k] ?? 0), 0);
      const ratingVerified = rating !== null && rating > 0 && statSum === rating;

      if (!name) warnings.push('Missing name');
      else if (params.strictRosterGuard && !matchedKnown) warnings.push('Unknown name');
      if (!ratingVerified) {
        warnings.push(
          rating === null ? 'Missing Rating' : `Sum ${statSum} ≠ Rating ${rating}`,
        );
      }

      const valid = Boolean(name) && ratingVerified && warnings.length === 0;
      if (valid && wr.portraitSig && matchedKnown) {
        verifiedPortraitBindings.push({ sig: wr.portraitSig, name, tab: 'basic' });
      }

      rows.push({
        rowIndex: wr.rowIndex,
        empty: false,
        skipped: false,
        name,
        rawName,
        stats,
        rating,
        statSum,
        ratingVerified,
        boostedStats: wr.boostedStats,
        valid,
        warnings,
        selected: valid,
      });
    }

    return {
      kind: 'extracted',
      detectedTab,
      result: {
        tab: 'basic',
        elapsedMs: Math.round(performance.now() - startTotal),
        rows,
      },
      portraitHits,
      ocrJobsCount: alphaBlobs.length,
      verifiedPortraitBindings,
    };
  }
}
