interface GeneralSettingsCardProps {
  idPrefix: string;
  protagonistName: string;
  autoSaveVerified: boolean;
  strictRosterGuard: boolean;
  allowDuplicates: boolean;
  onChangeProtagonistName: (name: string) => void;
  onToggleAutoSaveVerified: (checked: boolean) => void;
  onToggleStrictRosterGuard: (checked: boolean) => void;
  onToggleAllowDuplicates: (checked: boolean) => void;
}

export function GeneralSettingsCard({
  idPrefix,
  protagonistName,
  autoSaveVerified,
  strictRosterGuard,
  allowDuplicates,
  onChangeProtagonistName,
  onToggleAutoSaveVerified,
  onToggleStrictRosterGuard,
  onToggleAllowDuplicates,
}: GeneralSettingsCardProps) {
  const inputId = `${idPrefix}-protagonist-input`;

  return (
    <div className="bg-[#102026] border border-[#243f49] rounded-xl px-4 py-3 flex flex-col gap-2.5 text-xs">
      <div className="flex flex-wrap items-center gap-2.5">
        <label
          htmlFor={inputId}
          className="font-semibold uppercase tracking-wider text-amber-300/90 text-[11px]"
        >
          Protagonist Name:
        </label>
        <input
          id={inputId}
          type="text"
          value={protagonistName}
          onChange={(e) => onChangeProtagonistName(e.target.value)}
          placeholder="e.g. Pikahu"
          className="w-40 bg-[#0a1418] border border-[#274550] focus:border-amber-400 focus:outline-none rounded-lg px-2.5 py-1 text-white font-medium"
        />
        <span className="text-[11px] text-slate-400">
          Allows your custom avatar name across scans &amp; tabs
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 border-t border-[#1e353e] text-slate-300">
        <label
          className="flex items-center gap-2 cursor-pointer select-none"
          title="Automatically saves verified entries to your local roster cache"
        >
          <input
            type="checkbox"
            checked={autoSaveVerified}
            onChange={(e) => onToggleAutoSaveVerified(e.target.checked)}
            className="accent-emerald-400 rounded"
          />
          <span className="text-emerald-300/90">Auto-save verified</span>
        </label>

        <label
          className="flex items-center gap-2 cursor-pointer select-none"
          title="Rejects garbled OCR names and classes from auto-saving or batch-saving unless they match KNOWN_CHARACTERS (or your Protagonist Name) and KNOWN_CLASSES"
        >
          <input
            type="checkbox"
            checked={strictRosterGuard}
            onChange={(e) => onToggleStrictRosterGuard(e.target.checked)}
            className="accent-sky-400 rounded"
          />
          <span className="text-sky-300/90">Strict known names &amp; classes</span>
        </label>

        <label
          className="flex items-center gap-2 cursor-pointer select-none"
          title="Records a new entry in the cached roster for the same character instead of overwriting, unless an exact identical entry already exists"
        >
          <input
            type="checkbox"
            checked={allowDuplicates}
            onChange={(e) => onToggleAllowDuplicates(e.target.checked)}
            className="accent-amber-400 rounded"
          />
          <span className="text-amber-200/90">Allow duplicate character entries</span>
        </label>
      </div>
    </div>
  );
}
