import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DebugCropStrip } from './components/DebugCropStrip';
import { DigitTemplateBankCard } from './components/DigitTemplateBankCard';
import { Dropzone } from './components/Dropzone';
import { Header } from './components/Header';
import { LiveCapturePanel } from './components/LiveCapturePanel';
import { PreviewCanvasCard } from './components/PreviewCanvasCard';
import { RosterPanel } from './components/RosterPanel';
import { ToastContainer } from './components/ToastContainer';
import { UnitEditorCard } from './components/UnitEditorCard';
import { DEFAULT_CALIBRATION, FULL_VIEWPORT } from './data/rois';
import { useToasts } from './hooks/useToasts';
import {
  autoExtractTemplatesFromImage,
  copyTemplatesJson,
  downloadTemplatesJson,
  getEffectiveDigitTemplates,
  loadCustomDigitOverrides,
  saveCustomDigitOverrides,
} from './services/digitTemplates';
import {
  buildDebugCropItems,
  computeFrameSignature,
  drawNormalizedSource,
  renderOverlayToCanvas,
  signatureDiff,
  type DebugCropItem,
} from './services/imagePrep';
import { extractUnitStats } from './services/ocr';
import {
  clearRosterCache,
  computeChecksum,
  copyRosterJson,
  createEmptyUnitForm,
  downloadRosterJson,
  formStateToSavedUnit,
  readRosterCache,
  unitToFormState,
  writeRosterCache,
} from './services/rosterStore';
import { detectActiveViewport, loadSavedViewport, persistViewport } from './services/viewport';
import type {
  CalibrationSettings,
  DigitTemplateBank,
  OcrBadgeState,
  RosterCache,
  SavedUnit,
  UnitFormState,
  ViewportRect,
} from './types/unit';

export function App() {
  const { toasts, showToast } = useToasts();

  // Persistent app state
  const [viewport, setViewport] = useState<ViewportRect>(() => loadSavedViewport());
  const [roster, setRoster] = useState<RosterCache>(() => readRosterCache());
  const [customDigitOverrides, setCustomDigitOverrides] = useState<DigitTemplateBank>(() =>
    loadCustomDigitOverrides(),
  );
  const digitTemplates = useMemo(
    () => getEffectiveDigitTemplates(customDigitOverrides),
    [customDigitOverrides],
  );

  // Calibration & UI options
  const [calibration, setCalibration] = useState<CalibrationSettings>(DEFAULT_CALIBRATION);
  const [showBoxes, setShowBoxes] = useState(true);
  const [autoScan, setAutoScan] = useState(true);
  const [autoWatch, setAutoWatch] = useState(false);
  const [autoSave, setAutoSave] = useState(true);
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
  const [hasEditedOrScanned, setHasEditedOrScanned] = useState(false);
  const [ocrBadge, setOcrBadge] = useState<OcrBadgeState>({ label: 'Ready', tone: 'idle' });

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
  const showBoxesRef = useRef(showBoxes);
  const vpFirstPointRef = useRef(vpFirstPoint);
  const autoScanRef = useRef(autoScan);
  const autoWatchRef = useRef(autoWatch);
  const autoSaveRef = useRef(autoSave);
  const rosterRef = useRef(roster);
  const digitTemplatesRef = useRef(digitTemplates);
  const customDigitOverridesRef = useRef(customDigitOverrides);
  const useTemplateMatchRef = useRef(useTemplateMatch);

  viewportRef.current = viewport;
  calibrationRef.current = calibration;
  showBoxesRef.current = showBoxes;
  vpFirstPointRef.current = vpFirstPoint;
  autoScanRef.current = autoScan;
  autoWatchRef.current = autoWatch;
  autoSaveRef.current = autoSave;
  rosterRef.current = roster;
  digitTemplatesRef.current = digitTemplates;
  customDigitOverridesRef.current = customDigitOverrides;
  useTemplateMatchRef.current = useTemplateMatch;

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
    );
  }, [getSourceCanvas]);

  const rebuildDebugCrops = useCallback(() => {
    if (!hasImageRef.current) return;
    const crops = buildDebugCropItems(
      getSourceCanvas(),
      viewportRef.current,
      calibrationRef.current,
    );
    setDebugCrops(crops);
  }, [getSourceCanvas]);

  // Redraw overlay whenever visual calibration settings change
  useEffect(() => {
    redrawOverlay();
  }, [viewport, calibration, showBoxes, vpFirstPoint, hasImage, redrawOverlay]);

  // Rebuild debug crops when viewport or calibration sliders change
  useEffect(() => {
    rebuildDebugCrops();
  }, [viewport, calibration, rebuildDebugCrops]);

  const updateRoster = useCallback((next: RosterCache) => {
    rosterRef.current = next;
    setRoster(next);
    writeRosterCache(next);
  }, []);

  const autoSaveExtractedUnit = useCallback(
    (extracted: UnitFormState): 'saved' | 'exists' | 'no-name' | 'invalid' => {
      const name = extracted.name.trim();
      if (!name) return 'no-name';

      const currentCache = rosterRef.current;
      const alreadyExists = Object.keys(currentCache).some(
        (k) => k.toLowerCase() === name.toLowerCase(),
      );
      if (alreadyExists) return 'exists';

      const { isValid } = computeChecksum(extracted);
      if (!isValid) return 'invalid';

      const saved = formStateToSavedUnit(extracted);
      updateRoster({ ...currentCache, [saved.name]: saved });
      return 'saved';
    },
    [updateRoster],
  );

  const runExtractionPipeline = useCallback(async () => {
    if (!hasImageRef.current || isScanningRef.current) return;
    isScanningRef.current = true;
    setIsScanning(true);
    setHasEditedOrScanned(true);
    setOcrBadge({ label: 'Loading OCR...', tone: 'working' });

    try {
      const extracted = await extractUnitStats(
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
      );

      setUnitForm(extracted);
      const { isValid } = computeChecksum(extracted);

      if (isValid) {
        setOcrBadge({ label: 'Verified ✓', tone: 'verified' });
        if (autoSaveRef.current) {
          const result = autoSaveExtractedUnit(extracted);
          const trimmedName = extracted.name.trim();
          if (result === 'saved') {
            showToast(`Auto-saved ${trimmedName} to cache!`, 'success');
          } else if (result === 'exists') {
            showToast(`${trimmedName} already in cache — skipped overwrite.`, 'info');
          }
        } else {
          showToast('Stats extracted and verified against Rating!', 'success');
        }
      } else {
        setOcrBadge({ label: 'Check Stats ⚠', tone: 'warn' });
        showToast('Scan complete — Rating checksum mismatch; verify highlighted numbers.', 'warn');
      }
    } catch (err) {
      console.error(err);
      setOcrBadge({ label: 'OCR Failed', tone: 'error' });
      showToast('OCR encountered an error. Check console details.', 'error');
    } finally {
      isScanningRef.current = false;
      setIsScanning(false);
    }
  }, [autoSaveExtractedUnit, getSourceCanvas, showToast]);

  // Image intake (paste, drop, file picker)
  const handleImageFile = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const result = ev.target?.result;
        if (typeof result !== 'string') return;
        const img = new Image();
        img.onload = () => {
          drawNormalizedSource(getSourceCanvas(), img);
          hasImageRef.current = true;
          setHasImage(true);
          setResolutionText(`${img.width}×${img.height} → 1080p`);
          redrawOverlay();
          rebuildDebugCrops();

          if (autoScanRef.current) {
            void runExtractionPipeline();
          }
        };
        img.src = result;
      };
      reader.readAsDataURL(file);
    },
    [getSourceCanvas, rebuildDebugCrops, redrawOverlay, runExtractionPipeline],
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
    return () => stopScreenCapture();
  }, [stopScreenCapture]);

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
      if (!video) {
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

      const loop = () => {
        if (!mediaStreamRef.current || !videoRef.current) return;
        const v = videoRef.current;
        if (v.readyState >= 2) {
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

      // Watch for character switches on the same menu (threshold 6.5 every 1000ms)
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
        const sig = computeFrameSignature(getSourceCanvas(), getDiffCanvas(), viewportRef.current);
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
    redrawOverlay();
    rebuildDebugCrops();
    void runExtractionPipeline();
  }, [getSourceCanvas, rebuildDebugCrops, redrawOverlay, runExtractionPipeline]);

  // Viewport calibration actions
  const applyViewport = useCallback((next: ViewportRect) => {
    viewportRef.current = next;
    setViewport(next);
    persistViewport(next);
  }, []);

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

  // Unit form & roster actions
  const handleFieldChange = useCallback((key: keyof UnitFormState, value: string) => {
    setHasEditedOrScanned(true);
    setUnitForm((prev) => ({ ...prev, [key]: value }));
  }, []);

  const handleSaveUnit = useCallback(() => {
    const name = unitForm.name.trim();
    if (!name) {
      showToast('Please enter a Character Name before saving.', 'warn');
      return;
    }
    const saved = formStateToSavedUnit(unitForm);
    updateRoster({ ...rosterRef.current, [saved.name]: saved });
    showToast(`Saved ${saved.name} (${saved.class}, Lv.${saved.lv}) to localStorage.`, 'success');
  }, [showToast, unitForm, updateRoster]);

  const handleEditUnit = useCallback(
    (unit: SavedUnit) => {
      setHasEditedOrScanned(true);
      setUnitForm(unitToFormState(unit));
      showToast(`Loaded ${unit.name} into editor.`, 'info');
    },
    [showToast],
  );

  const handleRemoveUnit = useCallback(
    (name: string) => {
      const next = { ...rosterRef.current };
      delete next[name];
      updateRoster(next);
      showToast(`Removed ${name} from cache.`, 'info');
    },
    [showToast, updateRoster],
  );

  // Header actions
  const handleCopyJson = useCallback(async () => {
    const ok = await copyRosterJson(rosterRef.current);
    if (ok) {
      showToast('Copied roster JSON to clipboard.', 'success');
    } else {
      showToast('Unable to copy automatically — use Download JSON.', 'warn');
    }
  }, [showToast]);

  const handleExportJson = useCallback(() => {
    downloadRosterJson(rosterRef.current);
    showToast('Exported roster JSON file.', 'success');
  }, [showToast]);

  const handleClearCache = useCallback(() => {
    clearRosterCache();
    rosterRef.current = {};
    setRoster({});
    showToast('Local roster cache cleared.', 'info');
  }, [showToast]);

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
    showToast('Downloaded digits.json — replace src/templates/digits.json to update defaults.', 'success');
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
    <>
      <Header
        onCopyJson={() => void handleCopyJson()}
        onExportJson={handleExportJson}
        onClearCache={handleClearCache}
      />

      <ToastContainer toasts={toasts} />

      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left 7 Columns: Screenshot Intake, Visual ROI Overlay & Preprocessed Patches */}
        <section className="lg:col-span-7 flex flex-col gap-4">
          <Dropzone onImageFile={handleImageFile} />

          <LiveCapturePanel
            isLive={isLive}
            autoWatch={autoWatch}
            autoSave={autoSave}
            videoRef={videoRef}
            onStartCapture={() => void startScreenCapture()}
            onCaptureFrame={handleCaptureFrame}
            onStopCapture={stopScreenCapture}
            onToggleAutoWatch={setAutoWatch}
            onToggleAutoSave={setAutoSave}
          />

          <PreviewCanvasCard
            previewCanvasRef={previewCanvasRef}
            hasImage={hasImage}
            resolutionText={resolutionText}
            viewport={viewport}
            vpClickStep={vpClickStep}
            showBoxes={showBoxes}
            autoScan={autoScan}
            isScanning={isScanning}
            calibration={calibration}
            onAutoDetectVp={handleAutoDetectVp}
            onStartManualVp={handleStartManualVp}
            onCancelManualVp={handleCancelManualVp}
            onResetVp={handleResetVp}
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
            ocrBadge={ocrBadge}
            hasEditedOrScanned={hasEditedOrScanned}
            onFieldChange={handleFieldChange}
            onSubmit={handleSaveUnit}
          />

          <RosterPanel
            roster={roster}
            onEditUnit={handleEditUnit}
            onRemoveUnit={handleRemoveUnit}
          />
        </section>
      </main>
    </>
  );
}
