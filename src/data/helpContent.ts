export interface HelpItem {
  term: string;
  description: string;
}

export interface HelpSection {
  id: string;
  title: string;
  intro?: string;
  items: HelpItem[];
}

/**
 * Editable Help Guide content for the Unit Stat Extractor.
 * Update any titles, intro paragraphs, or bullet items below to customize the Help display.
 */
export const HELP_MODAL_TITLE = 'Unit Stat Extractor — Help & Guide';
export const HELP_MODAL_SUBTITLE =
  'Placeholder guide — edit src/data/helpContent.ts to customize this text.';

export const HELP_SECTIONS: readonly HelpSection[] = [
  {
    id: 'modes',
    title: 'Single Unit vs. Multi-Unit Modes',
    intro:
      'Choose the extraction mode that matches the in-game screen you are capturing (16:9 screenshots or capture-card feed).',
    items: [
      {
        term: 'Single Unit Mode',
        description:
          'Reads one character at a time from View Status, Merge Causality, or full-screen Stats screens. Layout detection automatically switches between View Status / Merge and Stats.',
      },
      {
        term: 'Multi-Unit Mode',
        description:
          'Reads up to 11 units per page from the Unit List menu. Scan both the Status tab (Class, Lv, HP) and Basic Stats tab (Str–Cha, Rating) to merge complete entries.',
      },
    ],
  },
  {
    id: 'input',
    title: 'Importing Screenshots & Live Capture',
    intro: 'Placeholder: Describe your recommended capture workflow here.',
    items: [
      {
        term: 'Single Screenshot',
        description:
          'Paste with Ctrl+V, drag & drop an image, or click the upload box to browse for a 16:9 screenshot.',
      },
      {
        term: 'Batch Upload',
        description:
          'Select or drop multiple screenshots at once. Verify alignment on Image 1, then click Run Batch to process the rest automatically. Any flagged entries can be clicked and reviewed.',
      },
      {
        term: 'Live Screen Capture & Auto-capture',
        description:
          'Share an OBS Windowed Projector or capture-card window. Enable Auto-capture to scan automatically as you switch characters or scroll through the Unit List.',
      },
    ],
  },
  {
    id: 'options',
    title: 'Checkbox Options & Settings',
    intro: 'These settings apply across both Single Unit and Multi-Unit modes.',
    items: [
      {
        term: 'Protagonist Name',
        description:
          'Enter your custom avatar name so the name matcher recognizes it alongside the built-in character dictionary.',
      },
      {
        term: 'Auto-save verified',
        description:
          'Automatically saves scanned units to your local Cached Roster when all checks pass (including the Rating = sum of 8 basic stats checksum).',
      },
      {
        term: 'Strict known names & classes',
        description:
          'Prevents auto-saving or batch-saving entries whose OCR name or class does not match the known character/class dictionaries (or your Protagonist Name). Uncheck if scanning custom or unlisted units.',
      },
      {
        term: 'Allow duplicate character entries',
        description:
          'When checked, saving a character with different stats creates a new entry (e.g. "Cai #2") instead of overwriting the existing one. Exact identical entries are still skipped.',
      },
    ],
  },
  {
    id: 'calibration',
    title: 'Calibration, Verification & Exporting',
    intro: 'Placeholder: Add troubleshooting tips or links to other site tools here.',
    items: [
      {
        term: 'Viewport & Offsets',
        description:
          'If your capture card adds black bars or window borders, use Auto-Detect Bars or 2-Click Set Viewport so the colored ROI boxes line up cleanly with the game UI.',
      },
      {
        term: 'Rating Checksum & Boosted Stats (▲)',
        description:
          'The tool checks that Str + Mag + Spd + Dex + Def + Res + Lck + Cha equals Rating. Yellow boosted stats (▲) are detected automatically on Stats and Unit List screens, or can be toggled manually.',
      },
      {
        term: 'Cached Roster & JSON Export',
        description:
          'Saved units are stored locally in your browser (localStorage). Use Copy JSON or Download JSON to export your roster, or Clear Cached Roster to start fresh.',
      },
    ],
  },
];
