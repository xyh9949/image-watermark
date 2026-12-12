# Changelog

## 1.9.0 - 2026-12-12

- Add a local batch resizer in Chinese and English with proportional scaling, pixel or ratio cropping and transparent or colored padding.
- Preview the output with nine placement anchors, size presets, aspect ratio locking and opt-in enlargement. Export named files individually or in a ZIP.

## 1.8.1 - 2026-12-12

- Keep files, drafts and completed outputs in memory when switching tools in the same language. Warn before clearing the session on a language change.
- Reject animated watermark sources instead of exporting a still frame. Show upload feedback on mobile and preserve literal filenames in batch templates.
- Resume compression after appending images. Distinguish partial downloads from complete batches and recognize images with missing or generic MIME types.
- Preserve unrelated drafts when clearing GPS, guard conflicting edits, write numeric EXIF orientation values and identify fields that failed to write.

## 1.8.0 - 2026-12-12

- Add a local batch image converter in Chinese and English with JPG, PNG, WebP and AVIF outputs, HEIC/HEIF input and scalable SVG rasterization.
- Support adjustable quality, JPG background color, transparent outputs, cancellation, retries and duplicate-safe ZIP downloads.

## 1.7.0 - 2026-12-12

- Add an optional per-image size limit, with 100 KB, 200 KB, 500 KB and 1 MB presets and custom KB values. Smart mode remains the default.
- Check final file sizes after metadata processing. Flag misses and exclude them from downloads. Only resize still images with explicit consent.
- Compare original and compressed images with an accessible draggable divider, fit and 100% views, dimensions and savings.

## 1.6.2 - 2026-12-12

- Process checked watermark files in list order, or the full list when nothing is checked.
- Add undo and redo for watermark settings, including logos, with up to 20 steps per session.
- Accept pasted images across all three tools without intercepting text-field paste.
- Reuse validated dimensions in the watermark upload queue and report progress during validation.

## 1.6.1 - 2026-12-12

- Restore the metadata Worker and default compression in production builds. Re-read cleared metadata before download and omit unverified files from ZIP archives.
- Keep same-name uploads, guard against stale previews and missing watermarks, and use identical sizing and rendering for single and batch exports.
- Discard obsolete compression results on removal or setting changes, isolate cancelled jobs, and build ZIP archives in chunks.
- Serve localized document languages, translate upload errors, and confirm language switches with local files.
- Update Next.js and ws, and test real Chromium downloads in CI.

## 1.6.0 - 2026-11-18

- Add optional deep compression for JPEG screenshots and product images with detected text. It tries one additional MozJPEG encode and compares overall and original-resolution text samples before using a smaller result.
- Keep the switch off by default and use the normal result when the candidate fails size, quality, or time checks.

## 1.5.0 - 2026-11-18

- Encode JPEG and still WebP with MozJPEG and libwebp in a local Web Worker. Optimize PNG/APNG losslessly with OxiPNG.
- Preserve GIF and animated WebP frames, format, and timing during optional metadata cleanup.
- Compare final output sizes and retain the original encoding when it is smaller. Preserve display-related metadata when stripping private tags from that encoding.

## 1.4.2 - 2026-10-15

- Keep drag-and-drop enabled over loaded watermark previews, compression results, and metadata tables in both languages.
- Append dropped files without replacing the active image, drafts, or existing results; retain validation and processing locks.
- Disable click-to-upload in loaded previews so canvas controls, result dialogs, downloads, and metadata inputs remain interactive.

## 1.4.1 - 2026-10-15

- Make the central empty upload area accept drag-and-drop files in all three tools and both languages, with hover and drag feedback.
- Share watermark file validation between the sidebar and central upload area, retaining local-only processing and single-batch handling.
- Keep file selection and toolbar shortcuts working without duplicate upload input IDs.
- Disable the persistent Turbopack build cache after detecting stale global CSS in a production rebuild.
- Add HTML smoke guards for the central upload areas, unique toolbar input IDs, and their referenced stylesheets.

## 1.4.0 - 2026-10-15

- Replace the green theme with a neutral gray-and-white workspace and blue primary actions, configured through Ant Design 6.
- Migrate navigation, buttons, inputs, sliders, switches, tabs, color pickers, uploads, metadata tables, collapsible sections, alerts, tags, progress indicators, and image preview dialogs to Ant Design.
- Extract initial component styles with the official Next.js registry and provide Chinese / English component locales.
- Respect reduced-motion preferences through Ant Design motion tokens instead of overriding popup animation lifecycles.
- Keep file processing local, retain all six tool routes and advanced settings, and preserve drafts when collapsing panels.
- Remove unused Radix UI components and dependencies, the old dropzone dependency, and manual fullscreen image drag event emulation.

## 1.3.3 - 2026-10-06

- Apply the approved light workspace design to watermark, compression, and metadata tools in Chinese and English.
- Combine tool navigation with the site header while keeping language selection in the global header.
- Use compact file rows, larger unframed previews, grouped settings, and persistent export controls.
- Keep preview and settings visible together on mobile, with an expandable file list that retains drafts.
- Move compression summaries into the result area and give metadata tables a responsive three-column layout.
- Add a visible option for the existing default adaptive watermark mode; align Chinese and English compression layouts.
- Lock metadata inputs while reading or writing so fresh edits cannot be overwritten by the refreshed draft.
- Retain local image processing, all six routes, existing advanced controls, and SEO content.

## 1.3.2 - 2026-10-06

- Share tool panels between desktop and mobile layouts, retaining edits when switching tabs and fixing mobile tab overflow.
- Load Fabric only when an image is selected or batch processing starts. Dispose editor and batch canvases when leaving the tool.
- Cache the ExifTool WASM asset with a content-hashed URL.
- Serialize ExifTool operations to prevent concurrent files from corrupting the shared runtime.
- Correct GPS coordinate parsing, hemisphere handling, negative altitudes, and invalid input validation. Clear GPS from both EXIF and XMP.
- Report metadata processing failures instead of silently offering an unverified compressed file. Show partial preservation warnings.
- Handle the expected ICC deletion warning when clearing all metadata. Explain orientation and color profile removal in the editor.
- Avoid restoring stale orientation and image dimensions after canvas compression.
- Keep same-name files in compression ZIP downloads; display size increases correctly and calculate the total compression ratio by bytes.
- Update Next.js, React, Fabric, fflate, and compatible transitive dependencies. Retain the previous Fabric positioning defaults.
- Add metadata regression coverage to `npm run verify` and monthly Dependabot checks.

Production dependencies passed `npm audit --omit=dev` on the release check. The development dependency chain through ESLint and `braces` still has advisories without a compatible upstream fix; do not downgrade Next.js tooling through `npm audit fix --force`.
