# PixelSense

PixelSense is a local-first photo editing studio built for the CS 152 Programming Paradigms project at San José State University. It analyzes a photo, suggests conservative tone and color corrections, and lets you refine and export a full-resolution copy. Images are processed in the browser and are not uploaded.

## Run locally

Requirements: Node.js 22.18 or later in the 22.x series, or Node.js 24 or later.

```bash
git clone https://github.com/Yug-More/PixelSense.git
cd PixelSense
npm ci
npm start
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). Keep the terminal open while using the app; press Ctrl+C to stop it. `npm run dev` starts Vite with hot reload. `npm run build` creates a production build, and `npm run preview` serves that build.

## Editing workflow

1. Open, drop, or paste a JPEG or PNG, or use **Try sample**. New photos receive Smart Auto by default; **Enhance on open** can be turned off.
2. Choose an enhancement mode and strength, then apply Auto Enhance again at any time. Recommendations use the current photo’s own sampled pixels.
3. Refine exposure, contrast, highlights, shadows, saturation, vibrance, temperature, and tint. Use Before, After, or Split to compare against the untouched source.
4. Apply a built-in look or describe supported tone and color changes in the local editing assistant. Every accepted edit is undoable.
5. Export a full-resolution PNG or quality-adjustable JPEG. The export uses the same adjustment recipe as the preview. PNG retains transparency.

PixelSense also includes a luminance histogram, optional clipping overlay, measured before/after diagnostics, zoom and pan, per-photo reset controls, a five-stage pipeline inspector, undo/redo, browser-local saved looks, and portable JSON recipes. Recipe version 2 stores eight adjustment values; version 1 recipes with the original four values still import with the added controls set to neutral.

## Automatic enhancement

Auto Enhance is a deterministic set of image-processing rules, not machine learning. It samples a downscaled copy of the original photo and measures average and median luminance, 10th/90th luminance percentiles, dynamic range, clipping, saturation, and muted-pixel color cast. Transparent pixels are ignored. It estimates a midtone from the median and mean, then chooses bounded exposure, shadow, highlight, contrast, temperature, tint, and vibrance corrections. The strength control scales the recommendation from 0% to 100%.

The available adaptive modes are **Smart Auto**, **Portrait**, **Landscape**, **Low Light**, **Cinematic**, and **Natural**. Each starts from the image measurements and adjusts its correction priorities; none identifies faces, sky, foreground, or scene semantics. The status message describes the selected corrections and reports measured brightness and dynamic-range changes. Reapplying a mode replaces the recipe based on the original image rather than stacking on top of the last result.

No rule can restore detail that was clipped in the source or recover focus. Color-cast detection uses muted pixels as a heuristic, so intentional color grading can resemble an unwanted cast. Use Before/After and reduce the strength when needed.

## Natural-language editing

The editing assistant runs entirely in the browser using a deterministic phrase parser. Examples include:

- `Make this photo brighter and warmer`
- `Brighten the shadows and reduce the highlights`
- `Increase contrast slightly, reduce saturation a bit`
- `Remove the yellow tint`
- `Reset exposure` or `Undo the last edit`

Supported commands are limited to the exposed tone and color controls. Unknown or conflicting requests are rejected with a prompt instead of being guessed. It is a rules-based assistant, not a language model.

## How image rendering works

The original image and the adjustment recipe stay separate while editing. The browser renders a reduced preview for interactive work and applies the same ordered pixel pipeline to full-resolution export:

1. Exposure gain with a highlight-preserving taper.
2. Smooth luminance-weighted shadow and highlight adjustments.
3. Temperature and tint balance.
4. Contrast, saturation, and vibrance.
5. PNG or JPEG encoding at the source dimensions.

The preview and export do not include the clipping warning colors. Exported images omit source EXIF metadata and are subject to browser canvas memory limits. Supported inputs are JPEG and PNG; convert HEIC, HEIF, WebP, or AVIF first.

## Architecture

- `web/main.tsx` — React workspace, editing state, controls, history, saved looks, and export actions.
- `web/adjustments.ts` — analysis, adaptive recommendations, explanations, adjustment limits, and the pure shared pixel pipeline.
- `web/photo.ts` — local JPEG/PNG validation, decoding, preview pixels, and full-resolution export.
- `web/diagnostics.ts` — histogram and clipping calculations and preview overlay.
- `web/smart-tools.ts` — built-in recipes and deterministic natural-language instructions.
- `web/history.ts` — immutable undo/redo history with coalesced slider gestures.
- `web/recipes.ts` — versioned recipe validation and browser-local saved looks.
- `web/assets/alpine-lake.jpg` — bundled classroom demo photo.

The renderer composes independent transformations over an immutable recipe and pixel buffer. Analysis and recommendation functions are pure; Canvas, file selection, local storage, and downloads stay at the browser boundary. Typed-array loops keep the per-pixel path explicit and avoid intermediate arrays for each stage.

## Checks

```bash
npm test
npm run build
```

The production browser suite exercises import, invalid-file handling, adaptive enhancement, all eight manual controls, comparison, history, recipes, presets, PNG/JPEG export, image dimensions and pixels, and the narrow layout:

```bash
npm run test:browser
```

It uses `playwright-core` with Chromium. Install the bundled browser once with `npx playwright-core install chromium`, or set `CHROME_PATH` to an installed Chrome executable.

## Scope and limitations

- The web editor applies adjustments to the whole image. Luminance-weighted shadows and highlights are smooth tonal masks; there is no brush, region-selection UI, semantic segmentation, crop, rotation, batch library, or tone-curve editor.
- The edge-detail diagnostic is a simple sampled horizontal luminance-gradient estimate. It is not a focus score and PixelSense does not currently sharpen or denoise.
- Photos remain local to the browser session. Saved looks use browser storage; recipe JSON transfers settings only and contains no image.
- Very large photos depend on the browser’s available canvas memory. JPEG is lossy; PNG preserves alpha. Both export formats omit EXIF metadata.
- The original SwiftUI and PhotoKit prototype remains in `PixelSense/`, `PixelSenseTests/`, and `PixelSense.xcodeproj`. The browser edition is the active final-project deliverable; the iPhone Photos save-back flow still needs physical-device acceptance.

## Course project

CS 152 · Programming Paradigms · San José State University · Yug More and Tejas · Fall 2026 · Dr. Saptarshi Sengupta

See [the project plan](docs/PROJECT_PLAN.md), [architecture notes](docs/ARCHITECTURE.md), and [team handoff](docs/HANDOFF.md).
