# Fire Emblem: Fortune’s Weave — Unit Stat Extractor & Roster Manager

I'm someone who loves min-maxing and Fire Emblem Fortune's Weave provides lots of opportunities to do so. However the in-game utilities are not really conducive to deep analysis and extracting in-game information into a spreadsheet was an arduous and repetitive task prone to user error, especially when rosters become large and the desire to record stats becomes more frequent.

So I vibe-coded a 100% client-side web application for extracting, validating, managing, comparing, and exporting unit stats from **Fire Emblem: Fortune’s Weave** screenshots or live capture feeds (capture card --> OBS).

Everything runs directly in the browser with no backend server required, with extracted rosters and save slots are stored locally in `localStorage`.

---

## Key Features

### Unit Stat Extractor
- **Two Extraction Modes:**
  - **Single Unit Mode:** Supports **View Status**, **Merge Causality**, and full-screen **Stats** screens with automatic screen-layout detection.
  - **Multi-Unit Mode:** Reads all 11 visible rows at once from the **Unit List** screen, automatically detecting and merging the **Status** (`Class`, `Lv`, `HP`) and **Basic Stats** (`Str`–`Cha`, `Rating`) tabs per character.
- **Flexible Input Methods:**
  - Paste screenshots directly with `Ctrl+V`, drag & drop, or browse local image files.
  - **Batch Image Processing:** Upload multiple screenshots at once, verify calibration on Image 1, and auto-process the entire queue with automatic review flagging for any mismatched rows.
  - **Live Screen Capture:** Stream directly from a capture card or OBS Windowed Projector with **Auto-capture** change detection and **Auto-save verified** options.
- **Accuracy & Validation Guardrails:**
  - Automatic **Rating Checksum Verification** (`Str + Mag + Spd + Dex + Def + Res + Lck + Cha === Rating`) with suspect-field highlighting and **1-click fix suggestions**.
  - **Boosted Stat (`▲`) Detection:** Automatically detects yellow boosted stats and supports manual toggles in the editor.
  - **Fuzzy Dictionary Snapping & Strict Guard:** Snaps character and class names to known Fortune’s Weave dictionaries (plus a custom **Protagonist’s Name**), with an optional **Strict known names & classes** filter and optional **Allow duplicate entries** mode.
  - Built-in **Viewport Auto-Detection / 2-Click Crop**, offset sliders, and **Custom Digit Template Bank** extraction.

### Save Slots & Saved Rosters (Save Slots... my Fire Emblem utility?!?!?)
- **25 Local Save Slots:** Save, overwrite, rename, load, copy, download, or delete rosters without clearing your saved library when resetting the active cache.
- **JSON Import:** Import previously downloaded roster JSON files (or raw copied JSON) directly into any save slot.

### View Roster (Tabular Comparison & Normalization)
- **Spreadsheet-Style Table:** Inspect single or **multiple rosters side by side** (combining the live **Cached Roster** and any of the 25 Save Slots) with a color-coded **Roster** column and fixed per-roster entry **Index**.
- **Class Stat Normalization:** Toggle **Normalize Stats** to subtract each unit’s class **Base Stat Modifiers** (`HP` and `Str`–`Cha`) and dynamically recalculate derived metrics:
  - `Total` = `HP + Str + Mag + Spd + Dex + Def + Res + Lck + Cha`
  - `Total/Lvl` = `Total / Level`
  - `Offense Phys` = `Str + Spd + 0.75 × Dex + 0.25 × Lck`
  - `Offense Mag` = `Mag + Spd + 0.5 × Dex + 0.5 × Lck`
  - `Defense` = `HP + Def + Res`
- **Sort, Search & Pin:** Sort by any column, search by unit/class/roster, and **pin** units to the top of the table for direct comparison (pinned units remain visible even while searching).

### Export Options
- **JSON Export / Copy:** Download or copy full structured roster JSON from the Cached Roster or any Save Slot. Reimport those JSONs into the site later at your leisure.
- **CSV Export (Excel & Google Sheets Ready):** Export RFC 4180 UTF-8 CSV files matching the **View Roster** column layout from the Cached Roster, any Save Slot, or the View Roster page (preserving active roster selection, pins, search filter, sort order, and raw vs. normalized values).

---

## Tech Stack & Image Recognition Optimizations

### Core Stack
- **Framework:** React 19 + TypeScript (~5.7)
- **Build Tool:** Vite 6 (`base: './'` for relative static deployment)
- **Styling:** Tailwind CSS v4 (`@tailwindcss/vite`)
- **OCR Engine:** Tesseract.js v5 (client-side WebAssembly OCR)
- **Storage & Routing:** Browser `localStorage` + hash routing (`#extractor`, `#saved-rosters`, `#view-roster`)
- **Deployment:** GitHub Actions → GitHub Pages (`.github/workflows/deploy.yml`)

### Image Recognition & Performance Optimizations
General-purpose OCR struggles with stylized serif game numbers and incurs high latency on full-table scans. This results in an unsatisfying experience with the app eroding user trust through capturing the wrong experience and feeling laggy when processing high volumes of information.

This app uses a hybrid computer-vision pipeline optimized specifically for Fortune’s Weave’s UI:

1. **Zero-Mean Normalized Cross-Correlation (ZNCC) Digit Matching:**
   - Rather than passing every stat box to Tesseract, numeric cells are segmented into individual glyph bounding boxes and matched via pre-normalized **ZNCC** against a bundled 0–9 glyph template bank (`src/templates/digits.json`).
   - Connected-component filtering rejects tiny border slivers and stray specks before matching, while top-2 candidate tracking enables automatic checksum-guided error recovery (e.g. resolving serif `5` vs `8` ambiguity).
   - Tesseract is reserved strictly as a fallback when a numeric cell cannot be confidently template-matched.
2. **Screen-Aware Preprocessing (`src/services/imagePrep.ts` & `src/services/unitListPrep.ts`):**
   - Inputs are normalized to `1920×1080` and cropped to tuned 16:9 ROIs (`src/data/rois.ts`, `src/data/unitListLayout.ts`), upscaled 3×, and binarized.
   - **Yellow Boost Handling:** Detects boosted stat numbers via RGB yellowness scoring and strips superscript `▲` glyphs prior to segmentation so triangles never merge with digits.
   - **Two-Pass Relative-Peak Name Filtering:** On the full-screen **Stats** layout, Pass 1 binarizes cleanly for crisp strokes and Pass 2 removes dimmer character epithet/title glyphs relative to the peak brightness of the name, preserving accuracy without requiring a high luminance cutoff.
3. **Off-Main-Thread Web Worker & Visual Caching (Multi-Unit Mode):**
   - `src/workers/unitListVision.worker.ts` runs frame diffing, tab detection, row cropping, superscript erasure, and ZNCC digit matching off the main UI thread using `OffscreenCanvas` and zero-copy `ImageBitmap` transfers.
   - During live scrolling, the worker caches visual fingerprints of character portraits and class sprites to skip re-running text OCR on overlapping rows already seen in the session.
   - Text recognition (`Name` and `Class`) runs on a warmed-up **2-worker Tesseract.js scheduler** combined with Levenshtein fuzzy matching against known game dictionaries (`src/data/dictionaries.ts`).

---

## Getting Started

### Prerequisites
- [Node.js](https://nodejs.org/) **v20+** (GitHub Actions workflow uses **Node 22**)
- `npm` (included with Node.js)

### Installation & Local Development

1. **Clone the repository:**
   ```bash
   git clone https://github.com/pika-hu/FEFWWebsite.git
   cd FEFWWebsite
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Start the development server:**
   ```bash
   npm run dev
   ```
   Open the local URL printed by Vite (typically `http://localhost:5173`).

### Production Build & Preview

```bash
# Type-check and compile the production bundle into ./dist
npm run build

# Locally preview the production build
npm run preview
```

### Deploying to GitHub Pages

The repository includes a GitHub Actions workflow at `.github/workflows/deploy.yml` that automatically builds and deploys `dist/` on every push to `main` or `master`:

1. In your GitHub repository, go to **Settings → Pages**.
2. Under **Build and deployment → Source**, select **GitHub Actions**.
3. Push to `main` (or trigger **Deploy to GitHub Pages** manually from the **Actions** tab).

---

## Project Structure

```text
src/
├── components/        # UI workspaces, table viewer, save-slot modal, help modal, KeepAliveView
├── data/              # 16:9 ROIs, Unit List grid layout, dictionaries, class base stat modifiers, help text
├── hooks/             # Toast notification hook
├── services/          # Image prep, ZNCC digit templates, Tesseract OCR, roster/slot stores, metrics, CSV export
├── templates/         # Bundled default 0–9 digit template bank (digits.json)
├── types/             # TypeScript interfaces for units, save slots, and batch queues
└── workers/           # Off-main-thread Web Worker for Unit List vision & template matching
```

---

## License

This project is licensed under the **MIT License** — see [LICENSE](LICENSE) for details.
