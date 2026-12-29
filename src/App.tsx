import { useCallback, useRef, useState } from 'react';
import { Header } from './components/Header';
import { ToastContainer } from './components/ToastContainer';
import { UnitListWorkspace } from './components/UnitListWorkspace';
import { ViewStatusWorkspace } from './components/ViewStatusWorkspace';
import { useToasts } from './hooks/useToasts';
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
import type { ImportMode, RosterCache, SavedUnit } from './types/unit';

export function App() {
  const { toasts, showToast } = useToasts();

  // Shared cross-mode state
  const [importMode, setImportMode] = useState<ImportMode>(() => loadImportMode());
  const [roster, setRoster] = useState<RosterCache>(() => readRosterCache());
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

  return (
    <>
      <Header />

      <ToastContainer toasts={toasts} />

      {importMode === 'view-status' ? (
        <ViewStatusWorkspace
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
          onCopyJson={() => void handleCopyJson()}
          onExportJson={handleExportJson}
          onClearCache={handleClearCache}
          showToast={showToast}
        />
      ) : (
        <UnitListWorkspace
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
          onCopyJson={() => void handleCopyJson()}
          onExportJson={handleExportJson}
          onClearCache={handleClearCache}
          showToast={showToast}
        />
      )}
    </>
  );
}
