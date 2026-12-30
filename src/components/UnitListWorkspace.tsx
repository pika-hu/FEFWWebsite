import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { FULL_VIEWPORT } from '../data/rois';
import {
  UNIT_LIST_ROW_COUNT,
  UNIT_LIST_ROW_HEIGHT,
  UNIT_LIST_ROW_PITCH_Y,
  UNIT_LIST_ROW_START_Y,
  type DetectedUnitListTab,
  type UnitListTab,
} from '../data/unitListLayout';
import {
  copyTemplatesJson,
  downloadTemplatesJson,
  getEffectiveDigitTemplates,
  loadCustomDigitOverrides,
  saveCustomDigitOverrides,
} from '../services/digitTemplates';
import { drawNormalizedSource, loadFileToNormalizedCanvas } from '../services/imagePrep';
import { warmupAlphaOcrScheduler } from '../services/ocr';
import {
  getUniqueCachedNames,
  mergeUnitBasicStats,
  mergeUnitStatus,
} from '../services/rosterStore';
import {
  editableStatsToUnitStats,
  revalidateBasicStatsRow,
  revalidateStatusRow,
  type ExtractedBasicStatsRow,
  type ExtractedStatusRow,
  type UnitListExtractionResult,
} from '../services/unitListOcr';
import {
  autoExtractTemplatesFromUnitList,
  buildUnitListRowDebugCrops,
  renderUnitListOverlay,
  type RowOverlayStatus,
  type UnitListDebugCropItem,
} from '../services/unitListPrep';
import {
  LiveFrameGrabber,
  UnitListVisionClient,
  type WorkerProcessOutcome,
} from '../services/unitListWorkerClient';
import {
  detectActiveViewport,
  loadSavedViewport,
  persistViewport,
} from '../services/viewport';
import { createBatchQueue, type BatchQueueItem } from '../types/batch';
import type {
  DigitTemplateBank,
  ImportMode,
  RosterCache,
  SavedUnit,
  StatKey,
  ToastTone,
  ViewportRect,
} from '../types/unit';
import { BatchQueuePanel } from './BatchQueuePanel';
import { DigitTemplateBankCard } from './DigitTemplateBankCard';
import { Dropzone } from './Dropzone';
import { GeneralSettingsCard } from './GeneralSettingsCard';
import { RosterPanel } from './RosterPanel';
import { UnitListBatchReviewCard } from './UnitListBatchReviewCard';
import {
  UnitListLiveCapturePanel,
  type LiveScrollSessionStats,
} from './UnitListLiveCapturePanel';
import {
  UnitListPreviewCard,
  type TabSelectionMode,
  type UnitListCalibration,
} from './UnitListPreviewCard';
import { UnitListRowCropStrip } from './UnitListRowCropStrip';

interface UnitListWorkspaceProps {
  isActive: boolean;
  importMode: ImportMode;
  roster: RosterCache;
  protagonistName: string;
  autoSaveVerified: boolean;
  strictRosterGuard: boolean;
  allowDuplicates: boolean;
  onChangeImportMode: (mode: ImportMode) => void;
  onChangeProtagonistName: (name: string) => void;
  onToggleAutoSaveVerified: (checked: boolean) => void;
  onToggleStrictRosterGuard: (checked: boolean) => void;
  onToggleAllowDuplicates: (checked: boolean) => void;
  onUpdateRoster: (next: RosterCache) => void;
  onEditUnitInSingleView: (unit: SavedUnit, entryKey: string) => void;
  onRemoveUnit: (entryKey: string) => void;
  onOpenSaveModal: () => void;
  onOpenLoadModal: () => void;
  onCopyJson: () => void;
  onExportJson: () => void;
  onExportCsv: () => void;
  onClearCache: () => void;
  showToast: (message: string, tone?: ToastTone) => void;
}

const DEFAULT_UL_CALIB: UnitListCalibration = { offsetX: 0, offsetY: 0, contrastDelta: 75 };
const EMPTY_SESSION_STATS: LiveScrollSessionStats = {
  statusCaptured: 0,
  basicCaptured: 0,
  overlapsSkipped: 0,
  portraitHits: 0,
};
const LIVE_PREVIEW_INTERVAL_MS = 66; // ~15 fps smooth preview without GPU buffer churn

export function UnitListWorkspace({
  isActive,
  importMode,
  roster,
  protagonistName,
  autoSaveVerified,
  strictRosterGuard,
  allowDuplicates,
  onChangeImportMode,
  onChangeProtagonistName,
  onToggleAutoSaveVerified,
  onToggleStrictRosterGuard,
  onToggleAllowDuplicates,
  onUpdateRoster,
  onEditUnitInSingleView,
  onRemoveUnit,
  onOpenSaveModal,
  onOpenLoadModal,
  onCopyJson,
  onExportJson,
  onExportCsv,
  onClearCache,
  showToast,
}: UnitListWorkspaceProps) {
  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;

  // Shared viewport & digit templates (reuses the built-in 0-9 bank + optional local overrides)
  const [viewport, setViewport] = useState<ViewportRect>(() => loadSavedViewport());
  const [customDigitOverrides, setCustomDigitOverrides] = useState<DigitTemplateBank>(() =>
    loadCustomDigitOverrides(),
  );
  const digitTemplates = useMemo(
    () => getEffectiveDigitTemplates(customDigitOverrides),
    [customDigitOverrides],
  );
  const [useTemplateMatch, setUseTemplateMatch] = useState(true);

  // Unit List UI & calibration state
  const [tabMode, setTabMode] = useState<TabSelectionMode>('auto');
  const [detectedTab, setDetectedTab] = useState<DetectedUnitListTab>('unknown');
  const [activeTab, setActiveTab] = useState<UnitListTab>('basic');
  const [showBoxes, setShowBoxes] = useState(true);
  const [autoScan, setAutoScan] = useState(true);
  const [autoScrollRecord, setAutoScrollRecord] = useState(false);
  const [selectedRow, setSelectedRow] = useState(0);
  const [calib, setCalib] = useState<UnitListCalibration>(DEFAULT_UL_CALIB);

  // 2-click viewport calibration state
  const [vpClickStep, setVpClickStep] = useState<0 | 1 | 2>(0);
  const [vpFirstPoint, setVpFirstPoint] = useState<{ x: number; y: number } | null>(null);

  // Image, Live Capture & extraction state
  const [hasImage, setHasImage] = useState(false);
  const [resolutionText, setResolutionText] = useState('No image');
  const [isLive, setIsLive] = useState(false);
  const [liveStatusLabel, setLiveStatusLabel] = useState('Disconnected');
  const [sessionStats, setSessionStats] = useState<LiveScrollSessionStats>(EMPTY_SESSION_STATS);
  const [isScanning, setIsScanning] = useState(false);
  const [scanStatusText, setScanStatusText] = useState('Ready');
  const [debugCrops, setDebugCrops] = useState<UnitListDebugCropItem[]>([]);
  const [extraction, setExtraction] = useState<UnitListExtractionResult | null>(null);

  // Multi-image batch queue state
  const [batchQueue, setBatchQueue] = useState<BatchQueueItem<UnitListExtractionResult>[]>([]);
  const [activeBatchIdx, setActiveBatchIdx] = useState(0);
  const [isBatchRunning, setIsBatchRunning] = useState(false);
  const batchQueueRef = useRef(batchQueue);
  const activeBatchIdxRef = useRef(activeBatchIdx);
  const cancelBatchRef = useRef(false);
  batchQueueRef.current = batchQueue;
  activeBatchIdxRef.current = activeBatchIdx;

  // DOM, canvas & worker refs
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const visionClientRef = useRef<UnitListVisionClient | null>(null);
  const frameGrabberRef = useRef<LiveFrameGrabber>(new LiveFrameGrabber());

  // Live stream refs
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const liveRafRef = useRef<number | null>(null);
  const watchIntervalRef = useRef<number | null>(null);
  const lastPreviewDrawRef = useRef(0);

  // Latest-state refs for async/interval/RAF loops
  const hasImageRef = useRef(false);
  const isScanningRef = useRef(false);
  const viewportRef = useRef(viewport);
  const calibRef = useRef(calib);
  const activeTabRef = useRef(activeTab);
  const tabModeRef = useRef(tabMode);
  const showBoxesRef = useRef(showBoxes);
  const autoScanRef = useRef(autoScan);
  const autoScrollRecordRef = useRef(autoScrollRecord);
  const autoMergeRef = useRef(autoSaveVerified);
  const strictRosterGuardRef = useRef(strictRosterGuard);
  const allowDuplicatesRef = useRef(allowDuplicates);
  const selectedRowRef = useRef(selectedRow);
  const vpFirstPointRef = useRef(vpFirstPoint);
  const rosterRef = useRef(roster);
  const protagonistNameRef = useRef(protagonistName);
  const digitTemplatesRef = useRef(digitTemplates);
  const customDigitOverridesRef = useRef(customDigitOverrides);
  const useTemplateMatchRef = useRef(useTemplateMatch);

  viewportRef.current = viewport;
  calibRef.current = calib;
  activeTabRef.current = activeTab;
  tabModeRef.current = tabMode;
  showBoxesRef.current = showBoxes;
  autoScanRef.current = autoScan;
  autoScrollRecordRef.current = autoScrollRecord;
  autoMergeRef.current = autoSaveVerified;
  strictRosterGuardRef.current = strictRosterGuard;
  allowDuplicatesRef.current = allowDuplicates;
  selectedRowRef.current = selectedRow;
  vpFirstPointRef.current = vpFirstPoint;
  rosterRef.current = roster;
  protagonistNameRef.current = protagonistName;
  digitTemplatesRef.current = digitTemplates;
  customDigitOverridesRef.current = customDigitOverrides;
  useTemplateMatchRef.current = useTemplateMatch;

  const getSourceCanvas = useCallback(() => {
    if (!sourceCanvasRef.current) {
      sourceCanvasRef.current = document.createElement('canvas');
    }
    return sourceCanvasRef.current;
  }, []);

  const getVisionClient = useCallback(() => {
    if (!visionClientRef.current) {
      visionClientRef.current = new UnitListVisionClient();
    }
    return visionClientRef.current;
  }, []);

  const rowStatuses: RowOverlayStatus[] = useMemo(() => {
    if (!extraction) return Array.from({ length: UNIT_LIST_ROW_COUNT }, () => 'idle');
    return extraction.rows.map((r) => {
      if (r.skipped) return 'cached';
      if (r.empty) return 'empty';
      return r.valid ? 'valid' : 'warn';
    });
  }, [extraction]);

  const rowStatusesRef = useRef(rowStatuses);
  rowStatusesRef.current = rowStatuses;

  const redrawOverlay = useCallback(() => {
    const preview = previewCanvasRef.current;
    if (!preview || !hasImageRef.current) return;
    renderUnitListOverlay(
      preview,
      getSourceCanvas(),
      activeTabRef.current,
      viewportRef.current,
      calibRef.current,
      showBoxesRef.current,
      selectedRowRef.current,
      rowStatusesRef.current,
      vpFirstPointRef.current,
    );
  }, [getSourceCanvas]);

  const rebuildDebugCrops = useCallback(() => {
    if (!hasImageRef.current) return;
    const crops = buildUnitListRowDebugCrops(
      getSourceCanvas(),
      activeTabRef.current,
      selectedRowRef.current,
      viewportRef.current,
      calibRef.current,
      calibRef.current.contrastDelta,
    );
    setDebugCrops(crops);
  }, [getSourceCanvas]);

  useEffect(() => {
    redrawOverlay();
  }, [
    viewport,
    calib,
    activeTab,
    showBoxes,
    selectedRow,
    rowStatuses,
    vpFirstPoint,
    hasImage,
    redrawOverlay,
  ]);

  // Only regenerate PNG debug crops on user interaction (row click, slider change, tab change), never on live scroll ticks
  useEffect(() => {
    rebuildDebugCrops();
  }, [viewport, calib, activeTab, selectedRow, hasImage, rebuildDebugCrops]);

  const commitBatchRows = useCallback(
    (
      result: UnitListExtractionResult,
      onlyValid: boolean,
    ): { saved: number; duplicatesSkipped: number } => {
      let nextRoster = rosterRef.current;
      let saved = 0;
      let duplicatesSkipped = 0;
      const mergeOpts = { allowDuplicates: allowDuplicatesRef.current };

      if (result.tab === 'status') {
        for (const row of result.rows) {
          if (row.empty || row.skipped || !row.name.trim()) continue;
          if (onlyValid ? !row.valid : !row.selected) continue;
          const res = mergeUnitStatus(
            nextRoster,
            {
              name: row.name.trim(),
              class: row.unitClass.trim() || 'Unknown',
              lv: row.lv ?? 1,
              hp: row.hp ?? 0,
              source: 'unit-list-status',
            },
            mergeOpts,
          );
          if (res.action === 'duplicate') {
            duplicatesSkipped++;
          } else {
            nextRoster = res.roster;
            saved++;
          }
        }
      } else {
        for (const row of result.rows) {
          if (row.empty || row.skipped || !row.name.trim()) continue;
          if (onlyValid ? !row.valid : !row.selected) continue;
          const unitStats = editableStatsToUnitStats(row.stats);
          const statSum = Object.values(unitStats).reduce((a, b) => a + b, 0);
          const rating = row.rating ?? statSum;
          const res = mergeUnitBasicStats(
            nextRoster,
            {
              name: row.name.trim(),
              rating,
              stats: unitStats,
              ratingVerified: rating > 0 && statSum === rating,
              boostedStats: row.boostedStats,
              source: 'unit-list-stats',
            },
            mergeOpts,
          );
          if (res.action === 'duplicate') {
            duplicatesSkipped++;
          } else {
            nextRoster = res.roster;
            saved++;
          }
        }
      }

      if (saved > 0) {
        rosterRef.current = nextRoster;
        onUpdateRoster(nextRoster);
      }

      return { saved, duplicatesSkipped };
    },
    [onUpdateRoster],
  );

  const handleWorkerOutcome = useCallback(
    (outcome: WorkerProcessOutcome, isLiveAuto: boolean) => {
      setDetectedTab(outcome.detectedTab);

      if (outcome.kind === 'status') {
        if (outcome.status === 'scrolling') {
          setLiveStatusLabel('Scrolling...');
        } else if (outcome.status === 'waiting-settle') {
          setLiveStatusLabel('Waiting to settle...');
        } else if (outcome.status === 'settled') {
          setLiveStatusLabel('Live (settled)');
        } else if (outcome.status === 'all-recorded') {
          setLiveStatusLabel('Live (all rows recorded)');
        } else if (outcome.status === 'ignored-tab') {
          if (outcome.detectedTab === 'skills') setLiveStatusLabel('Paused (Skills tab)');
          else if (outcome.detectedTab === 'combat') setLiveStatusLabel('Paused (Combat Stats tab)');
          else setLiveStatusLabel('Waiting for Unit List...');
          if (!isLiveAuto && (outcome.detectedTab === 'skills' || outcome.detectedTab === 'combat')) {
            showToast(
              `Detected "${outcome.detectedTab === 'skills' ? 'Skills' : 'Combat Stats'}" tab — switch to Status or Basic Stats to extract.`,
              'warn',
            );
          }
        }
        return;
      }

      const { result, portraitHits, verifiedPortraitBindings } = outcome;
      if (activeTabRef.current !== result.tab) {
        activeTabRef.current = result.tab;
        setActiveTab(result.tab);
      }

      // Bind verified portraits back into the worker for instant 0-OCR lookup on the other tab
      if (verifiedPortraitBindings.length > 0) {
        getVisionClient().bindPortraits(verifiedPortraitBindings);
      }

      setExtraction(result);

      const skippedCount = result.rows.filter((r) => Boolean(r.skipped)).length;
      const scannedPopulated = result.rows.filter((r) => !r.empty && !r.skipped);
      const validCount = scannedPopulated.filter((r) => r.valid).length;
      const tabLabel = result.tab === 'status' ? 'Status' : 'Basic Stats';
      const timingLabel =
        result.elapsedMs < 1000
          ? `${result.elapsedMs}ms`
          : `${(result.elapsedMs / 1000).toFixed(1)}s`;

      setScanStatusText(`${validCount} / ${scannedPopulated.length} valid (${timingLabel})`);

      if (isLiveAuto || mediaStreamRef.current) {
        setSessionStats((prev) => ({
          statusCaptured:
            result.tab === 'status' ? prev.statusCaptured + validCount : prev.statusCaptured,
          basicCaptured:
            result.tab === 'basic' ? prev.basicCaptured + validCount : prev.basicCaptured,
          overlapsSkipped: prev.overlapsSkipped + skippedCount,
          portraitHits: prev.portraitHits + portraitHits,
        }));
      }

      if (autoMergeRef.current && validCount > 0) {
        const { saved: mergedCount, duplicatesSkipped } = commitBatchRows(result, true);
        const extras: string[] = [];
        if (portraitHits > 0) extras.push(`${portraitHits} 0-OCR`);
        if (skippedCount > 0) extras.push(`${skippedCount} skipped`);
        if (duplicatesSkipped > 0) extras.push(`${duplicatesSkipped} exact dup`);
        const suffix = extras.length > 0 ? ` (${extras.join(', ')})` : '';

        if (!isLiveAuto && batchQueueRef.current.length > 1) {
          const qIdx = activeBatchIdxRef.current;
          setBatchQueue((prev) =>
            prev.map((it, idx) =>
              idx === qIdx
                ? {
                    ...it,
                    status: validCount === scannedPopulated.length ? 'done' : 'needs-review',
                    summary:
                      validCount === scannedPopulated.length
                        ? `${mergedCount} ${tabLabel} ✓${suffix}`
                        : `${mergedCount}/${scannedPopulated.length} merged • ${scannedPopulated.length - validCount} flagged`,
                    reviewData: result,
                  }
                : it,
            ),
          );
        }

        if (validCount === scannedPopulated.length) {
          showToast(
            mergedCount === 0 && duplicatesSkipped > 0
              ? `All ${duplicatesSkipped} ${tabLabel} row(s) already matched cache — skipped exact duplicates.`
              : `Merged ${mergedCount} ${tabLabel} row(s) in ${timingLabel}${suffix}`,
            mergedCount === 0 ? 'info' : 'success',
          );
        } else {
          showToast(
            `Merged ${mergedCount} valid row(s)${suffix} — review ${scannedPopulated.length - validCount} flagged row(s).`,
            'warn',
          );
        }
      } else if (validCount === scannedPopulated.length && scannedPopulated.length > 0) {
        if (!isLiveAuto && batchQueueRef.current.length > 1) {
          const qIdx = activeBatchIdxRef.current;
          setBatchQueue((prev) =>
            prev.map((it, idx) =>
              idx === qIdx
                ? {
                    ...it,
                    status: 'calibrating',
                    summary: `${validCount} ${tabLabel} ready (not merged yet)`,
                    reviewData: result,
                  }
                : it,
            ),
          );
        }
        showToast(`Extracted ${validCount} ${tabLabel} rows in ${timingLabel}!`, 'success');
      } else if (scannedPopulated.length > 0) {
        if (!isLiveAuto && batchQueueRef.current.length > 1) {
          const qIdx = activeBatchIdxRef.current;
          setBatchQueue((prev) =>
            prev.map((it, idx) =>
              idx === qIdx
                ? {
                    ...it,
                    status: 'needs-review',
                    summary: `${validCount}/${scannedPopulated.length} valid • ${scannedPopulated.length - validCount} flagged`,
                    reviewData: result,
                  }
                : it,
            ),
          );
        }
        showToast(
          `Extracted ${scannedPopulated.length} rows (${validCount} valid) — review highlighted rows.`,
          'warn',
        );
      }
    },
    [commitBatchRows, getVisionClient, showToast],
  );

  // Unified frozen-frame scan runner (used by static images, Re-Scan, and manual Capture Page Now)
  const runStaticOrManualScan = useCallback(
    async (overrideTabMode?: TabSelectionMode) => {
      if (!hasImageRef.current || isScanningRef.current) return;
      isScanningRef.current = true;
      setIsScanning(true);
      setScanStatusText('Initializing vision worker...');

      try {
        const client = getVisionClient();
        await client.init(digitTemplatesRef.current);
        // Freeze current sourceCanvas as an immutable ImageBitmap for zero-copy worker transfer
        const frozenBitmap = await createImageBitmap(getSourceCanvas());
        const outcome = await client.processFrame({
          frame: frozenBitmap,
          tabMode: overrideTabMode ?? tabModeRef.current,
          viewport: viewportRef.current,
          offsetX: calibRef.current.offsetX,
          offsetY: calibRef.current.offsetY,
          contrastDelta: calibRef.current.contrastDelta,
          forceCapture: true,
          useTemplates: useTemplateMatchRef.current,
          strictRosterGuard: strictRosterGuardRef.current,
          nameOptions: {
            cachedNames: getUniqueCachedNames(rosterRef.current),
            protagonistName: protagonistNameRef.current,
          },
          onProgress: (msg) => setScanStatusText(msg),
        });
        handleWorkerOutcome(outcome, false);
      } catch (err) {
        console.error(err);
        setScanStatusText('Scan failed');
        showToast('Unit List extraction encountered an error.', 'error');
      } finally {
        isScanningRef.current = false;
        setIsScanning(false);
        if (mediaStreamRef.current) {
          setLiveStatusLabel('Live');
        }
      }
    },
    [digitTemplates, getSourceCanvas, getVisionClient, handleWorkerOutcome, showToast],
  );

  // --- LIVE SCREEN SHARE (WEB WORKER + ZERO-COPY VIDEOFRAME + PARALLEL INIT) ---
  const resetLiveSession = useCallback(() => {
    visionClientRef.current?.resetSession();
    setSessionStats(EMPTY_SESSION_STATS);
    showToast('Live scroll session reset — portraits & overlaps cleared.', 'info');
  }, [showToast]);

  const stopScreenCapture = useCallback(() => {
    if (liveRafRef.current !== null) {
      cancelAnimationFrame(liveRafRef.current);
      liveRafRef.current = null;
    }
    if (watchIntervalRef.current !== null) {
      window.clearInterval(watchIntervalRef.current);
      watchIntervalRef.current = null;
    }
    frameGrabberRef.current.stop();
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsLive(false);
    setLiveStatusLabel('Disconnected');
  }, []);

  useEffect(() => {
    if (!isActive && isLive) {
      stopScreenCapture();
    }
  }, [isActive, isLive, stopScreenCapture]);

  useEffect(() => {
    return () => {
      cancelBatchRef.current = true;
      stopScreenCapture();
      visionClientRef.current?.dispose();
      visionClientRef.current = null;
    };
  }, [stopScreenCapture]);

  const startScreenCapture = useCallback(async () => {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      showToast('Screen capture API is not supported in this browser.', 'error');
      return;
    }

    setLiveStatusLabel('Initializing...');
    const client = getVisionClient();

    try {
      // Parallelize browser screen-share picker with Vision Worker + 2-worker Tesseract Scheduler warmup!
      const [stream] = await Promise.all([
        navigator.mediaDevices.getDisplayMedia({
          video: {
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        }),
        client.init(digitTemplatesRef.current),
        warmupAlphaOcrScheduler(),
      ]);

      const video = videoRef.current;
      if (!video || !isActiveRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        setLiveStatusLabel('Disconnected');
        return;
      }

      mediaStreamRef.current = stream;
      client.resetSession();
      setSessionStats(EMPTY_SESSION_STATS);

      video.srcObject = stream;
      await video.play();
      setIsLive(true);
      setLiveStatusLabel('Live');

      const [videoTrack] = stream.getVideoTracks();
      if (videoTrack) {
        videoTrack.addEventListener('ended', stopScreenCapture);
        frameGrabberRef.current.start(videoTrack);
      }

      // Smooth ~15 fps preview loop (no GPU buffer reallocation!)
      lastPreviewDrawRef.current = 0;
      const loop = (now: number) => {
        if (!mediaStreamRef.current || !videoRef.current) return;
        const v = videoRef.current;
        if (v.readyState >= 2 && now - lastPreviewDrawRef.current >= LIVE_PREVIEW_INTERVAL_MS) {
          lastPreviewDrawRef.current = now;
          drawNormalizedSource(getSourceCanvas(), v);
          if (!hasImageRef.current) {
            hasImageRef.current = true;
            setHasImage(true);
          }
          setResolutionText(`LIVE ${v.videoWidth}×${v.videoHeight}`);
          redrawOverlay();
        }
        liveRafRef.current = requestAnimationFrame(loop);
      };
      liveRafRef.current = requestAnimationFrame(loop);

      // 200ms zero-copy frozen-frame watcher (all diffing & template matching off main thread!)
      if (watchIntervalRef.current !== null) {
        window.clearInterval(watchIntervalRef.current);
      }
      watchIntervalRef.current = window.setInterval(() => {
        const v = videoRef.current;
        if (!mediaStreamRef.current || !v || v.readyState < 2 || isScanningRef.current) {
          return;
        }
        if (!autoScrollRecordRef.current) {
          setLiveStatusLabel('Live (auto-capture off)');
          return;
        }

        void (async () => {
          if (isScanningRef.current) return;
          const frame = await frameGrabberRef.current.takeFrame(v);
          if (!frame) return;

          isScanningRef.current = true;
          try {
            const outcome = await client.processFrame({
              frame,
              tabMode: tabModeRef.current,
              viewport: viewportRef.current,
              offsetX: calibRef.current.offsetX,
              offsetY: calibRef.current.offsetY,
              contrastDelta: calibRef.current.contrastDelta,
              forceCapture: false,
              useTemplates: useTemplateMatchRef.current,
              strictRosterGuard: strictRosterGuardRef.current,
              nameOptions: {
                cachedNames: getUniqueCachedNames(rosterRef.current),
                protagonistName: protagonistNameRef.current,
              },
              onProgress: (msg) => {
                setLiveStatusLabel(msg);
                setScanStatusText(msg);
              },
            });
            handleWorkerOutcome(outcome, true);
          } catch (err) {
            console.error(err);
          } finally {
            isScanningRef.current = false;
          }
        })();
      }, 200);

      showToast(
        'Live screen share ready (worker & OCR warmed up). Enable "Auto-capture" to begin.',
        'success',
      );
    } catch (err) {
      console.warn('Screen share cancelled or failed:', err);
      setLiveStatusLabel('Disconnected');
      showToast('Screen share cancelled.', 'info');
    }
  }, [
    digitTemplates,
    getSourceCanvas,
    getVisionClient,
    handleWorkerOutcome,
    redrawOverlay,
    showToast,
    stopScreenCapture,
  ]);

  const handleCapturePageNow = useCallback(() => {
    const v = videoRef.current;
    if (!mediaStreamRef.current || !v || v.readyState < 2) return;
    drawNormalizedSource(getSourceCanvas(), v);
    hasImageRef.current = true;
    setHasImage(true);
    redrawOverlay();
    rebuildDebugCrops();
    void runStaticOrManualScan();
  }, [getSourceCanvas, rebuildDebugCrops, redrawOverlay, runStaticOrManualScan]);

  // --- STATIC & BATCH SCREENSHOT INTAKE ---
  const loadSingleFileToWorkspace = useCallback(
    async (file: File, triggerAutoScan: boolean) => {
      try {
        const dims = await loadFileToNormalizedCanvas(file, getSourceCanvas());
        hasImageRef.current = true;
        setHasImage(true);
        setExtraction(null);
        setResolutionText(`${dims.width}×${dims.height} → 1080p`);
        redrawOverlay();
        rebuildDebugCrops();
        if (triggerAutoScan && autoScanRef.current) {
          void runStaticOrManualScan();
        }
      } catch (err) {
        console.error(err);
        showToast(`Could not load ${file.name}.`, 'error');
      }
    },
    [getSourceCanvas, rebuildDebugCrops, redrawOverlay, runStaticOrManualScan, showToast],
  );

  const handleImageFile = useCallback(
    (file: File) => {
      setBatchQueue([]);
      setActiveBatchIdx(0);
      void loadSingleFileToWorkspace(file, true);
    },
    [loadSingleFileToWorkspace],
  );

  const handleImageFiles = useCallback(
    (files: File[]) => {
      stopScreenCapture();
      visionClientRef.current?.resetSession();
      const queue = createBatchQueue<UnitListExtractionResult>(files);
      batchQueueRef.current = queue;
      activeBatchIdxRef.current = 0;
      setBatchQueue(queue);
      setActiveBatchIdx(0);
      showToast(
        `Queued ${queue.length} Unit List screenshots — verify Image 1, then click Run Batch.`,
        'info',
      );
      void loadSingleFileToWorkspace(queue[0].file, true);
    },
    [loadSingleFileToWorkspace, showToast, stopScreenCapture],
  );

  const handleSelectBatchItem = useCallback(
    async (index: number) => {
      if (isBatchRunning) return;
      const item = batchQueueRef.current[index];
      if (!item) return;
      activeBatchIdxRef.current = index;
      setActiveBatchIdx(index);
      await loadSingleFileToWorkspace(item.file, false);
      if (item.reviewData) {
        activeTabRef.current = item.reviewData.tab;
        setActiveTab(item.reviewData.tab);
        setExtraction(item.reviewData);
        const pop = item.reviewData.rows.filter((r) => !r.empty && !r.skipped);
        const val = pop.filter((r) => r.valid).length;
        setScanStatusText(`${val} / ${pop.length} valid (from batch)`);
      }
    },
    [isBatchRunning, loadSingleFileToWorkspace],
  );

  const handleRunBatch = useCallback(async () => {
    if (isBatchRunning || isScanningRef.current) return;
    const queue = batchQueueRef.current;
    if (queue.length <= 1) return;

    cancelBatchRef.current = false;
    setIsBatchRunning(true);
    isScanningRef.current = true;
    setIsScanning(true);

    let totalRowsMerged = 0;
    let totalImagesDone = 0;
    let reviewImages = 0;
    let firstReviewIdx = -1;

    try {
      const client = getVisionClient();
      setScanStatusText('Warming up vision worker & OCR pool...');
      await Promise.all([client.init(digitTemplatesRef.current), warmupAlphaOcrScheduler()]);

      for (let i = 0; i < queue.length; i++) {
        if (cancelBatchRef.current) break;
        const item = batchQueueRef.current[i];
        if (!item || item.status === 'done' || item.status === 'skipped') continue;

        activeBatchIdxRef.current = i;
        setActiveBatchIdx(i);
        setBatchQueue((prev) =>
          prev.map((it, idx) =>
            idx === i ? { ...it, status: 'processing', summary: 'Scanning...' } : it,
          ),
        );

        try {
          const dims = await loadFileToNormalizedCanvas(item.file, getSourceCanvas());
          hasImageRef.current = true;
          setHasImage(true);
          setResolutionText(`${dims.width}×${dims.height} → 1080p`);
          redrawOverlay();

          const frozenBitmap = await createImageBitmap(getSourceCanvas());
          const outcome = await client.processFrame({
            frame: frozenBitmap,
            tabMode: tabModeRef.current,
            viewport: viewportRef.current,
            offsetX: calibRef.current.offsetX,
            offsetY: calibRef.current.offsetY,
            contrastDelta: calibRef.current.contrastDelta,
            forceCapture: false,
            skipSettleCheck: true,
            useTemplates: useTemplateMatchRef.current,
            strictRosterGuard: strictRosterGuardRef.current,
            nameOptions: {
              cachedNames: Object.keys(rosterRef.current),
              protagonistName: protagonistNameRef.current,
            },
            onProgress: (msg) => setScanStatusText(`[${i + 1}/${queue.length}] ${msg}`),
          });

          setDetectedTab(outcome.detectedTab);

          if (outcome.kind === 'status') {
            const reason =
              outcome.status === 'all-recorded'
                ? 'All rows already recorded'
                : outcome.detectedTab === 'skills'
                  ? 'Ignored Skills tab'
                  : outcome.detectedTab === 'combat'
                    ? 'Ignored Combat Stats tab'
                    : 'Not a Status/Basic Stats screen';
            setBatchQueue((prev) =>
              prev.map((it, idx) =>
                idx === i ? { ...it, status: 'skipped', summary: reason } : it,
              ),
            );
            continue;
          }

          const { result, portraitHits, verifiedPortraitBindings } = outcome;
          if (activeTabRef.current !== result.tab) {
            activeTabRef.current = result.tab;
            setActiveTab(result.tab);
          }

          if (verifiedPortraitBindings.length > 0) {
            client.bindPortraits(verifiedPortraitBindings);
          }

          setExtraction(result);
          const skippedCount = result.rows.filter((r) => Boolean(r.skipped)).length;
          const scannedPopulated = result.rows.filter((r) => !r.empty && !r.skipped);
          const validCount = scannedPopulated.filter((r) => r.valid).length;
          const tabLabel = result.tab === 'status' ? 'Status' : 'Basic Stats';

          const { saved: mergedCount, duplicatesSkipped } =
            validCount > 0 ? commitBatchRows(result, true) : { saved: 0, duplicatesSkipped: 0 };
          totalRowsMerged += mergedCount;

          const extras: string[] = [];
          if (portraitHits > 0) extras.push(`${portraitHits} 0-OCR`);
          if (skippedCount > 0) extras.push(`${skippedCount} skipped`);
          if (duplicatesSkipped > 0) extras.push(`${duplicatesSkipped} exact dup`);
          const suffix = extras.length > 0 ? ` (${extras.join(', ')})` : '';

          if (scannedPopulated.length === 0) {
            setBatchQueue((prev) =>
              prev.map((it, idx) =>
                idx === i
                  ? { ...it, status: 'skipped', summary: 'No new rows', reviewData: result }
                  : it,
              ),
            );
          } else if (validCount === scannedPopulated.length) {
            totalImagesDone++;
            setBatchQueue((prev) =>
              prev.map((it, idx) =>
                idx === i
                  ? {
                      ...it,
                      status: 'done',
                      summary: `${mergedCount} ${tabLabel} ✓${suffix}`,
                      reviewData: result,
                    }
                  : it,
              ),
            );
          } else {
            reviewImages++;
            if (firstReviewIdx === -1) firstReviewIdx = i;
            setBatchQueue((prev) =>
              prev.map((it, idx) =>
                idx === i
                  ? {
                      ...it,
                      status: 'needs-review',
                      summary: `${mergedCount}/${scannedPopulated.length} merged • ${scannedPopulated.length - validCount} flagged`,
                      reviewData: result,
                    }
                  : it,
              ),
            );
          }
        } catch (err) {
          console.error(err);
          reviewImages++;
          if (firstReviewIdx === -1) firstReviewIdx = i;
          setBatchQueue((prev) =>
            prev.map((it, idx) =>
              idx === i ? { ...it, status: 'error', summary: 'Extraction failed' } : it,
            ),
          );
        }
      }
    } finally {
      isScanningRef.current = false;
      setIsScanning(false);
      setIsBatchRunning(false);
    }

    if (cancelBatchRef.current) {
      rebuildDebugCrops();
      setScanStatusText('Batch cancelled');
      showToast(
        `Batch cancelled (${totalRowsMerged} rows merged, ${reviewImages} image(s) need review).`,
        'info',
      );
      return;
    }

    if (firstReviewIdx >= 0) {
      const target = batchQueueRef.current[firstReviewIdx];
      if (target) {
        activeBatchIdxRef.current = firstReviewIdx;
        setActiveBatchIdx(firstReviewIdx);
        await loadSingleFileToWorkspace(target.file, false);
        if (target.reviewData) {
          activeTabRef.current = target.reviewData.tab;
          setActiveTab(target.reviewData.tab);
          setExtraction(target.reviewData);
        }
      }
      setScanStatusText(`Batch done • ${reviewImages} image(s) need review`);
      showToast(
        `Batch complete: ${totalRowsMerged} rows merged; ${reviewImages} image(s) have flagged rows to review.`,
        'warn',
      );
    } else {
      rebuildDebugCrops();
      setScanStatusText(`Batch done • ${totalRowsMerged} rows merged`);
      showToast(
        `Batch complete: ${totalRowsMerged} rows merged cleanly across ${totalImagesDone} image(s)!`,
        'success',
      );
    }
  }, [
    commitBatchRows,
    getSourceCanvas,
    getVisionClient,
    isBatchRunning,
    loadSingleFileToWorkspace,
    rebuildDebugCrops,
    redrawOverlay,
    showToast,
  ]);

  const handleTabModeChange = (mode: TabSelectionMode) => {
    setTabMode(mode);
    tabModeRef.current = mode;
    if (mode === 'status' || mode === 'basic') {
      activeTabRef.current = mode;
      setActiveTab(mode);
    } else if (detectedTab === 'status' || detectedTab === 'basic') {
      activeTabRef.current = detectedTab;
      setActiveTab(detectedTab);
    }
  };

  // Viewport actions
  const applyViewport = useCallback((next: ViewportRect) => {
    viewportRef.current = next;
    setViewport(next);
    persistViewport(next);
  }, []);

  const handleAutoDetectVp = () => {
    if (!hasImageRef.current) {
      showToast('Load a Unit List screenshot or start screen share first.', 'warn');
      return;
    }
    const detected = detectActiveViewport(getSourceCanvas(), 15);
    applyViewport(detected);
    showToast('Auto-detected active game viewport inside borders.', 'success');
  };

  const handleResetVp = () => {
    applyViewport(FULL_VIEWPORT);
    showToast('Viewport reset to full frame.', 'info');
  };

  const handleCanvasClick = (e: MouseEvent<HTMLCanvasElement>) => {
    if (!hasImageRef.current) return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));

    if (vpClickStep === 1) {
      setVpFirstPoint({ x: nx, y: ny });
      setVpClickStep(2);
      return;
    }
    if (vpClickStep === 2 && vpFirstPoint) {
      const x1 = Math.min(vpFirstPoint.x, nx);
      const y1 = Math.min(vpFirstPoint.y, ny);
      const x2 = Math.max(vpFirstPoint.x, nx);
      const y2 = Math.max(vpFirstPoint.y, ny);
      if (x2 - x1 > 0.2 && y2 - y1 > 0.2) {
        applyViewport({ x: x1, y: y1, w: x2 - x1, h: y2 - y1 });
        showToast('Saved custom viewport to localStorage.', 'success');
      } else {
        showToast('Selected region was too small — try again.', 'warn');
      }
      setVpClickStep(0);
      setVpFirstPoint(null);
      return;
    }

    const vp = viewportRef.current;
    const relY = (ny - vp.y) / vp.h - calibRef.current.offsetY;
    const idx = Math.floor((relY - UNIT_LIST_ROW_START_Y) / UNIT_LIST_ROW_PITCH_Y);
    if (idx >= 0 && idx < UNIT_LIST_ROW_COUNT) {
      const offsetWithinPitch = relY - (UNIT_LIST_ROW_START_Y + idx * UNIT_LIST_ROW_PITCH_Y);
      if (offsetWithinPitch >= 0 && offsetWithinPitch <= UNIT_LIST_ROW_HEIGHT) {
        setSelectedRow(idx);
      }
    }
  };

  // Batch staging table handlers
  const handleToggleRowSelected = (rowIndex: number, checked: boolean) => {
    setExtraction((prev) => {
      if (!prev) return prev;
      if (prev.tab === 'status') {
        return {
          ...prev,
          rows: prev.rows.map((r) => (r.rowIndex === rowIndex ? { ...r, selected: checked } : r)),
        };
      }
      return {
        ...prev,
        rows: prev.rows.map((r) => (r.rowIndex === rowIndex ? { ...r, selected: checked } : r)),
      };
    });
  };

  const handleSelectAllValid = () => {
    setExtraction((prev) => {
      if (!prev) return prev;
      if (prev.tab === 'status') {
        return {
          ...prev,
          rows: prev.rows.map((r) => ({ ...r, selected: !r.empty && !r.skipped && r.valid })),
        };
      }
      return {
        ...prev,
        rows: prev.rows.map((r) => ({ ...r, selected: !r.empty && !r.skipped && r.valid })),
      };
    });
  };

  const handleSelectAllPopulated = (checked: boolean) => {
    setExtraction((prev) => {
      if (!prev) return prev;
      if (prev.tab === 'status') {
        return {
          ...prev,
          rows: prev.rows.map((r) => ({ ...r, selected: !r.empty && !r.skipped && checked })),
        };
      }
      return {
        ...prev,
        rows: prev.rows.map((r) => ({ ...r, selected: !r.empty && !r.skipped && checked })),
      };
    });
  };

  const handleUpdateStatusRow = (rowIndex: number, patch: Partial<ExtractedStatusRow>) => {
    setExtraction((prev) => {
      if (!prev || prev.tab !== 'status') return prev;
      return {
        ...prev,
        rows: prev.rows.map((r) =>
          r.rowIndex === rowIndex ? revalidateStatusRow({ ...r, ...patch }) : r,
        ),
      };
    });
  };

  const handleUpdateBasicStatsRow = (
    rowIndex: number,
    patch: Partial<Omit<ExtractedBasicStatsRow, 'stats'>> & {
      statPatch?: { key: StatKey; value: number | null };
    },
  ) => {
    setExtraction((prev) => {
      if (!prev || prev.tab !== 'basic') return prev;
      return {
        ...prev,
        rows: prev.rows.map((r) => {
          if (r.rowIndex !== rowIndex) return r;
          const { statPatch, ...rest } = patch;
          const nextStats = statPatch
            ? { ...r.stats, [statPatch.key]: statPatch.value }
            : r.stats;
          return revalidateBasicStatsRow({ ...r, ...rest, stats: nextStats });
        }),
      };
    });
  };

  const handleMergeSelected = () => {
    if (!extraction) return;
    const { saved: mergedCount, duplicatesSkipped } = commitBatchRows(extraction, false);
    if (mergedCount === 0 && duplicatesSkipped === 0) {
      showToast('Select at least one row with a Character Name to merge.', 'warn');
      return;
    }
    if (batchQueueRef.current.length > 1) {
      const qIdx = activeBatchIdxRef.current;
      const tabLabel = extraction.tab === 'status' ? 'Status' : 'Basic Stats';
      setBatchQueue((prev) =>
        prev.map((it, idx) =>
          idx === qIdx
            ? {
                ...it,
                status: 'done',
                summary:
                  mergedCount > 0
                    ? `${mergedCount} ${tabLabel} merged ✓`
                    : `${duplicatesSkipped} exact match (skipped)`,
                reviewData: extraction,
              }
            : it,
        ),
      );
    }
    if (mergedCount === 0 && duplicatesSkipped > 0) {
      showToast(
        `Skipped ${duplicatesSkipped} exact duplicate(s) already in cache.`,
        'info',
      );
      return;
    }
    const dupNote = duplicatesSkipped > 0 ? ` (${duplicatesSkipped} exact duplicate skipped)` : '';
    showToast(
      `Merged ${mergedCount} ${extraction.tab === 'status' ? 'Status' : 'Basic Stats'} row(s) into roster cache${dupNote}!`,
      'success',
    );
  };

  // Digit template bank actions (shared localStorage + synced to running Vision Worker)
  const handleAutoExtractTemplates = useCallback(() => {
    if (!hasImageRef.current || !extraction) {
      showToast('Scan a Unit List screenshot first so verified digits can be extracted.', 'warn');
      return;
    }

    const { nextOverrides, capturedCount } = autoExtractTemplatesFromUnitList(
      getSourceCanvas(),
      extraction,
      viewportRef.current,
      calibRef.current,
      calibRef.current.contrastDelta,
      customDigitOverridesRef.current,
    );

    customDigitOverridesRef.current = nextOverrides;
    setCustomDigitOverrides(nextOverrides);
    saveCustomDigitOverrides(nextOverrides);

    const nextEffective = getEffectiveDigitTemplates(nextOverrides);
    digitTemplatesRef.current = nextEffective;
    visionClientRef.current?.updateTemplates(nextEffective);

    if (capturedCount > 0) {
      showToast(`Saved ${capturedCount} custom digit override(s) from Unit List!`, 'success');
    } else {
      showToast(
        'No new custom overrides captured. All visible digits may already have custom overrides.',
        'info',
      );
    }
  }, [extraction, getSourceCanvas, showToast]);

  const handleCopyTemplatesJson = useCallback(async () => {
    const ok = await copyTemplatesJson(digitTemplatesRef.current);
    if (ok) {
      showToast('Copied Digit Template Bank JSON to clipboard.', 'success');
    } else {
      showToast('Unable to copy template JSON automatically.', 'warn');
    }
  }, [showToast]);

  const handleDownloadTemplatesJson = useCallback(() => {
    downloadTemplatesJson(digitTemplatesRef.current);
    showToast(
      'Downloaded digits.json — replace src/templates/digits.json to update defaults.',
      'success',
    );
  }, [showToast]);

  const handleResetTemplatesToDefaults = useCallback(() => {
    const hadCustom = Object.keys(customDigitOverridesRef.current).length > 0;
    customDigitOverridesRef.current = {};
    setCustomDigitOverrides({});
    saveCustomDigitOverrides({});

    const nextEffective = getEffectiveDigitTemplates({});
    digitTemplatesRef.current = nextEffective;
    visionClientRef.current?.updateTemplates(nextEffective);

    showToast(
      hadCustom
        ? 'Reset digit templates back to built-in defaults.'
        : 'Already using built-in default templates.',
      'info',
    );
  }, [showToast]);

  return (
    <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left 7 Columns: General Settings, Intake, Live Capture, Grid Preview & Row Crops */}
      <section className="lg:col-span-7 flex flex-col gap-4">
        <GeneralSettingsCard
          idPrefix="unit-list"
          importMode={importMode}
          protagonistName={protagonistName}
          autoSaveVerified={autoSaveVerified}
          strictRosterGuard={strictRosterGuard}
          allowDuplicates={allowDuplicates}
          onChangeImportMode={onChangeImportMode}
          onChangeProtagonistName={onChangeProtagonistName}
          onToggleAutoSaveVerified={onToggleAutoSaveVerified}
          onToggleStrictRosterGuard={onToggleStrictRosterGuard}
          onToggleAllowDuplicates={onToggleAllowDuplicates}
        />

        {/* Screenshot Dropzone (Paste / Drag / Browse) */}
        <Dropzone
          onImageFile={handleImageFile}
          onImageFiles={handleImageFiles}
          disabled={isBatchRunning}
          pasteEnabled={isActive}
        />

        {/* Multi-Screenshot Batch Queue (appears when 2+ files are uploaded) */}
        <BatchQueuePanel
          items={batchQueue}
          activeIndex={activeBatchIdx}
          isRunning={isBatchRunning}
          onRunBatch={() => void handleRunBatch()}
          onCancelBatch={() => {
            cancelBatchRef.current = true;
          }}
          onClearQueue={() => {
            setBatchQueue([]);
            setActiveBatchIdx(0);
          }}
          onSelectItem={(idx) => void handleSelectBatchItem(idx)}
        />

        {/* Live Screen Capture (Web Worker + Zero-Copy Frame Transfer) */}
        <UnitListLiveCapturePanel
          isLive={isLive}
          liveStatusLabel={liveStatusLabel}
          detectedTab={detectedTab}
          autoScrollRecord={autoScrollRecord}
          sessionStats={sessionStats}
          videoRef={videoRef}
          onStartCapture={() => void startScreenCapture()}
          onCapturePageNow={handleCapturePageNow}
          onResetSession={resetLiveSession}
          onStopCapture={stopScreenCapture}
          onToggleAutoScrollRecord={setAutoScrollRecord}
        />

        {/* Unit List Grid Preview & Calibration */}
        <UnitListPreviewCard
          previewCanvasRef={previewCanvasRef}
          hasImage={hasImage}
          resolutionText={resolutionText}
          viewport={viewport}
          vpClickStep={vpClickStep}
          tabMode={tabMode}
          detectedTab={detectedTab}
          activeTab={activeTab}
          showBoxes={showBoxes}
          autoScan={autoScan}
          isScanning={isScanning}
          calibration={calib}
          onAutoDetectVp={handleAutoDetectVp}
          onStartManualVp={() => {
            if (!hasImageRef.current) {
              showToast('Load a Unit List screenshot or start screen share first.', 'warn');
              return;
            }
            setVpClickStep(1);
            setVpFirstPoint(null);
          }}
          onCancelManualVp={() => {
            setVpClickStep(0);
            setVpFirstPoint(null);
          }}
          onResetVp={handleResetVp}
          onChangeTabMode={handleTabModeChange}
          onToggleShowBoxes={setShowBoxes}
          onToggleAutoScan={setAutoScan}
          onRescan={() => void runStaticOrManualScan()}
          onCanvasClick={handleCanvasClick}
          onChangeCalibration={setCalib}
          onResetCalibration={() => setCalib(DEFAULT_UL_CALIB)}
        />

        {/* Selected Row Preprocessed Crops Strip */}
        <UnitListRowCropStrip
          selectedRow={selectedRow}
          crops={debugCrops}
          onSelectRow={setSelectedRow}
        />

        {/* Shared Digit Template Bank (0-9) */}
        <DigitTemplateBankCard
          templates={digitTemplates}
          customOverrides={customDigitOverrides}
          useTemplateMatch={useTemplateMatch}
          onToggleUseTemplateMatch={setUseTemplateMatch}
          onAutoExtract={handleAutoExtractTemplates}
          onCopyJson={() => void handleCopyTemplatesJson()}
          onDownloadJson={handleDownloadTemplatesJson}
          onResetToDefaults={handleResetTemplatesToDefaults}
        />
      </section>

      {/* Right 5 Columns: Batch Staging Table & Shared Cached Roster */}
      <section className="lg:col-span-5 flex flex-col gap-4">
        <UnitListBatchReviewCard
          extraction={extraction}
          roster={roster}
          allowDuplicates={allowDuplicates}
          selectedRow={selectedRow}
          scanStatusText={scanStatusText}
          onSelectRow={setSelectedRow}
          onToggleRowSelected={handleToggleRowSelected}
          onSelectAllValid={handleSelectAllValid}
          onSelectAllPopulated={handleSelectAllPopulated}
          onUpdateStatusRow={handleUpdateStatusRow}
          onUpdateBasicStatsRow={handleUpdateBasicStatsRow}
          onMergeSelected={handleMergeSelected}
          onDiscardBatch={() => {
            setExtraction(null);
            setScanStatusText('Cleared batch');
          }}
        />

        <RosterPanel
          roster={roster}
          onEditUnit={onEditUnitInSingleView}
          onRemoveUnit={onRemoveUnit}
          onSaveRoster={onOpenSaveModal}
          onLoadRoster={onOpenLoadModal}
          onCopyJson={onCopyJson}
          onExportJson={onExportJson}
          onExportCsv={onExportCsv}
          onClearCache={onClearCache}
        />
      </section>
    </main>
  );
}
