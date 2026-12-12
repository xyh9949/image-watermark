# Image Watermark

English | [简体中文](README_CN.md)

Browser-based image tools for batch watermarking, image compression, format conversion, resizing, cropping, padding, and EXIF / metadata editing. Files are processed locally in the browser and are not uploaded to a server.

[Live demo](https://iw.vidocat.com/) · [Roadmap](ROADMAP.md) · [Report an issue](https://github.com/xyh9949/image-watermark/issues)

![GitHub stars](https://img.shields.io/github/stars/xyh9949/image-watermark?style=flat-square)
![License](https://img.shields.io/github/license/xyh9949/image-watermark?style=flat-square)
![Next.js](https://img.shields.io/badge/Next.js-16-black?style=flat-square&logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-5-blue?style=flat-square&logo=typescript)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-4-38B2AC?style=flat-square&logo=tailwind-css)

![Image Watermark preview](public/og-image.png)

## Why This Project

Most quick image tools require uploads, accounts, or server-side processing. Image Watermark is designed for privacy-sensitive workflows where the browser should do the work:

- No image upload for watermarking, compression, conversion, resizing, or metadata editing.
- No account, database, or server-side file storage.
- Batch workflows for repeated publishing tasks.
- Chinese and English routes for both users and search engines.
- SEO / GEO support with sitemap, canonical links, hreflang, FAQ content, and `llms.txt`.

## Tools

Paste a supported image with Ctrl+V or Cmd+V in any of the five tools. Text fields retain their normal paste and undo behavior.

Switching tools via the navigation bar keeps files, metadata drafts and completed results in the current tab's memory. Download results before refreshing, changing languages or closing the tab. Switching tools stops active compression, conversion and resizing jobs.

### Batch Watermark Tool

- Add text watermarks, image watermarks, or full-screen tiled watermarks.
- Animated sources are skipped with a warning instead of exporting a single frame.
- Use nine-position presets or custom placement.
- Tune opacity, rotation, size, stroke, shadow, and color.
- Preview the result before exporting.
- Check files to process just those images, or leave all unchecked to process the entire list. Batch numbering follows list order.
- Undo or redo up to 20 watermark edits, including logo changes, in the current session. Use Ctrl/Cmd+Z to undo and Ctrl/Cmd+Shift+Z to redo.

### Batch Compression Tool

- Compress JPEG, PNG, WebP, and GIF files in the browser.
- Append files and continue from the first unprocessed image. Partial downloads include completed results only.
- Smart mode keeps the existing high, balanced, and high-compression quality presets.
- Target size sets a maximum for each final file (1 KB = 1024 bytes). Choose a preset or enter a custom limit in KB. Files that miss the target are marked and excluded from downloads.
- Compare the original and output with the draggable divider. The 100% view aligns both images to the original pixel grid.
- Turn on Deep compression to try one extra pass on JPEG screenshots and product images with detected text. It can take longer and keeps the standard result when the extra pass does not qualify.
- Remove image metadata when needed.
- See original size, compressed size, saved space, and compression ratio.
- Download individual files or a ZIP archive.

JPEG and still WebP use MozJPEG and libwebp. OxiPNG optimizes PNG and APNG losslessly. GIF and animated WebP retain their frames and support optional metadata removal. Smart mode preserves dimensions. Target size tries a limited range of quality settings for still JPEG and WebP. It can also downscale still JPEG, WebP and PNG only when Allow resizing is enabled. Animations are never flattened to meet a limit.

### [Batch Image Converter](https://iw.vidocat.com/en/convert)

- Convert still images between JPG, PNG, WebP and AVIF. Import HEIC/HEIF photos and rasterize self-contained SVGs at a chosen width.
- Adjust lossy quality and the JPG background. PNG, WebP and AVIF support transparency. New files do not copy the original EXIF or GPS data.
- Download individual results or a ZIP. Limits: 50 MB per input, 32 megapixels and 16384 pixels per side. Animated images are not supported.

### [Batch Image Resizer](https://iw.vidocat.com/en/resize)

- Choose one of seven presets, set a bounding box, or scale by width, height, long edge, short edge or percentage.
- Fit keeps the full image within the bounds. Crop trims to an exact size or aspect ratio. Pad adds transparent or solid margins. Pick one of nine positions and preview each file before export.
- Enlargement is off by default. Small images keep their native size in Fit mode. Pad expands the canvas. Crops that require enlargement are flagged instead of silently upscaling.
- Supports the converter's still image formats, up to 50 MB per file, 16384 pixels per side and 32 megapixels for input and output. Uses Lanczos3 where possible and browser resampling for large images.
- Export JPG, PNG, WebP or AVIF without source metadata. Use a filename template such as `item-{index:03}-{name}`, then download individual files or a ZIP.

### EXIF / Metadata Tool

- View metadata from JPG, JPEG, PNG, and WebP files.
- Edit common fields such as title, description, keywords, author, copyright, camera, lens, date, comments, and GPS.
- Browse advanced EXIF, IPTC, XMP, ICC, PNG, WebP, File, System, and Composite tags.
- Clear all metadata, GPS metadata, or selected fields.
- Clearing GPS on one file keeps unrelated edits pending. Apply or discard conflicting drafts before clearing fields or starting a batch.
- Batch clear metadata and download results as ZIP. The editor re-reads the output and excludes files that fail removal checks.

File, System, ExifTool, and Composite fields are read-only. Other tags can be edited when supported by ExifTool and the target format; failed writes are reported in the UI. Clearing all metadata also removes orientation and color profiles, which may change how an image is displayed.

## Good Fit For

- Photographers who need to remove GPS data before publishing.
- Ecommerce teams preparing product images in batches.
- Bloggers and creators adding repeatable brand watermarks.
- Designers protecting draft assets before sharing.
- Developers who want a local-first image utility built with Next.js.

## Tech Stack

| Area | Technology |
| --- | --- |
| Framework | Next.js 16, React 19 |
| Language | TypeScript |
| Styling | Tailwind CSS 4 |
| Canvas | Fabric.js |
| Metadata engine | ExifTool via `@uswriting/exiftool` WASM |
| ZIP export | `fflate` |
| UI components and theme | Ant Design 6 |

## Getting Started

### Requirements

- Node.js 22.15+ for local verification. CI and Docker use Node.js 22.
- npm 10+ recommended.

### Local Development

```bash
git clone https://github.com/xyh9949/image-watermark.git
cd image-watermark
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Quality Check

```bash
npm run verify
npx playwright install chromium --only-shell
npm run test:browser
```

`verify` runs type checking, zero-warning linting, metadata regression tests, a production build, and HTML smoke checks for the localized routes. The metadata tests use local WASM and generated fixtures without uploading files.

### Production Build

```bash
npm run build
npm run start
```

### Docker

```bash
docker build -t image-watermark .
docker run -p 3000:3000 image-watermark
```

## Routes

| Route | Description |
| --- | --- |
| `/` | Chinese watermark tool |
| `/compress` | Chinese compression tool |
| `/convert` | Chinese image converter |
| `/resize` | Chinese batch image resizer, crop and padding tool |
| `/metadata` | Chinese EXIF / metadata tool |
| `/en` | English watermark tool |
| `/en/compress` | English compression tool |
| `/en/convert` | English image converter |
| `/en/resize` | English batch image resizer, crop and padding tool |
| `/en/metadata` | English EXIF / metadata tool |
| `/sitemap.xml` | Sitemap |
| `/llms.txt` | AI-readable project summary |

## Privacy Model

Image Watermark is a local-first web app. The image file is read by the browser and processed on the user's device. The app does not require a backend upload flow, user account, or database for the core tools.

Metadata editing uses a WebAssembly build of ExifTool loaded in the browser. Output files are generated as new downloads; original files are not overwritten.

## Project Scripts

```bash
npm run dev          # Start the development server
npm run build        # Build for production
npm run start        # Start the production server
npm run lint         # Run ESLint
npm run type-check   # Run TypeScript checks
npm run test:metadata # Run metadata regression tests with local WASM
npm run smoke:html   # Check static HTML metadata and localized pages
npm run verify       # Check types, lint, metadata, build and static HTML
npm run test:browser # Test real downloads from the production build (run after verify)
```

## Contributing

Issues and pull requests are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a PR.

Useful first contributions:

- Improve README examples or screenshots.
- Report metadata tags that fail on a specific file format.
- Add localized copy improvements.
- Improve accessibility and keyboard navigation.
- Help test large batch workflows.

## Security

Please do not open public issues for security-sensitive reports. See [SECURITY.md](SECURITY.md).

## License

MIT License. See [LICENSE](LICENSE).

See [compression codec licenses](public/compression-licenses.txt) and [conversion codec licenses](public/conversion-licenses.txt) for third-party notices.
