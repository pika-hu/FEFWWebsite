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
  loadImportMode,
  loadProtagonistName,
  readRosterCache,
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
  const [pendingEditUnit, setPendingEditUnit] = useState<SavedUnit | null>(null);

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

  const handleUpdateRoster = useCallback((next: RosterCache) => {
    rosterRef.current = next;
    setRoster(next);
    writeRosterCache(next);
  }, []);

  const handleRemoveUnit = useCallback(
    (name: string) => {
      const next = { ...rosterRef.current };
      delete next[name];
      handleUpdateRoster(next);
      showToast(`Removed ${name} from cache.`, 'info');
    },
    [handleUpdateRoster, showToast],
  );

  const handleEditUnitFromUnitList = useCallback((unit: SavedUnit) => {
    setPendingEditUnit(unit);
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
      <Header
        importMode={importMode}
        onChangeImportMode={handleChangeImportMode}
        onCopyJson={() => void handleCopyJson()}
        onExportJson={handleExportJson}
        onClearCache={handleClearCache}
      />

      <ToastContainer toasts={toasts} />

      {importMode === 'view-status' ? (
        <ViewStatusWorkspace
          roster={roster}
          protagonistName={protagonistName}
          pendingEditUnit={pendingEditUnit}
          onConsumedPendingEditUnit={() => setPendingEditUnit(null)}
          onUpdateRoster={handleUpdateRoster}
          onRemoveUnit={handleRemoveUnit}
          showToast={showToast}
        />
      ) : (
        <UnitListWorkspace
          roster={roster}
          protagonistName={protagonistName}
          onChangeProtagonistName={handleChangeProtagonistName}
          onUpdateRoster={handleUpdateRoster}
          onEditUnitInSingleView={handleEditUnitFromUnitList}
          onRemoveUnit={handleRemoveUnit}
          showToast={showToast}
        />
      )}
    </>
  );
}
