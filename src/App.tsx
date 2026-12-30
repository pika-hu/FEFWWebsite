import { useCallback, useEffect, useRef, useState } from 'react';
import { Header } from './components/Header';
import { KeepAliveView } from './components/KeepAliveView';
import { RosterViewerPage } from './components/RosterViewerPage';
import { SavedRostersPage } from './components/SavedRostersPage';
import { SaveSlotModal, type SaveSlotModalMode } from './components/SaveSlotModal';
import { ToastContainer } from './components/ToastContainer';
import { UnitListWorkspace } from './components/UnitListWorkspace';
import { ViewStatusWorkspace } from './components/ViewStatusWorkspace';
import { useToasts } from './hooks/useToasts';
import { downloadRosterCsv, downloadSlotCsv } from './services/csvExport';
import {
  clearRosterCache,
  copyRosterJson,
  downloadRosterJson,
  loadAllowDuplicates,
  loadImportMode,
  loadProtagonistName,
  readRosterCache,
  saveAllowDuplicates,
  saveImportMode,
  saveProtagonistName,
  writeRosterCache,
} from './services/rosterStore';
import {
  cloneRoster,
  countOccupiedSlots,
  createSaveSlotEntry,
  downloadSlotJson,
  parseRosterJsonImport,
  readSaveSlots,
  writeSaveSlots,
} from './services/saveSlotStore';
import {
  MAX_SAVE_SLOTS,
  type AppPage,
  type RosterSourceId,
  type SaveSlot,
  type SaveSlotMap,
} from './types/saveSlot';
import type { ImportMode, RosterCache, SavedUnit } from './types/unit';

function getPageFromHash(): AppPage {
  if (window.location.hash === '#saved-rosters') return 'saved-rosters';
  if (window.location.hash === '#view-roster') return 'view-roster';
  return 'extractor';
}

function getInitialViewerSources(
  initialRoster: RosterCache,
  initialSlots: SaveSlotMap,
): RosterSourceId[] {
  if (Object.keys(initialRoster).length > 0) {
    return ['cache'];
  }
  for (let id = 1; id <= MAX_SAVE_SLOTS; id++) {
    if (initialSlots[id]) {
      return [`slot-${id}`];
    }
  }
  return ['cache'];
}

export function App() {
  const { toasts, showToast } = useToasts();

  // Hash-synced multi-page navigation (GitHub Pages safe)
  const [activePage, setActivePage] = useState<AppPage>(() => getPageFromHash());

  // Shared cross-mode state
  const [importMode, setImportMode] = useState<ImportMode>(() => loadImportMode());
  const [roster, setRoster] = useState<RosterCache>(() => readRosterCache());
  const [saveSlots, setSaveSlots] = useState<SaveSlotMap>(() => readSaveSlots());
  const [viewerSources, setViewerSources] = useState<RosterSourceId[]>(() =>
    getInitialViewerSources(readRosterCache(), readSaveSlots()),
  );
  const [activeSlotId, setActiveSlotId] = useState<number | null>(null);
  const [saveSlotModalMode, setSaveSlotModalMode] = useState<SaveSlotModalMode>(null);
  const [protagonistName, setProtagonistName] = useState<string>(() => loadProtagonistName());
  const [autoSaveVerified, setAutoSaveVerified] = useState(true);
  const [strictRosterGuard, setStrictRosterGuard] = useState(true);
  const [allowDuplicates, setAllowDuplicates] = useState<boolean>(() => loadAllowDuplicates());
  const [pendingEditEntry, setPendingEditEntry] = useState<{
    unit: SavedUnit;
    entryKey: string;
  } | null>(null);

  const rosterRef = useRef(roster);
  rosterRef.current = roster;
  const saveSlotsRef = useRef(saveSlots);
  saveSlotsRef.current = saveSlots;

  useEffect(() => {
    const onHashChange = () => {
      setActivePage(getPageFromHash());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const handleNavigate = useCallback((page: AppPage) => {
    setActivePage(page);
    const nextHash =
      page === 'saved-rosters'
        ? '#saved-rosters'
        : page === 'view-roster'
          ? '#view-roster'
          : '#extractor';
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
  }, []);

  const handleChangeImportMode = useCallback((mode: ImportMode) => {
    setImportMode(mode);
    saveImportMode(mode);
  }, []);

  const handleChangeProtagonistName = useCallback((name: string) => {
    setProtagonistName(name);
    saveProtagonistName(name);
  }, []);

  const handleToggleAllowDuplicates = useCallback((allow: boolean) => {
    setAllowDuplicates(allow);
    saveAllowDuplicates(allow);
  }, []);

  const handleUpdateRoster = useCallback((next: RosterCache) => {
    rosterRef.current = next;
    setRoster(next);
    writeRosterCache(next);
  }, []);

  const handleRemoveUnit = useCallback(
    (entryKey: string) => {
      const next = { ...rosterRef.current };
      const label = next[entryKey]?.name || entryKey;
      delete next[entryKey];
      handleUpdateRoster(next);
      showToast(`Removed ${label} from cache.`, 'info');
    },
    [handleUpdateRoster, showToast],
  );

  const handleEditUnitFromUnitList = useCallback((unit: SavedUnit, entryKey: string) => {
    setPendingEditEntry({ unit, entryKey });
    setImportMode('view-status');
    saveImportMode('view-status');
  }, []);

  // Cached roster actions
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

  const handleExportCsv = useCallback(() => {
    const count = Object.keys(rosterRef.current).length;
    if (count === 0) {
      showToast('Cached Roster is empty — add units before exporting CSV.', 'warn');
      return;
    }
    downloadRosterCsv(rosterRef.current);
    showToast(`Exported ${count} cached unit(s) to CSV.`, 'success');
  }, [showToast]);

  const handleClearCache = useCallback(() => {
    clearRosterCache();
    rosterRef.current = {};
    setRoster({});
    setActiveSlotId(null);
    showToast('Local roster cache cleared.', 'info');
  }, [showToast]);

  // Save Slot persistence & actions
  const persistSaveSlots = useCallback(
    (next: SaveSlotMap): boolean => {
      const res = writeSaveSlots(next);
      if (!res.ok) {
        showToast(res.error || 'Failed to persist save slots.', 'error');
        return false;
      }
      saveSlotsRef.current = next;
      setSaveSlots(next);
      return true;
    },
    [showToast],
  );

  const handleSaveToSlot = useCallback(
    (slotId: number, name: string) => {
      const current = rosterRef.current;
      const count = Object.keys(current).length;
      if (count === 0) {
        showToast('Cached Roster is empty — add units before saving to a slot.', 'warn');
        return;
      }
      const entry = createSaveSlotEntry(slotId, name, current);
      const next: SaveSlotMap = { ...saveSlotsRef.current, [slotId]: entry };
      if (persistSaveSlots(next)) {
        setActiveSlotId(slotId);
        showToast(`Saved "${entry.name}" (${entry.unitCount} units) to Slot ${slotId}.`, 'success');
      }
    },
    [persistSaveSlots, showToast],
  );

  const handleLoadFromSlot = useCallback(
    (slotId: number, navigateToExtractor = false) => {
      const slot = saveSlotsRef.current[slotId];
      if (!slot) {
        showToast(`Slot ${slotId} is empty.`, 'warn');
        return;
      }
      const cloned = cloneRoster(slot.roster);
      handleUpdateRoster(cloned);
      setActiveSlotId(slotId);
      if (navigateToExtractor) {
        handleNavigate('extractor');
      }
      showToast(`Loaded "${slot.name}" (${slot.unitCount} units) from Slot ${slotId}.`, 'success');
    },
    [handleNavigate, handleUpdateRoster, showToast],
  );

  const handleRenameSlot = useCallback(
    (slotId: number, name: string) => {
      const existing = saveSlotsRef.current[slotId];
      if (!existing) return;
      const trimmed = name.trim() || `Slot ${slotId}`;
      const next: SaveSlotMap = {
        ...saveSlotsRef.current,
        [slotId]: { ...existing, name: trimmed },
      };
      if (persistSaveSlots(next)) {
        showToast(`Renamed Slot ${slotId} to "${trimmed}".`, 'success');
      }
    },
    [persistSaveSlots, showToast],
  );

  const handleDeleteSlot = useCallback(
    (slotId: number) => {
      const existing = saveSlotsRef.current[slotId];
      if (!existing) return;
      const next: SaveSlotMap = { ...saveSlotsRef.current };
      delete next[slotId];
      if (persistSaveSlots(next)) {
        if (activeSlotId === slotId) setActiveSlotId(null);
        setViewerSources((prev) => prev.filter((id) => id !== `slot-${slotId}`));
        showToast(`Deleted "${existing.name}" from Slot ${slotId}.`, 'info');
      }
    },
    [activeSlotId, persistSaveSlots, showToast],
  );

  const handleImportJsonToSlot = useCallback(
    (slotId: number, rawText: string, fileName: string) => {
      try {
        const imported = parseRosterJsonImport(rawText);
        const fallbackName = fileName.replace(/\.json$/i, '').trim() || `Slot ${slotId}`;
        const slotName = imported.suggestedName || fallbackName;
        const entry = createSaveSlotEntry(slotId, slotName, imported.roster);
        const next: SaveSlotMap = { ...saveSlotsRef.current, [slotId]: entry };
        if (persistSaveSlots(next)) {
          showToast(
            `Imported ${imported.unitCount} unit(s) into Slot ${slotId} ("${entry.name}").`,
            'success',
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to import roster JSON.';
        showToast(msg, 'error');
      }
    },
    [persistSaveSlots, showToast],
  );

  const handleCopySlotJson = useCallback(
    async (slot: SaveSlot) => {
      const ok = await copyRosterJson(slot.roster);
      if (ok) {
        showToast(`Copied "${slot.name}" JSON to clipboard.`, 'success');
      } else {
        showToast('Unable to copy automatically — use Download JSON.', 'warn');
      }
    },
    [showToast],
  );

  const handleOpenSlotInViewer = useCallback(
    (slotId: number) => {
      if (!saveSlotsRef.current[slotId]) return;
      setViewerSources([`slot-${slotId}`]);
      handleNavigate('view-roster');
    },
    [handleNavigate],
  );

  const handleDownloadSlotJson = useCallback(
    (slot: SaveSlot) => {
      downloadSlotJson(slot);
      showToast(`Downloaded "${slot.name}" JSON file.`, 'success');
    },
    [showToast],
  );

  const handleDownloadSlotCsv = useCallback(
    (slot: SaveSlot) => {
      downloadSlotCsv(slot);
      showToast(`Downloaded "${slot.name}" CSV file.`, 'success');
    },
    [showToast],
  );

  const currentCacheCount = Object.keys(roster).length;
  const savedSlotCount = countOccupiedSlots(saveSlots);

  return (
    <>
      <Header
        activePage={activePage}
        savedSlotCount={savedSlotCount}
        onNavigate={handleNavigate}
      />

      <ToastContainer toasts={toasts} />

      <SaveSlotModal
        mode={saveSlotModalMode}
        slots={saveSlots}
        activeSlotId={activeSlotId}
        currentUnitCount={currentCacheCount}
        onSaveToSlot={handleSaveToSlot}
        onLoadFromSlot={(slotId) => handleLoadFromSlot(slotId, false)}
        onClose={() => setSaveSlotModalMode(null)}
      />

      <KeepAliveView active={activePage === 'saved-rosters'}>
        <SavedRostersPage
          isActive={activePage === 'saved-rosters'}
          slots={saveSlots}
          activeSlotId={activeSlotId}
          currentCacheCount={currentCacheCount}
          onLoadIntoExtractor={(slotId) => handleLoadFromSlot(slotId, true)}
          onOpenInViewer={handleOpenSlotInViewer}
          onRenameSlot={handleRenameSlot}
          onDeleteSlot={handleDeleteSlot}
          onImportJsonToSlot={handleImportJsonToSlot}
          onCopySlotJson={(slot) => void handleCopySlotJson(slot)}
          onDownloadSlotJson={handleDownloadSlotJson}
          onDownloadSlotCsv={handleDownloadSlotCsv}
        />
      </KeepAliveView>

      <KeepAliveView active={activePage === 'view-roster'}>
        <RosterViewerPage
          isActive={activePage === 'view-roster'}
          roster={roster}
          slots={saveSlots}
          selectedSources={viewerSources}
          onChangeSelectedSources={setViewerSources}
          onNavigateToExtractor={() => handleNavigate('extractor')}
          onNavigateToSavedRosters={() => handleNavigate('saved-rosters')}
          showToast={showToast}
        />
      </KeepAliveView>

      <KeepAliveView active={activePage === 'extractor' && importMode === 'view-status'}>
        <ViewStatusWorkspace
          isActive={activePage === 'extractor' && importMode === 'view-status'}
          importMode={importMode}
          roster={roster}
          protagonistName={protagonistName}
          autoSaveVerified={autoSaveVerified}
          strictRosterGuard={strictRosterGuard}
          allowDuplicates={allowDuplicates}
          pendingEditEntry={pendingEditEntry}
          onChangeImportMode={handleChangeImportMode}
          onChangeProtagonistName={handleChangeProtagonistName}
          onToggleAutoSaveVerified={setAutoSaveVerified}
          onToggleStrictRosterGuard={setStrictRosterGuard}
          onToggleAllowDuplicates={handleToggleAllowDuplicates}
          onConsumedPendingEditEntry={() => setPendingEditEntry(null)}
          onUpdateRoster={handleUpdateRoster}
          onRemoveUnit={handleRemoveUnit}
          onOpenSaveModal={() => setSaveSlotModalMode('save')}
          onOpenLoadModal={() => setSaveSlotModalMode('load')}
          onCopyJson={() => void handleCopyJson()}
          onExportJson={handleExportJson}
          onExportCsv={handleExportCsv}
          onClearCache={handleClearCache}
          showToast={showToast}
        />
      </KeepAliveView>

      <KeepAliveView active={activePage === 'extractor' && importMode === 'unit-list'}>
        <UnitListWorkspace
          isActive={activePage === 'extractor' && importMode === 'unit-list'}
          importMode={importMode}
          roster={roster}
          protagonistName={protagonistName}
          autoSaveVerified={autoSaveVerified}
          strictRosterGuard={strictRosterGuard}
          allowDuplicates={allowDuplicates}
          onChangeImportMode={handleChangeImportMode}
          onChangeProtagonistName={handleChangeProtagonistName}
          onToggleAutoSaveVerified={setAutoSaveVerified}
          onToggleStrictRosterGuard={setStrictRosterGuard}
          onToggleAllowDuplicates={handleToggleAllowDuplicates}
          onUpdateRoster={handleUpdateRoster}
          onEditUnitInSingleView={handleEditUnitFromUnitList}
          onRemoveUnit={handleRemoveUnit}
          onOpenSaveModal={() => setSaveSlotModalMode('save')}
          onOpenLoadModal={() => setSaveSlotModalMode('load')}
          onCopyJson={() => void handleCopyJson()}
          onExportJson={handleExportJson}
          onExportCsv={handleExportCsv}
          onClearCache={handleClearCache}
          showToast={showToast}
        />
      </KeepAliveView>
    </>
  );
}
