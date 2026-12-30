import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_CALIBRATION, FULL_VIEWPORT, STAT_KEYS } from '../data/rois';
import {
  autoExtractTemplatesFromImage,
  copyTemplatesJson,
  downloadTemplatesJson,
  findChecksumFixSuggestion,
  getEffectiveDigitTemplates,
  getSuspectFields,
  loadCustomDigitOverrides,
  saveCustomDigitOverrides,
  type ChecksumFixSuggestion,
  type FieldOcrMeta,
} from '../services/digitTemplates';
import {
  buildDebugCropItems,
  computeFrameSignature,
  detectSingleUnitLayout,
  drawNormalizedSource,
  loadFileToNormalizedCanvas,
  renderOverlayToCanvas,
  signatureDiff,
  type DebugCropItem,
} from '../services/imagePrep';
import { extractUnitStats } from '../services/ocr';
import {
  computeChecksum,
  createEmptyUnitForm,
  formStateToSavedUnit,
  getUniqueCachedNames,
  mergeUnitFull,
  unitToFormState,
} from '../services/rosterStore';
import { detectActiveViewport, loadSavedViewport, persistViewport } from '../services/viewport';
import { createBatchQueue, type BatchQueueItem } from '../types/batch';
import type {
  BoostedStatMap,
  CalibrationSettings,
  DigitTemplateBank,
  ImportMode,
  OcrBadgeState,
  RosterCache,
  SavedUnit,
  SingleUnitLayout,
  SingleUnitLayoutMode,
  StatKey,
  ToastTone,
  UnitFormState,
  ViewportRect,
} from '../types/unit';
import { BatchQueuePanel } from './BatchQueuePanel';
import { DebugCropStrip } from './DebugCropStrip';
import { DigitTemplateBankCard } from './DigitTemplateBankCard';
import { Dropzone } from './Dropzone';
import { GeneralSettingsCard } from './GeneralSettingsCard';
import { LiveCapturePanel } from './LiveCapturePanel';
import { PreviewCanvasCard } from './PreviewCanvasCard';
import { RosterPanel } from './RosterPanel';
import { UnitEditorCard } from './UnitEditorCard';

interface SingleUnitBatchReviewData {
  form: UnitFormState;
  boostedStats: BoostedStatMap;
  fieldMeta: Partial<Record<StatKey | 'rating', FieldOcrMeta>>;
}

interface ViewStatusWorkspaceProps {
  isActive: boolean;
  importMode: ImportMode;
  roster: RosterCache;
  protagonistName: string;
  autoSaveVerified: boolean;
  strictRosterGuard: boolean;
  allowDuplicates: boolean;
  pendingEditEntry: { unit: SavedUnit; entryKey: string } | null;
  onChangeImportMode: (mode: ImportMode) => void;
  onChangeProtagonistName: (name: string) => void;
  onToggleAutoSaveVerified: (checked: boolean) => void;
  onToggleStrictRosterGuard: (checked: boolean) => void;
  onToggleAllowDuplicates: (checked: boolean) => void;
  onConsumedPendingEditEntry: () => void;
  onUpdateRoster: (next: RosterCache) => void;
  onRemoveUnit: (entryKey: string) => void;
  onOpenSaveModal: () => void;
  onOpenLoadModal: () => void;
  onCopyJson: () => void;
  onExportJson: () => void;
  onExportCsv: () => void;
  onClearCache: () => void;
  showToast: (message: string, tone?: ToastTone) => void;
}

export function ViewStatusWorkspace({
  isActive,
  importMode,
  roster,
  protagonistName,
  autoSaveVerified,
  strictRosterGuard,
  allowDuplicates,
  pendingEditEntry,
  onChangeImportMode,
  onChangeProtagonistName,
  onToggleAutoSaveVerified,
  onToggleStrictRosterGuard,
  onToggleAllowDuplicates,
  onConsumedPendingEditEntry,
  onUpdateRoster,
  onRemoveUnit,
  onOpenSaveModal,
  onOpenLoadModal,
  onCopyJson,
  onExportJson,
  onExportCsv,
  onClearCache,
  showToast,
}: ViewStatusWorkspaceProps) {
  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;

  // Persistent viewport & digit template state
  const [viewport, setViewport] = useState<ViewportRect>(() => loadSavedViewport());
  const [customDigitOverrides, setCustomDigitOverrides] = useState<DigitTemplateBank>(() =>
    loadCustomDigitOverrides(),
  );
  const digitTemplates = useMemo(
    () => getEffectiveDigitTemplates(customDigitOverrides),
    [customDigitOverrides],
  );

  // Calibration & UI options
  const [calibration, setCalibration] = useState<CalibrationSettings>(DEFAULT_CALIBRATION);
  const [layoutMode, setLayoutMode] = useState<SingleUnitLayoutMode>('auto');
  const [detectedLayout, setDetectedLayout] = useState<SingleUnitLayout>('view-status');
  const activeLayout: SingleUnitLayout = layoutMode === 'auto' ? detectedLayout : layoutMode;
  const [showBoxes, setShowBoxes] = useState(true);
  const [autoScan, setAutoScan] = useState(true);
  const [autoWatch, setAutoWatch] = useState(false);
  const [useTemplateMatch, setUseTemplateMatch] = useState(true);

  // Viewport 2-click calibration state
  const [vpClickStep, setVpClickStep] = useState<0 | 1 | 2>(0);
  const [vpFirstPoint, setVpFirstPoint] = useState<{ x: number; y: number } | null>(null);

  // Source / OCR / Live Capture state
  const [hasImage, setHasImage] = useState(false);
  const [resolutionText, setResolutionText] = useState('No image');
  const [isLive, setIsLive] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [debugCrops, setDebugCrops] = useState<DebugCropItem[]>([]);

  // Extracted unit form state
  const [unitForm, setUnitForm] = useState<UnitFormState>(() => createEmptyUnitForm());
  const [boostedStats, setBoostedStats] = useState<BoostedStatMap>({});
  const [fieldMeta, setFieldMeta] = useState<Partial<Record<StatKey | 'rating', FieldOcrMeta>>>({});
  const [editingEntryKey, setEditingEntryKey] = useState<string | null>(null);
  const [hasEditedOrScanned, setHasEditedOrScanned] = useState(false);
  const [ocrBadge, setOcrBadge] = useState<OcrBadgeState>({ label: 'Ready', tone: 'idle' });

  const checksumSuggestion = useMemo(
    () => findChecksumFixSuggestion(unitForm, fieldMeta),
    [unitForm, fieldMeta],
  );
  const suspectFields = useMemo(
    () => getSuspectFields(fieldMeta, checksumSuggestion),
    [fieldMeta, checksumSuggestion],
  );

  // Multi-image batch queue state
  const [batchQueue, setBatchQueue] = useState<BatchQueueItem<SingleUnitBatchReviewData>[]>([]);
  const [activeBatchIdx, setActiveBatchIdx] = useState(0);
  const [isBatchRunning, setIsBatchRunning] = useState(false);
  const batchQueueRef = useRef(batchQueue);
  const activeBatchIdxRef = useRef(activeBatchIdx);
  const cancelBatchRef = useRef(false);
  batchQueueRef.current = batchQueue;
  activeBatchIdxRef.current = activeBatchIdx;

  // DOM & offscreen canvas refs
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const sourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const diffCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Live capture & async guards
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const liveRafRef = useRef<number | null>(null);
  const watchIntervalRef = useRef<number | null>(null);
  const lastSignatureRef = useRef<Uint8ClampedArray | null>(null);
  const isScanningRef = useRef(false);
  const hasImageRef = useRef(false);

  // Latest-state refs for async/interval/RAF loops
  const viewportRef = useRef(viewport);
  const calibrationRef = useRef(calibration);
  const layoutModeRef = useRef(layoutMode);
  const detectedLayoutRef = useRef(detectedLayout);
  const activeLayoutRef = useRef(activeLayout);
  const showBoxesRef = useRef(showBoxes);
  const vpFirstPointRef = useRef(vpFirstPoint);
  const autoScanRef = useRef(autoScan);
  const autoWatchRef = useRef(autoWatch);
  const autoSaveRef = useRef(autoSaveVerified);
  const rosterRef = useRef(roster);
  const protagonistNameRef = useRef(protagonistName);
  const strictRosterGuardRef = useRef(strictRosterGuard);
  const allowDuplicatesRef = useRef(allowDuplicates);
  const digitTemplatesRef = useRef(digitTemplates);
  const customDigitOverridesRef = useRef(customDigitOverrides);
  const useTemplateMatchRef = useRef(useTemplateMatch);

  viewportRef.current = viewport;
  calibrationRef.current = calibration;
  layoutModeRef.current = layoutMode;
  detectedLayoutRef.current = detectedLayout;
  activeLayoutRef.current = activeLayout;
  showBoxesRef.current = showBoxes;
  vpFirstPointRef.current = vpFirstPoint;
  autoScanRef.current = autoScan;
  autoWatchRef.current = autoWatch;
  autoSaveRef.current = autoSaveVerified;
  rosterRef.current = roster;
  protagonistNameRef.current = protagonistName;
  strictRosterGuardRef.current = strictRosterGuard;
  allowDuplicatesRef.current = allowDuplicates;
  digitTemplatesRef.current = digitTemplates;
  customDigitOverridesRef.current = customDigitOverrides;
  useTemplateMatchRef.current = useTemplateMatch;

  // Load a unit handed over from another mode (e.g. clicking Edit while in Unit List mode)
  useEffect(() => {
    if (!pendingEditEntry) return;
    setHasEditedOrScanned(true);
    setEditingEntryKey(pendingEditEntry.entryKey);
    setUnitForm(unitToFormState(pendingEditEntry.unit));
    setBoostedStats(
      pendingEditEntry.unit.boostedStats ? { ...pendingEditEntry.unit.boostedStats } : {},
    );
    setFieldMeta({});
    showToast(`Loaded ${pendingEditEntry.unit.name} into editor.`, 'info');
    onConsumedPendingEditEntry();
  }, [pendingEditEntry, onConsumedPendingEditEntry, showToast]);

  const getSourceCanvas = useCallback(() => {
    if (!sourceCanvasRef.current) {
      sourceCanvasRef.current = document.createElement('canvas');
    }
    return sourceCanvasRef.current;
  }, []);

  const getDiffCanvas = useCallback(() => {
    if (!diffCanvasRef.current) {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 36;
      diffCanvasRef.current = c;
    }
    return diffCanvasRef.current;
  }, []);

  const detectAndSyncLayout = useCallback((): SingleUnitLayout => {
    const detected = detectSingleUnitLayout(getSourceCanvas(), viewportRef.current);
    if (detected !== detectedLayoutRef.current) {
      detectedLayoutRef.current = detected;
      setDetectedLayout(detected);
    }
    const nextActive = layoutModeRef.current === 'auto' ? detected : layoutModeRef.current;
    activeLayoutRef.current = nextActive;
    return nextActive;
  }, [getSourceCanvas]);

  const handleChangeLayoutMode = useCallback((mode: SingleUnitLayoutMode) => {
    layoutModeRef.current = mode;
    activeLayoutRef.current = mode === 'auto' ? detectedLayoutRef.current : mode;
    setLayoutMode(mode);
  }, []);

  const redrawOverlay = useCallback(() => {
    const preview = previewCanvasRef.current;
    if (!preview || !hasImageRef.current) return;
    renderOverlayToCanvas(
      preview,
      getSourceCanvas(),
      viewportRef.current,
      calibrationRef.current,
      showBoxesRef.current,
      vpFirstPointRef.current,
      activeLayoutRef.current,
    );
  }, [getSourceCanvas]);

  const rebuildDebugCrops = useCallback(() => {
    if (!hasImageRef.current) return;
    const crops = buildDebugCropItems(
      getSourceCanvas(),
      viewportRef.current,
      calibrationRef.current,
      activeLayoutRef.current,
    );
    setDebugCrops(crops);
  }, [getSourceCanvas]);

  useEffect(() => {
    redrawOverlay();
  }, [viewport, calibration, activeLayout, showBoxes, vpFirstPoint, hasImage, redrawOverlay]);

  useEffect(() => {
    rebuildDebugCrops();
  }, [viewport, calibration, activeLayout, rebuildDebugCrops]);

  const autoSaveExtractedUnit = useCallback(
    (
      extracted: UnitFormState,
      extractedBoosted: BoostedStatMap,
      layout: SingleUnitLayout,
    ): 'saved' | 'updated' | 'duplicate' | 'no-name' | 'invalid' => {
      const name = extracted.name.trim();
      if (!name) return 'no-name';

      const { isValid } = computeChecksum(extracted);
      if (!isValid) return 'invalid';

      const source = layout === 'stats' ? 'stats' : 'view-status';
      const incoming = formStateToSavedUnit(extracted, source, extractedBoosted);
      const result = mergeUnitFull(rosterRef.current, incoming, {
        allowDuplicates: allowDuplicatesRef.current,
      });

      if (result.action === 'duplicate') return 'duplicate';

      rosterRef.current = result.roster;
      onUpdateRoster(result.roster);
      return result.action === 'updated' ? 'updated' : 'saved';
    },
    [onUpdateRoster],
  );

  const runExtractionPipeline = useCallback(async () => {
    if (!hasImageRef.current || isScanningRef.current) return;
    isScanningRef.current = true;
    setIsScanning(true);
    setHasEditedOrScanned(true);
    setEditingEntryKey(null);
    setBoostedStats({});
    setFieldMeta({});
    setOcrBadge({ label: 'Loading OCR...', tone: 'working' });

    try {
      const layout = detectAndSyncLayout();
      const {
        form: extracted,
        boostedStats: extractedBoosted,
        fieldMeta: extractedFieldMeta,
        nameMatchedKnown,
        classMatchedKnown,
      } = await extractUnitStats(
        getSourceCanvas(),
        viewportRef.current,
        calibrationRef.current,
        {
          onStatus: (label, tone = 'working') => setOcrBadge({ label, tone }),
          onField: (key, value) => {
            setUnitForm((prev) => ({ ...prev, [key]: value }));
          },
        },
        {
          enabled: useTemplateMatchRef.current,
          templates: digitTemplatesRef.current,
        },
        {
          cachedNames: getUniqueCachedNames(rosterRef.current),
          protagonistName: protagonistNameRef.current,
        },
        layout,
      );

      setUnitForm(extracted);
      setBoostedStats(extractedBoosted);
      setFieldMeta(extractedFieldMeta);
      const { isValid, sum, rating } = computeChecksum(extracted);
      const trimmedName = extracted.name.trim();
      const strictBlockedName = strictRosterGuardRef.current && !nameMatchedKnown;
      const strictBlockedClass = strictRosterGuardRef.current && !classMatchedKnown;
      const passesAll = isValid && Boolean(trimmedName) && !strictBlockedName && !strictBlockedClass;
      const inQueue = batchQueueRef.current.length > 1;
      const qIdx = activeBatchIdxRef.current;
      const reviewPayload: SingleUnitBatchReviewData = {
        form: extracted,
        boostedStats: extractedBoosted,
        fieldMeta: extractedFieldMeta,
      };

      if (passesAll) {
        setOcrBadge({ label: 'Verified ✓', tone: 'verified' });
        if (autoSaveRef.current) {
          const result = autoSaveExtractedUnit(extracted, extractedBoosted, layout);
          if (inQueue) {
            setBatchQueue((prev) =>
              prev.map((it, idx) =>
                idx === qIdx
                  ? {
                      ...it,
                      status: result === 'duplicate' ? 'skipped' : 'done',
                      summary:
                        result === 'duplicate'
                          ? `${trimmedName} exact match (skipped)`
                          : `${trimmedName} (Lv.${extracted.lv || '1'}) ✓`,
                      reviewData: reviewPayload,
                    }
                  : it,
              ),
            );
          }
          if (result === 'saved') {
            showToast(`Auto-saved ${trimmedName} to cache!`, 'success');
          } else if (result === 'updated') {
            showToast(`Updated ${trimmedName} in cache!`, 'success');
          } else if (result === 'duplicate') {
            showToast(`Exact match for ${trimmedName} already in cache — skipped duplicate.`, 'info');
          }
        } else {
          if (inQueue) {
            setBatchQueue((prev) =>
              prev.map((it, idx) =>
                idx === qIdx
                  ? {
                      ...it,
                      status: 'calibrating',
                      summary: `${trimmedName} verified (not saved yet)`,
                      reviewData: reviewPayload,
                    }
                  : it,
              ),
            );
          }
          showToast('Stats extracted and verified against Rating!', 'success');
        }
      } else {
        const reason = !trimmedName
          ? 'Missing name'
          : strictBlockedName
            ? `Unknown name (${trimmedName})`
            : strictBlockedClass
              ? `Unknown class (${extracted.class || 'blank'})`
              : `Mismatch ${sum}/${rating}`;
        setOcrBadge({
          label: strictBlockedName
            ? 'Check Name ⚠'
            : strictBlockedClass
              ? 'Check Class ⚠'
              : 'Check Stats ⚠',
          tone: 'warn',
        });
        if (inQueue) {
          setBatchQueue((prev) =>
            prev.map((it, idx) =>
              idx === qIdx
                ? {
                    ...it,
                    status: 'needs-review',
                    summary: reason,
                    reviewData: reviewPayload,
                  }
                : it,
            ),
          );
        }
        showToast(
          strictBlockedName || strictBlockedClass
            ? `Scan paused — ${reason}. Verify or disable Strict known names & classes.`
            : 'Scan complete — Rating checksum mismatch; verify highlighted numbers.',
          'warn',
        );
      }
    } catch (err) {
      console.error(err);
      setOcrBadge({ label: 'OCR Failed', tone: 'error' });
      showToast('OCR encountered an error. Check console details.', 'error');
    } finally {
      isScanningRef.current = false;
      setIsScanning(false);
    }
  }, [autoSaveExtractedUnit, detectAndSyncLayout, getSourceCanvas, showToast]);

  // Single-image intake (paste, drop, file picker)
  const loadSingleFileToWorkspace = useCallback(
    async (file: File, triggerAutoScan: boolean) => {
      try {
        const dims = await loadFileToNormalizedCanvas(file, getSourceCanvas());
        hasImageRef.current = true;
        setHasImage(true);
        setResolutionText(`${dims.width}×${dims.height} → 1080p`);
        detectAndSyncLayout();
        redrawOverlay();
        rebuildDebugCrops();
        if (triggerAutoScan && autoScanRef.current) {
          void runExtractionPipeline();
        }
      } catch (err) {
        console.error(err);
        showToast(`Could not load ${file.name}.`, 'error');
      }
    },
    [
      detectAndSyncLayout,
      getSourceCanvas,
      rebuildDebugCrops,
      redrawOverlay,
      runExtractionPipeline,
      showToast,
    ],
  );

  const handleImageFile = useCallback(
    (file: File) => {
      setBatchQueue([]);
      setActiveBatchIdx(0);
      void loadSingleFileToWorkspace(file, true);
    },
    [loadSingleFileToWorkspace],
  );

  // Live screen capture (OBS / Capture Card)
  const stopScreenCapture = useCallback(() => {
    if (liveRafRef.current !== null) {
      cancelAnimationFrame(liveRafRef.current);
      liveRafRef.current = null;
    }
    if (watchIntervalRef.current !== null) {
      window.clearInterval(watchIntervalRef.current);
      watchIntervalRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    lastSignatureRef.current = null;
    setIsLive(false);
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
    };
  }, [stopScreenCapture]);

  // Multi-image batch intake: loads Image 1 for calibration and queues the rest
  const handleImageFiles = useCallback(
    (files: File[]) => {
      stopScreenCapture();
      const queue = createBatchQueue<SingleUnitBatchReviewData>(files);
      batchQueueRef.current = queue;
      activeBatchIdxRef.current = 0;
      setBatchQueue(queue);
      setActiveBatchIdx(0);
      showToast(
        `Queued ${queue.length} screenshots — verify Image 1 calibration, then click Run Batch.`,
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
        setHasEditedOrScanned(true);
        setBoostedStats(item.reviewData.boostedStats);
        setFieldMeta(item.reviewData.fieldMeta);
        setUnitForm(item.reviewData.form);
        const { isValid } = computeChecksum(item.reviewData.form);
        setOcrBadge(
          isValid && item.reviewData.form.name.trim()
            ? { label: 'Verified ✓', tone: 'verified' }
            : { label: 'Check Stats ⚠', tone: 'warn' },
        );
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

    let savedCount = 0;
    let reviewCount = 0;
    let firstReviewIdx = -1;

    try {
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
          const layout = detectAndSyncLayout();
          redrawOverlay();

          setBoostedStats({});
          setFieldMeta({});
          setEditingEntryKey(null);
          setHasEditedOrScanned(true);
          const {
            form: extracted,
            boostedStats: extractedBoosted,
            fieldMeta: extractedFieldMeta,
            nameMatchedKnown,
            classMatchedKnown,
          } = await extractUnitStats(
            getSourceCanvas(),
            viewportRef.current,
            calibrationRef.current,
            {
              onStatus: (label, tone = 'working') =>
                setOcrBadge({ label: `[${i + 1}/${queue.length}] ${label}`, tone }),
              onField: (key, value) => {
                setUnitForm((prev) => ({ ...prev, [key]: value }));
              },
            },
            {
              enabled: useTemplateMatchRef.current,
              templates: digitTemplatesRef.current,
            },
            {
              cachedNames: getUniqueCachedNames(rosterRef.current),
              protagonistName: protagonistNameRef.current,
            },
            layout,
          );

          setUnitForm(extracted);
          setBoostedStats(extractedBoosted);
          setFieldMeta(extractedFieldMeta);
          const reviewPayload: SingleUnitBatchReviewData = {
            form: extracted,
            boostedStats: extractedBoosted,
            fieldMeta: extractedFieldMeta,
          };
          const { isValid, sum, rating } = computeChecksum(extracted);
          const trimmedName = extracted.name.trim();
          const strictBlockedName = strictRosterGuardRef.current && !nameMatchedKnown;
          const strictBlockedClass = strictRosterGuardRef.current && !classMatchedKnown;

          if (isValid && trimmedName && !strictBlockedName && !strictBlockedClass) {
            const source = layout === 'stats' ? 'stats' : 'view-status';
            const incoming = formStateToSavedUnit(extracted, source, extractedBoosted);
            const merged = mergeUnitFull(rosterRef.current, incoming, {
              allowDuplicates: allowDuplicatesRef.current,
            });
            setOcrBadge({ label: 'Verified ✓', tone: 'verified' });
            if (merged.action === 'duplicate') {
              setBatchQueue((prev) =>
                prev.map((it, idx) =>
                  idx === i
                    ? {
                        ...it,
                        status: 'skipped',
                        summary: `${merged.unit.name} exact match (skipped)`,
                        reviewData: reviewPayload,
                      }
                    : it,
                ),
              );
            } else {
              rosterRef.current = merged.roster;
              onUpdateRoster(merged.roster);
              savedCount++;
              setBatchQueue((prev) =>
                prev.map((it, idx) =>
                  idx === i
                    ? {
                        ...it,
                        status: 'done',
                        summary: `${merged.unit.name} (Lv.${merged.unit.lv}) ✓`,
                        reviewData: reviewPayload,
                      }
                    : it,
                ),
              );
            }
          } else {
            reviewCount++;
            if (firstReviewIdx === -1) firstReviewIdx = i;
            const reason = !trimmedName
              ? 'Missing name'
              : strictBlockedName
                ? `Unknown name (${trimmedName})`
                : strictBlockedClass
                  ? `Unknown class (${extracted.class || 'blank'})`
                  : `Mismatch ${sum}/${rating}`;
            setOcrBadge({
              label: strictBlockedName
                ? 'Check Name ⚠'
                : strictBlockedClass
                  ? 'Check Class ⚠'
                  : 'Check Stats ⚠',
              tone: 'warn',
            });
            setBatchQueue((prev) =>
              prev.map((it, idx) =>
                idx === i
                  ? {
                      ...it,
                      status: 'needs-review',
                      summary: reason,
                      reviewData: reviewPayload,
                    }
                  : it,
              ),
            );
          }
        } catch (err) {
          console.error(err);
          reviewCount++;
          if (firstReviewIdx === -1) firstReviewIdx = i;
          setBatchQueue((prev) =>
            prev.map((it, idx) =>
              idx === i ? { ...it, status: 'error', summary: 'OCR failed' } : it,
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
      showToast(`Batch cancelled (${savedCount} saved, ${reviewCount} need review).`, 'info');
      return;
    }

    if (firstReviewIdx >= 0) {
      const target = batchQueueRef.current[firstReviewIdx];
      if (target) {
        activeBatchIdxRef.current = firstReviewIdx;
        setActiveBatchIdx(firstReviewIdx);
        await loadSingleFileToWorkspace(target.file, false);
        if (target.reviewData) {
          setUnitForm(target.reviewData.form);
          setBoostedStats(target.reviewData.boostedStats);
          setFieldMeta(target.reviewData.fieldMeta);
          setOcrBadge({ label: 'Check Stats ⚠', tone: 'warn' });
        }
      }
      showToast(
        `Batch complete: ${savedCount} saved, ${reviewCount} need review (loaded first flagged image).`,
        'warn',
      );
    } else {
      rebuildDebugCrops();
      showToast(`Batch complete: ${savedCount} unit(s) verified and saved!`, 'success');
    }
  }, [
    detectAndSyncLayout,
    getSourceCanvas,
    isBatchRunning,
    loadSingleFileToWorkspace,
    onUpdateRoster,
    rebuildDebugCrops,
    redrawOverlay,
    showToast,
  ]);

  const startScreenCapture = useCallback(async () => {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      showToast('Screen capture API is not supported in this browser.', 'error');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });

      const video = videoRef.current;
      if (!video || !isActiveRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      mediaStreamRef.current = stream;
      video.srcObject = stream;
      await video.play();
      setIsLive(true);

      const [videoTrack] = stream.getVideoTracks();
      if (videoTrack) {
        videoTrack.addEventListener('ended', stopScreenCapture);
      }

      let frameCount = 0;
      const loop = () => {
        if (!mediaStreamRef.current || !videoRef.current) return;
        const v = videoRef.current;
        if (v.readyState >= 2) {
          drawNormalizedSource(getSourceCanvas(), v);
          if (!hasImageRef.current) {
            hasImageRef.current = true;
            setHasImage(true);
            detectAndSyncLayout();
          } else if (frameCount % 30 === 0) {
            detectAndSyncLayout();
          }
          frameCount++;
          setResolutionText(`LIVE ${v.videoWidth}×${v.videoHeight}`);
          redrawOverlay();
        }
        liveRafRef.current = requestAnimationFrame(loop);
      };
      liveRafRef.current = requestAnimationFrame(loop);

      if (watchIntervalRef.current !== null) {
        window.clearInterval(watchIntervalRef.current);
      }
      watchIntervalRef.current = window.setInterval(() => {
        const v = videoRef.current;
        if (
          !mediaStreamRef.current ||
          !autoWatchRef.current ||
          isScanningRef.current ||
          !v ||
          v.readyState < 2
        ) {
          return;
        }
        const liveLayout = detectAndSyncLayout();
        const sig = computeFrameSignature(
          getSourceCanvas(),
          getDiffCanvas(),
          viewportRef.current,
          liveLayout,
        );
        if (lastSignatureRef.current && signatureDiff(lastSignatureRef.current, sig) > 6.5) {
          rebuildDebugCrops();
          void runExtractionPipeline();
        }
        lastSignatureRef.current = sig;
      }, 1000);

      showToast('Live screen share connected.', 'success');
    } catch (err) {
      console.warn('Screen share cancelled or failed:', err);
      showToast('Screen share cancelled.', 'info');
    }
  }, [
    detectAndSyncLayout,
    getDiffCanvas,
    getSourceCanvas,
    rebuildDebugCrops,
    redrawOverlay,
    runExtractionPipeline,
    showToast,
    stopScreenCapture,
  ]);

  const handleCaptureFrame = useCallback(() => {
    const video = videoRef.current;
    if (!mediaStreamRef.current || !video || video.readyState < 2) return;
    drawNormalizedSource(getSourceCanvas(), video);
    hasImageRef.current = true;
    setHasImage(true);
    detectAndSyncLayout();
    redrawOverlay();
    rebuildDebugCrops();
    void runExtractionPipeline();
  }, [detectAndSyncLayout, getSourceCanvas, rebuildDebugCrops, redrawOverlay, runExtractionPipeline]);

  // Viewport calibration actions
  const applyViewport = useCallback(
    (next: ViewportRect) => {
      viewportRef.current = next;
      setViewport(next);
      persistViewport(next);
      if (hasImageRef.current) {
        detectAndSyncLayout();
      }
    },
    [detectAndSyncLayout],
  );

  const handleAutoDetectVp = useCallback(() => {
    if (!hasImageRef.current) {
      showToast('Load an image or start screen share first.', 'warn');
      return;
    }
    const detected = detectActiveViewport(getSourceCanvas(), 15);
    applyViewport(detected);
    showToast('Auto-detected active game viewport inside borders.', 'success');
  }, [applyViewport, getSourceCanvas, showToast]);

  const handleResetVp = useCallback(() => {
    applyViewport(FULL_VIEWPORT);
    showToast('Viewport reset to full frame.', 'info');
  }, [applyViewport, showToast]);

  const handleStartManualVp = useCallback(() => {
    if (!hasImageRef.current) {
      showToast('Load an image or start screen share first.', 'warn');
      return;
    }
    setVpClickStep(1);
    setVpFirstPoint(null);
  }, [showToast]);

  const handleCancelManualVp = useCallback(() => {
    setVpClickStep(0);
    setVpFirstPoint(null);
  }, []);

  const handleCanvasClick = useCallback(
    (nx: number, ny: number) => {
      if (vpClickStep === 1) {
        setVpFirstPoint({ x: nx, y: ny });
        setVpClickStep(2);
      } else if (vpClickStep === 2 && vpFirstPoint) {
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
      }
    },
    [applyViewport, showToast, vpClickStep, vpFirstPoint],
  );

  // Unit form actions
  const handleFieldChange = useCallback((key: keyof UnitFormState, value: string) => {
    setHasEditedOrScanned(true);
    setUnitForm((prev) => ({ ...prev, [key]: value }));
    if (key === 'rating' || (STAT_KEYS as readonly string[]).includes(key)) {
      setFieldMeta((prev) => {
        if (!prev[key as StatKey | 'rating']) return prev;
        const next = { ...prev };
        delete next[key as StatKey | 'rating'];
        return next;
      });
    }
  }, []);

  const handleToggleBoostedStat = useCallback((key: StatKey) => {
    setHasEditedOrScanned(true);
    setBoostedStats((prev) => {
      const next: BoostedStatMap = { ...prev };
      if (next[key]) {
        delete next[key];
      } else {
        next[key] = true;
      }
      if (STAT_KEYS.some((k) => Boolean(next[k]))) {
        next.rating = true;
      } else {
        delete next.rating;
      }
      return next;
    });
  }, []);

  const saveFormToRoster = useCallback(
    (formToSave: UnitFormState, boostedToSave: BoostedStatMap) => {
      const name = formToSave.name.trim();
      if (!name) {
        showToast('Please enter a Character Name before saving.', 'warn');
        return;
      }
      const incoming = formStateToSavedUnit(formToSave, 'manual', boostedToSave);
      const result = mergeUnitFull(rosterRef.current, incoming, {
        allowDuplicates: allowDuplicatesRef.current,
        targetKey: editingEntryKey,
      });
      if (result.action === 'duplicate') {
        showToast(
          `Exact match for ${result.unit.name} already in cache — no duplicate created.`,
          'info',
        );
        return;
      }
      rosterRef.current = result.roster;
      onUpdateRoster(result.roster);
      setEditingEntryKey(result.entryKey);
      if (batchQueueRef.current.length > 1) {
        const qIdx = activeBatchIdxRef.current;
        setBatchQueue((prev) =>
          prev.map((it, idx) =>
            idx === qIdx
              ? {
                  ...it,
                  status: 'done',
                  summary: `${result.unit.name} (Lv.${result.unit.lv}) ✓`,
                  reviewData: { form: formToSave, boostedStats: boostedToSave, fieldMeta: {} },
                }
              : it,
          ),
        );
      }
      showToast(
        result.action === 'created'
          ? `Saved ${result.entryKey} (${result.unit.class}, Lv.${result.unit.lv}) to localStorage.`
          : `Updated ${result.entryKey} (${result.unit.class}, Lv.${result.unit.lv}) in localStorage.`,
        'success',
      );
    },
    [editingEntryKey, onUpdateRoster, showToast],
  );

  const handleSaveUnit = useCallback(() => {
    saveFormToRoster(unitForm, boostedStats);
  }, [boostedStats, saveFormToRoster, unitForm]);

  const handleApplyChecksumSuggestion = useCallback(
    (suggestion: ChecksumFixSuggestion, saveImmediately: boolean) => {
      const nextForm: UnitFormState = {
        ...unitForm,
        [suggestion.field]: String(suggestion.toValue),
      };
      setHasEditedOrScanned(true);
      setUnitForm(nextForm);
      setFieldMeta({});
      setOcrBadge({ label: 'Verified ✓', tone: 'verified' });
      if (saveImmediately) {
        saveFormToRoster(nextForm, boostedStats);
      } else {
        showToast(
          `Applied ${suggestion.label} ${suggestion.fromValue} → ${suggestion.toValue} (Rating verified ✓).`,
          'success',
        );
      }
    },
    [boostedStats, saveFormToRoster, showToast, unitForm],
  );

  const handleEditUnit = useCallback(
    (unit: SavedUnit, entryKey: string) => {
      setHasEditedOrScanned(true);
      setEditingEntryKey(entryKey);
      setUnitForm(unitToFormState(unit));
      setBoostedStats(unit.boostedStats ? { ...unit.boostedStats } : {});
      setFieldMeta({});
      showToast(`Loaded ${entryKey} into editor.`, 'info');
    },
    [showToast],
  );

  // Digit template bank actions
  const handleAutoExtractTemplates = useCallback(() => {
    if (!hasImageRef.current) {
      showToast('Load a screenshot first (e.g. Ultand or Cai).', 'warn');
      return;
    }

    const { nextOverrides, capturedCount } = autoExtractTemplatesFromImage(
      getSourceCanvas(),
      viewportRef.current,
      calibrationRef.current,
      unitForm,
      customDigitOverridesRef.current,
      activeLayoutRef.current,
    );

    customDigitOverridesRef.current = nextOverrides;
    setCustomDigitOverrides(nextOverrides);
    saveCustomDigitOverrides(nextOverrides);

    if (capturedCount > 0) {
      showToast(`Saved ${capturedCount} custom digit override(s) from verified fields!`, 'success');
    } else {
      showToast(
        'No new custom overrides captured. Ensure fields are filled and crops match cleanly.',
        'info',
      );
    }
  }, [getSourceCanvas, showToast, unitForm]);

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
    showToast(
      hadCustom
        ? 'Reset digit templates back to built-in defaults.'
        : 'Already using built-in default templates.',
      'info',
    );
  }, [showToast]);

  return (
    <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left 7 Columns: General Settings, Screenshot Intake, Live Capture & Preview */}
      <section className="lg:col-span-7 flex flex-col gap-4">
        <GeneralSettingsCard
          idPrefix="view-status"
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

        <Dropzone
          onImageFile={handleImageFile}
          onImageFiles={handleImageFiles}
          disabled={isBatchRunning}
          pasteEnabled={isActive}
        />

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

        <LiveCapturePanel
          isLive={isLive}
          autoWatch={autoWatch}
          videoRef={videoRef}
          onStartCapture={() => void startScreenCapture()}
          onCaptureFrame={handleCaptureFrame}
          onStopCapture={stopScreenCapture}
          onToggleAutoWatch={setAutoWatch}
        />

        <PreviewCanvasCard
          previewCanvasRef={previewCanvasRef}
          hasImage={hasImage}
          resolutionText={resolutionText}
          viewport={viewport}
          vpClickStep={vpClickStep}
          layoutMode={layoutMode}
          detectedLayout={detectedLayout}
          activeLayout={activeLayout}
          showBoxes={showBoxes}
          autoScan={autoScan}
          isScanning={isScanning}
          calibration={calibration}
          onAutoDetectVp={handleAutoDetectVp}
          onStartManualVp={handleStartManualVp}
          onCancelManualVp={handleCancelManualVp}
          onResetVp={handleResetVp}
          onChangeLayoutMode={handleChangeLayoutMode}
          onCanvasClick={handleCanvasClick}
          onToggleShowBoxes={setShowBoxes}
          onToggleAutoScan={setAutoScan}
          onRescan={() => void runExtractionPipeline()}
          onChangeCalibration={setCalibration}
          onResetCalibration={() => setCalibration(DEFAULT_CALIBRATION)}
        />

        <DebugCropStrip crops={debugCrops} />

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

      {/* Right 5 Columns: Extracted Fields, Rating Checksum Validation & LocalStorage Roster */}
      <section className="lg:col-span-5 flex flex-col gap-4">
        <UnitEditorCard
          form={unitForm}
          boostedStats={boostedStats}
          ocrBadge={ocrBadge}
          hasEditedOrScanned={hasEditedOrScanned}
          suspectFields={suspectFields}
          checksumSuggestion={checksumSuggestion}
          onFieldChange={handleFieldChange}
          onToggleBoostedStat={handleToggleBoostedStat}
          onApplyChecksumSuggestion={handleApplyChecksumSuggestion}
          onSubmit={handleSaveUnit}
        />

        <RosterPanel
          roster={roster}
          onEditUnit={handleEditUnit}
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
