import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { unzipSync } from 'fflate';
import { chromium } from 'playwright';
import sharp from 'sharp';

// 只用内存合成图片。默认检查本地生产构建，发布后可显式指定站点复测。
const host = '127.0.0.1';
let server;
async function startProduction() {
  const socket = createServer().listen(0, host);
  await once(socket, 'listening');
  const { port } = socket.address();
  socket.close();
  await once(socket, 'close');
  const baseURL = 'http://' + host + ':' + port;
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', host, '-p', String(port)],
    { stdio: 'inherit', windowsHide: true });
  for (let i = 0; i < 100 && server.exitCode === null; i++) {
    if (await fetch(baseURL).then(r => r.ok).catch(() => false)) return baseURL;
    await delay(200);
  }
  throw new Error('Production server did not start');
}

const image = (width, height, background) => sharp({ create: { width, height, channels: 3, background } });
const photo = {
  name: 'location.jpg', mimeType: 'image/jpeg',
  buffer: await image(740, 580, '#663377').withExif({
    IFD0: { Artist: 'SAMPLE_AUTHOR' },
    IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '22/1 32/1 0/1', GPSLongitudeRef: 'E', GPSLongitude: '114/1 3/1 0/1' },
  }).jpeg().toBuffer(),
};
const png = async (name, w, h, color) => ({ name, mimeType: 'image/png', buffer: await image(w, h, color).png().toBuffer() });
const small = await png('same.png', 640, 480, '#224488');

const button = (page, name) => page.getByRole('button', { name, exact: true });
const text = (page, label) => page.getByText(label, { exact: true }).first();
async function upload(page, path, files) {
  const response = await page.goto(path, { waitUntil: 'networkidle' });
  assert.equal(response.status(), 200);
  assert.equal(await page.locator('html').getAttribute('lang'), path.startsWith('/en') ? 'en' : 'zh-CN');
  await page.locator('#tool-upload-input').setInputFiles(files);
}
async function download(page, locator) {
  const [file] = await Promise.all([page.waitForEvent('download'), locator.click()]);
  return readFile(await file.path());
}

// 在浏览器内构造带文件的粘贴事件，不读写运行机器的系统剪贴板。
async function paste(page, file, target = 'body') {
  return page.evaluate(({ name, mimeType, base64, target }) => {
    const data = new DataTransfer();
    data.items.add(new File([Uint8Array.from(atob(base64), c => c.charCodeAt(0))], name, { type: mimeType }));
    data.setData('text/plain', 'clipboard text');
    const event = new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true });
    return !document.querySelector(target).dispatchEvent(event);
  }, { name: file.name, mimeType: file.mimeType, base64: file.buffer.toString('base64'), target });
}

async function selectionAndHistory(page) {
  await upload(page, '/en', [small, await png('second.png', 320, 200, '#724C10')]);
  await button(page, 'Start processing (2 images)').waitFor();
  const field = page.locator('#watermark-text');
  const original = await field.inputValue();
  const undo = button(page, 'Undo');
  const redo = button(page, 'Redo');
  assert.ok(await undo.isDisabled() && await redo.isDisabled());
  await field.fill('Test');
  await field.pressSequentially('123');
  assert.equal(await paste(page, small, '#watermark-text'), false);
  assert.equal(await field.evaluate(el => el.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'z', ctrlKey: true, cancelable: true, bubbles: true,
  }))), true, 'Keep native input history');
  await undo.click();
  assert.equal(await field.inputValue(), original);
  await redo.click();
  assert.equal(await field.inputValue(), 'Test123');
  await page.keyboard.press('Control+z');
  assert.equal(await field.inputValue(), original);
  await page.keyboard.press('Control+Shift+z');
  assert.equal(await field.inputValue(), 'Test123');
  await undo.click();

  // 反向勾选两张，核实只处理选中文件，且仍按列表顺序输出。
  assert.ok(await paste(page, await png('third.png', 100, 125, '#80472a')));
  await button(page, 'Start processing (3 images)').waitFor();
  await page.getByRole('checkbox', { name: 'third.png' }).check();
  const output = await download(page, button(page, 'Process selected (1 image)'));
  assert.equal((await sharp(output).metadata()).width, 100);
  await page.getByRole('checkbox', { name: 'second.png' }).check();
  const zip = unzipSync(await download(page, button(page, 'Process selected (2 images)')));
  assert.deepEqual(Object.keys(zip), ['watermarked-second.png', 'watermarked-third.png']);
  await page.getByRole('tab', { name: 'Image', exact: true }).click();
  assert.ok(await redo.isDisabled(), 'A new edit must discard the redo branch');
  await page.locator('#watermark-image-upload').setInputFiles(await png('logo.png', 60, 40, '#00c8ff'));
  await button(page, 'Remove image').click();
  await undo.click();
  await button(page, 'Remove image').waitFor();
  const withLogo = await download(page, button(page, 'Export image'));
  const rgb = await sharp(withLogo).removeAlpha().raw().toBuffer();
  assert.ok(rgb.some((value, index) => index % 3 === 1 && value > 120), 'Restored Logo must be visible');
  await redo.click();
  assert.ok(await field.isVisible());
  assert.ok(!(await page.evaluate(() => localStorage.getItem('watermark-config'))).includes('blob:'));
}

async function watermark(page) {
  await upload(page, '/en', [await png('same.png', 4032, 2266, '#552211'), small]);
  const single = button(page, 'Export image');
  const batch = button(page, 'Start processing (2 images)');
  await batch.waitFor();
  const output = await download(page, single);
  const files = Object.values(unzipSync(await download(page, batch)));
  assert.equal(files.length, 2);
  const pixels = data => sharp(data).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { data, info } = await pixels(output);
  assert.deepEqual([info.width, info.height], [4032, 2266]);
  assert.equal((await sharp(files[1]).metadata()).width, 640);
  // 检查整张底图透明度以及水印的像素范围，区分抗锯齿差异和真正的错图或位移。
  function inspect(buffer) {
    let changed = 0, mismatch = 0, largest = 0;
    let left = info.width, top = info.height, right = 0, bottom = 0;
    for (let i = 0; i < buffer.length; i += 4) {
      if (buffer[i + 3] !== 255) throw new Error('Unexpected transparent padding');
      if (buffer[i] !== 85) {
        changed++;
        const x = (i / 4) % info.width, y = Math.floor(i / 4 / info.width);
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
      const diff = Math.max(Math.abs(buffer[i] - data[i]), Math.abs(buffer[i + 1] - data[i + 1]), Math.abs(buffer[i + 2] - data[i + 2]));
      if (diff) mismatch++;
      largest = Math.max(largest, diff);
    }
    return { changed, left, top, right, bottom, mismatch, largest };
  }
  const original = inspect(data);
  assert.ok(original.changed > 0 && original.changed < info.width * info.height / 2, 'Missing watermark or wrong image');
  async function compare(file) {
    const decoded = await pixels(file);
    assert.deepEqual([decoded.info.width, decoded.info.height], [4032, 2266]);
    const result = inspect(decoded.data);
    // 同一浏览器重复绘制文字可能在个别边缘像素上相差一个色阶。
    assert.ok(result.largest <= 1 && result.mismatch <= original.changed * 0.001, JSON.stringify(result));
    for (const key of ['left', 'top', 'right', 'bottom']) assert.equal(result[key], original[key]);
  }
  await compare(files[0]);
  // 人为推迟第二张底图的解码，确保切换时不能以新文件名导出旧画布。
  await page.evaluate(() => {
    const proto = HTMLImageElement.prototype;
    const original = Object.getOwnPropertyDescriptor(proto, 'src');
    Object.defineProperty(proto, 'src', {
      ...original,
      set(value) {
        if (!String(value).startsWith('blob:')) return original.set.call(this, value);
        Object.defineProperty(proto, 'src', original);
        window.finishDecode = () => original.set.call(this, value);
      },
    });
  });
  const previews = page.locator('button.tool-file-preview');
  await previews.nth(1).click();
  await page.waitForFunction(() => !!window.finishDecode);
  assert.ok(await single.isDisabled());
  await previews.first().click();
  await page.evaluate(() => window.finishDecode());
  const selected = await download(page, single);
  await compare(selected);
  await page.getByRole('tab', { name: 'Image', exact: true }).click();
  assert.ok(await single.isDisabled() && await batch.isDisabled(), 'Missing logo must block export');
  await page.getByRole('tab', { name: 'Text', exact: true }).click();
  await button(page, 'Clear watermark').click();
  assert.ok(await single.isDisabled() && await batch.isDisabled(), 'Clear must also disable batch export');
  // 水印开关会随设置保存在浏览器中，验证重新启用后恢复单张与批量导出。
  await page.getByRole('switch', { name: 'Watermark settings' }).click();
  await page.locator('button[aria-label="Export image"]:enabled').waitFor();
  assert.ok(await batch.isEnabled());
  await page.locator('#tool-upload-input').setInputFiles({ ...small, name: 'bad.png', buffer: Buffer.from('invalid') });
  await page.getByText(/Cannot read image/).first().waitFor();
}

async function compression(page) {
  const webp = { name: 'test.webp', mimeType: 'image/webp', buffer: await image(300, 200, '#706586').webp().toBuffer() };
  await upload(page, '/en/compress', [photo, webp]);
  assert.ok(await paste(page, small));
  const start = button(page, 'Start compression (3 files)');
  await start.click();
  assert.equal(await paste(page, small), false, 'Busy compression must ignore paste');
  await page.getByRole('button', { name: /^Stop compression/ }).click();
  await start.click();
  const all = button(page, 'Download all');
  await all.waitFor();
  const rows = page.locator('.tool-result-row');
  assert.equal(await rows.count(), 3);
  await button(page, 'Remove image: same.png').click();
  assert.equal(await rows.count(), 2);
  const files = unzipSync(await download(page, all));
  assert.equal(Object.keys(files).length, 2);
  assert.ok(Object.keys(files).every(name => !name.includes('same')));
  const jpg = Object.entries(files).find(([name]) => name.endsWith('.jpg'));
  assert.ok(jpg && !Buffer.from(jpg[1]).includes('SAMPLE_AUTHOR'), 'Author leaked from compression');
  await page.getByRole('switch', { name: 'Deep compression' }).click();
  assert.equal(await rows.count(), 0);
  assert.ok(!await all.isVisible());
  return Buffer.from(jpg[1]);
}

// 固定种子产生细节丰富的图片，测试结果不依赖网络或用户文件。
async function targetSize(page) {
  const width = 640, height = 400;
  const raw = Buffer.alloc(width * height * 4);
  let seed = 73;
  for (let i = 0; i < raw.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const value = seed >>> 24;
    raw[i] = value;
    raw[i + 1] = 255 - value;
    raw[i + 2] = value >> 1;
    raw[i + 3] = i / 4 % width < 100 ? 0 : 255;
  }
  const data = { width, height, channels: 4 };
  const src = sharp(raw, { raw: data });
  const files = [
    { name: 'detail.jpg', mimeType: 'image/jpeg', buffer: await src.clone().jpeg({ quality: 98 }).toBuffer() },
    { name: 'alpha.png', mimeType: 'image/png', buffer: await src.clone().png().toBuffer() },
    { name: 'detail.webp', mimeType: 'image/webp', buffer: await src.clone().webp({ lossless: true }).toBuffer() },
    { name: 'motion.gif', mimeType: 'image/gif', buffer: await sharp(raw, {
      raw: { ...data, pageHeight: height / 2 },
    }).gif({ delay: [120, 240] }).toBuffer() },
    await png('tiny.png', 24, 24, '#112233'),
  ];
  assert.equal((await sharp(files[3].buffer, { animated: true }).metadata()).pages, 2);
  await upload(page, '/en/compress', files);
  const start = button(page, 'Start compression (5 files)');
  await text(page, 'Target size').click();
  const input = page.locator('#target-kb');
  await text(page, '100 KB').click();
  assert.equal(await input.inputValue(), '100');
  for (const value of ['', '0', '-1', '0.5', '102401', 'abc']) {
    await input.fill(value);
    assert.ok(await start.isDisabled(), 'Invalid limit accepted: ' + value);
  }
  await text(page, '1 MB').click();
  assert.equal(await input.inputValue(), '1024');
  await input.fill('4');
  await start.click();
  const ready = button(page, 'Download files within limit');
  await ready.waitFor();
  assert.equal(await page.locator('.tool-result-row').count(), 5);
  assert.equal(await page.getByText(/Above the limit at original dimensions/).count(), 3);
  assert.equal((await sharp(await download(page, ready)).metadata()).width, 24);

  await page.getByRole('switch', { name: 'Allow resizing' }).click();
  assert.equal(await page.locator('.tool-result-row').count(), 0);
  await start.click();
  const zip = unzipSync(await download(page, ready));
  assert.equal(Object.keys(zip).length, 4);
  assert.ok(!Object.keys(zip).some(name => name.endsWith('.gif')));
  await page.getByText(/preserving all frames/).first().waitFor();
  for (const [name, bytes] of Object.entries(zip)) {
    assert.ok(bytes.length <= 4096, name + ' exceeds 4 KB');
    const meta = await sharp(bytes).metadata();
    if (!name.endsWith('tiny.png')) {
      assert.ok(meta.width < width && Math.abs(meta.width - meta.height * width / height) <= 2);
    }
    if (name.endsWith('alpha.png')) assert.ok(meta.hasAlpha);
  }

  await button(page, 'Compare: detail.jpg').click();
  const divider = page.getByRole('slider', { name: 'Comparison divider' });
  await page.locator('.compare-frame [role="slider"]:not([aria-disabled="true"])').waitFor();
  await page.locator('.compare-frame img').first().evaluate(img => img.decode());
  await divider.focus();
  await divider.press('ArrowRight');
  assert.equal(await divider.getAttribute('aria-valuenow'), '51');
  await page.setViewportSize({ width: 375, height: 812 });
  await text(page, '100%').click();
  const scroll = page.locator('.compare-scroll');
  const left = await scroll.evaluate(el => el.scrollLeft);
  assert.ok(left > 0);
  const rect = await divider.boundingBox();
  const y = rect.y + rect.height / 2;
  await page.mouse.move(rect.x + rect.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(rect.x + rect.width / 2 + 65, y, { steps: 6 });
  await page.mouse.up();
  assert.ok(Number(await divider.getAttribute('aria-valuenow')) > 60);
  assert.equal(await scroll.evaluate(el => el.scrollLeft), left);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 375);
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.setViewportSize({ width: 1440, height: 960 });
  await text(page, 'Smart').click();
  assert.ok(await page.getByRole('switch', { name: 'Deep compression' }).isVisible());
  assert.equal(await page.locator('.tool-result-row').count(), 0);
}

async function metadata(page, compressed) {
  await upload(page, '/en/metadata', []);
  assert.ok(await paste(page, photo));
  await text(page, 'GPSLatitude').waitFor();
  assert.equal(await page.locator('#tool-files button[aria-pressed]').count(), 1);
  assert.ok(await page.evaluate(() => window.workerRead), 'Worker failed; fallback hid a regression');
  const save = button(page, 'Download current file');
  assert.ok(await save.isDisabled());
  // 引擎误报成功时，必须通过回读拦截带定位的原文件。
  await page.evaluate(() => { window.simulateNoop = true; });
  await button(page, 'Clear GPS').click();
  await text(page, 'Could not verify removal. Download blocked. Please retry.').waitFor();
  assert.ok(await save.isDisabled());
  await page.evaluate(() => { window.simulateNoop = false; });
  await button(page, 'Clear GPS').click();
  const clean = await download(page, save);
  await upload(page, '/en/metadata', { ...photo, buffer: clean });
  await text(page, 'Artist').waitFor();
  assert.equal(await text(page, 'GPSLatitude').count(), 0);
  await upload(page, '/en/metadata', { ...photo, buffer: compressed });
  await text(page, 'ImageWidth').waitFor();
  assert.equal(await text(page, 'GPSLatitude').count(), 0);
  assert.equal(await text(page, 'Artist').count(), 0);
  await upload(page, '/en/metadata', [photo, { ...photo, name: 'blocked.jpg' }]);
  await text(page, 'GPSLatitude').waitFor();
  await text(page, 'Batch processing').click();
  const archive = unzipSync(await download(page, button(page, 'Batch clear GPS')));
  assert.equal(Object.keys(archive).length, 1);
  assert.ok(Object.keys(archive)[0].includes('location'));
  await text(page, '1 file(s) failed to process').waitFor();
  await upload(page, '/en/metadata?no-worker', photo);
  await text(page, 'GPSLatitude').waitFor();
}

async function animatedWebp() {
  const animated = await sharp(Buffer.alloc(32 * 64 * 3, 200), { raw: { width: 32, height: 64, channels: 3, pageHeight: 32 } })
    .composite([{ input: await image(16, 16, '#1256ff').png().toBuffer(), top: 0, left: 0 }])
    .webp({ delay: [100, 200] }).toBuffer();
  assert.equal((await sharp(animated).metadata()).pages, 2);
  return animated;
}

async function resize(page) {
  // 三色条可区分左、中、右取景；补边还要验证透明度与纵向位置。
  const stripes = {
    name: 'color.png', mimeType: 'image/png',
    buffer: await image(300, 100, '#ee2222').composite([
      { input: await image(100, 100, '#22ee22').png().toBuffer(), left: 100, top: 0 },
      { input: await image(100, 100, '#2222ee').png().toBuffer(), left: 200, top: 0 },
    ]).png().toBuffer(),
  };
  const field = name => page.getByRole('spinbutton', { name, exact: true });
  const set = async (name, n) => {
    await field(name).fill(String(n));
    await field(name).blur();
  };
  const choose = async (label, value) => {
    await page.getByRole('combobox', { name: label, exact: true }).click();
    await page.locator('.ant-select-item-option-content:visible').filter({ hasText: value }).click();
  };
  const segment = name => page.locator('.ant-segmented').getByText(name, { exact: true }).click();
  const pixel = (buffer, left, top) => sharp(buffer).ensureAlpha().extract({ left, top, width: 1, height: 1 }).raw().toBuffer();
  const start = button(page, 'Resize images');
  const run = async (width, height) => {
    await start.click();
    const buffer = await download(page, button(page, 'Download image'));
    const meta = await sharp(buffer).metadata();
    assert.deepEqual([meta.width, meta.height], [width, height]);
    return buffer;
  };

  await upload(page, '/en/resize', stripes);
  assert.equal(await page.locator('.site-language').getAttribute('href'), '/resize');
  await page.locator('.resize-frame img').waitFor();
  await run(300, 100);
  await button(page, 'Lock aspect ratio').click();
  assert.equal(await button(page, 'Download image').count(), 1);
  await set('Width', 400);
  assert.equal(await field('Height').inputValue(), '400');
  await button(page, 'Unlock aspect ratio').click();
  await segment('Crop');
  await text(page, 'Image too small. Allow enlargement or reduce the target size.').waitFor();
  await set('Width', 16385);
  assert.ok(await start.isDisabled());
  await set('Width', 60);
  await set('Height', 60);
  await button(page, 'Middle right').click();
  const crop = await run(60, 60);
  assert.ok((await pixel(crop, 30, 30))[2] > 220);
  await segment('Original');
  await page.waitForFunction(() => document.querySelector('.resize-frame img')?.naturalWidth === 300);
  await segment('Preview');
  await page.waitForFunction(() => document.querySelector('.resize-frame img')?.naturalWidth === 60);
  await segment('Pad');
  await button(page, 'Bottom center').click();
  const pad = await run(60, 60);
  assert.equal((await pixel(pad, 30, 30))[3], 0);
  assert.ok((await pixel(pad, 30, 50))[1] > 220);
  await page.getByRole('switch', { name: 'Transparent padding' }).click();
  assert.deepEqual([...await pixel(await run(60, 60), 5, 5)], [255, 255, 255, 255]);
  await segment('Fit');
  await run(60, 20);
  await choose('Resize by', 'Crop by ratio');
  await segment('4:3');
  await run(133, 100);
  await choose('Resize by', 'Short edge');
  await set('Short edge', 30);
  await run(90, 30);
  await choose('Resize by', 'Percentage');
  await set('Percentage', 150);
  assert.ok(await start.isDisabled());
  await page.getByRole('switch', { name: 'Allow enlargement' }).click();
  await run(450, 150);

  // 批量按各自原始尺寸计算，改名不重编码，ZIP 内的同名文件不能覆盖。
  await segment('50%');
  await page.locator('#tool-upload-input').setInputFiles(await png('color.png', 80, 160, '#333333'));
  await start.click();
  const zip = button(page, 'Download ZIP (2)');
  const outputs = unzipSync(await download(page, zip));
  assert.deepEqual(Object.keys(outputs), ['resized-color.png', 'resized-color_2.png']);
  for (const [i, bytes] of Object.values(outputs).entries()) {
    const meta = await sharp(bytes).metadata();
    assert.deepEqual([meta.width, meta.height], i === 0 ? [150, 50] : [40, 80]);
  }
  await page.locator('#resize-template').fill('item-{index:03}');
  assert.deepEqual(Object.keys(unzipSync(await download(page, zip))), ['item-001.png', 'item-002.png']);

  // 同语言导航保留结果，不能把尺寸调整的队列带到格式转换页。
  const nav = page.locator('.tool-navigation');
  await nav.getByRole('link', { name: 'Convert', exact: true }).click();
  await page.waitForURL('**/en/convert');
  await button(page, 'Convert images').waitFor();
  assert.equal(await page.locator('.tool-file-row').count(), 0);
  await nav.getByRole('link', { name: 'Resize', exact: true }).click();
  await page.waitForURL('**/en/resize');
  await zip.waitFor();
  assert.equal(await page.locator('#resize-template').inputValue(), 'item-{index:03}');
}
async function conversion(page) {
  const svg = {
    name: 'sample.svg', mimeType: 'image/svg+xml',
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 60"><circle cx="50" cy="30" r="24" fill="red"/></svg>'),
  };
  // 固定的合成 HEIC 样本：48×32，RGB(210, 50, 20)，由 libheif 编码。
  const heic = {
    name: 'sample.heic', mimeType: 'image/heic',
    buffer: Buffer.from(await readFile(new URL('./fixtures/solid.heic.base64', import.meta.url), 'utf8'), 'base64'),
  };
  const pixel = (bytes, left, top) => sharp(bytes).extract({ left, top, width: 1, height: 1 }).raw().toBuffer();
  const format = value => page.locator('.ant-segmented').getByText(value, { exact: true }).click();
  const start = button(page, 'Convert images');
  const single = button(page, 'Download image');
  const zip = button(page, 'Download ZIP (2)');
  await upload(page, '/en/convert', [svg, heic]);
  assert.equal(await page.locator('.site-language').getAttribute('href'), '/convert');
  const width = page.locator('#svg-width');
  await width.fill('16385');
  assert.ok(await start.isDisabled());
  await width.fill('600');
  await page.locator('.ant-color-picker-trigger').click();
  await page.locator('.ant-color-picker-presets-color').last().click();
  await page.keyboard.press('Escape');
  await start.click();
  const jpgs = unzipSync(await download(page, zip));
  assert.deepEqual(Object.keys(jpgs), ['sample.jpg', 'sample_2.jpg']);
  const converted = await sharp(jpgs['sample.jpg']).metadata();
  assert.deepEqual([converted.format, converted.width, converted.height], ['jpeg', 600, 360]);
  const [r, g, b] = await pixel(jpgs['sample.jpg'], 0, 0);
  assert.ok(r < 35 && g > 100 && g < 140 && b > 240, 'JPG background color was not applied');
  assert.ok((await pixel(jpgs['sample.jpg'], 300, 180))[0] > 240, 'SVG center was not rasterized');
  const phone = await sharp(jpgs['sample_2.jpg']).metadata();
  assert.deepEqual([phone.format, phone.width, phone.height], ['jpeg', 48, 32]);
  const [red, green, blue] = await pixel(jpgs['sample_2.jpg'], 2, 2);
  assert.ok(red > 190 && green < 70 && blue < 40);

  // 逐次用导出文件作为下一轮输入，核对容器与像素，避免只改扩展名或导出空图。
  await format('PNG');
  assert.equal(await zip.count(), 0);
  await start.click();
  const png = await download(page, single);
  assert.equal((await sharp(png).metadata()).format, 'png');
  assert.deepEqual([...(await pixel(png, 300, 180))], [255, 0, 0, 255]);
  assert.equal((await pixel(png, 0, 0))[3], 0);
  let input = { name: 'roundtrip.png', mimeType: 'image/png', buffer: png };
  for (const [type, container] of [['WebP', 'webp'], ['AVIF', 'heif'], ['PNG', 'png']]) {
    await button(page, 'Clear').click();
    await page.locator('#tool-upload-input').setInputFiles(input);
    await format(type);
    await start.click();
    const buffer = await download(page, single);
    const meta = await sharp(buffer).metadata();
    assert.deepEqual([meta.format, meta.width, meta.height, meta.hasAlpha], [container, 600, 360, true]);
    assert.equal((await pixel(buffer, 0, 0))[3], 0);
    assert.ok((await pixel(buffer, 300, 180))[0] > 235);
    input = { name: 'roundtrip.' + type.toLowerCase(), mimeType: 'image/' + type.toLowerCase(), buffer };
  }
  await button(page, 'Clear').click();
  const animated = await animatedWebp();
  await page.locator('#tool-upload-input').setInputFiles([
    { name: 'animated.webp', mimeType: 'image/webp', buffer: animated },
    { name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('invalid') },
  ]);
  await paste(page, photo);
  await start.click();
  const successful = await sharp(await download(page, single)).metadata();
  assert.deepEqual([successful.format, successful.width, successful.exif], ['png', 740, undefined]);
  assert.equal(await page.locator('.tool-action-bar [aria-live]').innerText(), 'Converted 1 / 3 · Failed 2');
  await text(page, 'animated.webp').click();
  await text(page, 'Animated files are not supported. Choose a still image.').waitFor();
  await button(page, 'Clear').click();
  await page.locator('#tool-upload-input').setInputFiles({
    ...svg, buffer: Buffer.from(svg.buffer.toString().replace('</svg>', '<animate attributeName="x" dur="1s" values="0;10"/></svg>')),
  });
  await start.click();
  await text(page, 'Animated files are not supported. Choose a still image.').waitFor();
  assert.equal(await single.count(), 0);
  await page.setViewportSize({ width: 320, height: 800 });
  assert.equal(await page.locator('.tool-navigation a').count(), 5);
  assert.ok(await page.locator('.tool-navigation .ant-menu-item').evaluateAll(items => items.every(item =>
    item.scrollWidth <= item.clientWidth && item.querySelector('a').offsetWidth <= item.clientWidth)));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
}

async function sessionAndDrafts(page) {
  await page.setViewportSize({ width: 1440, height: 960 });
  async function switchTo(name, path) {
    await page.locator('.tool-navigation').getByRole('link', { name, exact: true }).click();
    await page.waitForURL('**/en/' + path);
    await page.locator('.tool-workspace').waitFor();
  }
  await upload(page, '/en/metadata', photo);
  await text(page, 'GPSLatitude').waitFor();
  const title = page.locator('.tool-control-body').getByLabel('Title', { exact: true });
  const artist = page.getByLabel('IFD0:Artist', { exact: true });
  await title.fill('Unapplied title');
  await artist.fill('New author');
  await switchTo('Compress', 'compress');
  // 即使当前页为空，切换语言也必须保护其他工具中尚未下载的结果和草稿。
  await page.locator('.site-language').click();
  await page.getByRole('dialog').waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.locator('#tool-upload-input').setInputFiles([photo, small]);
  await button(page, 'Start compression (2 files)').click();
  const all = button(page, 'Download all');
  await all.waitFor();
  await switchTo('Convert', 'convert');
  await page.locator('#tool-upload-input').setInputFiles(small);
  await page.locator('.ant-segmented').getByText('WebP', { exact: true }).click();
  await button(page, 'Convert images').click();
  await button(page, 'Download image').waitFor();
  await switchTo('Compress', 'compress');
  await all.waitFor();
  // MIME 不明确时允许导入，仍要走解码校验，不能把未处理文件计入“下载全部”。
  await page.locator('#tool-upload-input').setInputFiles({ ...photo, name: 'third.jpg', mimeType: 'application/octet-stream' });
  await button(page, 'Download completed (2/3)').waitFor();
  assert.equal(await all.count(), 0);
  await button(page, 'Continue compression (1 left)').click();
  const zip = unzipSync(await download(page, all));
  assert.deepEqual(Object.keys(zip), ['01_location.jpg', '02_same.png', '03_third.jpg']);
  assert.equal((await sharp(zip['03_third.jpg']).metadata()).format, 'jpeg');
  await switchTo('Convert', 'convert');
  const converted = await download(page, button(page, 'Download image'));
  assert.equal((await sharp(converted).metadata()).format, 'webp');

  await switchTo('Metadata', 'metadata');
  assert.equal(await title.inputValue(), 'Unapplied title');
  await button(page, 'Clear all metadata').click();
  await text(page, 'Apply or discard pending changes to location.jpg before clearing metadata.').waitFor();
  assert.equal(await title.inputValue(), 'Unapplied title');
  await button(page, 'Clear GPS').click();
  await text(page, 'GPS removed. Apply the remaining draft edits before downloading.').waitFor();
  assert.equal(await text(page, 'GPSLatitude').count(), 0);
  assert.equal(await title.inputValue(), 'Unapplied title');
  assert.equal(await artist.inputValue(), 'New author');
  const save = button(page, 'Download current file');
  assert.ok(await save.isDisabled());
  await text(page, 'Capture details').click();
  await page.locator('#metadata-orientation').click();
  await text(page, '6 · 90° clockwise').click();
  await button(page, 'Apply changes').click();
  const changed = await download(page, save);
  assert.equal((await sharp(changed).metadata()).orientation, 6);
  assert.ok(changed.includes('Unapplied title') && changed.includes('New author'));
  await page.getByLabel('IFD0:Orientation', { exact: true }).fill('3');
  await button(page, 'Apply changes').click();
  assert.equal((await sharp(await download(page, save)).metadata()).orientation, 3);

  // 模拟普通表单键名与回读的分组键名不一致，含文件中尚不存在的标签。
  await page.evaluate(() => { window.partialWrite = true; });
  const author = page.locator('.tool-control-body').getByLabel('Author', { exact: true });
  await author.fill('Not written');
  await button(page, 'Apply changes').click();
  await text(page, 'Some fields were not written: Artist, LensModel').waitFor();
  assert.equal(await author.getAttribute('aria-invalid'), 'true');
  assert.equal(await artist.getAttribute('aria-invalid'), 'true');
  assert.equal(await author.inputValue(), 'New author');
}

async function watermarkGuards(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await upload(page, '/en', []);
  const input = page.locator('.upload-empty input[type=file]').first();
  await input.setInputFiles(await png('tiny.png', 8, 8, '#224488'));
  await page.locator('.tool-status').getByText(/tiny\.png.*10 and 8000/).waitFor();
  assert.ok(!await page.locator('#tool-files').isVisible());
  await input.setInputFiles({ name: 'motion.webp', mimeType: 'image/webp', buffer: await animatedWebp() });
  await page.locator('.tool-status').getByText(/motion\.webp.*Animated image skipped/).waitFor();
  assert.equal(await button(page, 'Export image').count(), 0);
  await page.setViewportSize({ width: 1440, height: 960 });
  await input.setInputFiles([small, { ...small, name: 'two-{index}-$&.png' }]);
  const batch = await download(page, button(page, 'Start processing (2 images)'));
  assert.deepEqual(Object.keys(unzipSync(batch)), ['watermarked-same.png', 'watermarked-two-{index}-$&.png']);
}

async function mobile(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await upload(page, '/', await png('icon.png', 48, 48, '#3962c1'));
  const single = button(page, '导出图片');
  await single.waitFor();
  await page.locator('.site-language').click();
  await page.getByRole('dialog').waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.equal((await sharp(await download(page, single)).metadata()).width, 48);
  await upload(page, '/compress', photo);
  await button(page, '开始压缩 (1 个文件)').click();
  const output = await download(page, button(page, '下载全部'));
  assert.equal((await sharp(output).metadata()).width, 740);
  await upload(page, '/convert', small);
  assert.equal(await page.locator('.site-language').getAttribute('href'), '/en/convert');
  await button(page, '开始转换').click();
  assert.equal((await sharp(await download(page, button(page, '下载图片'))).metadata()).format, 'jpeg');
  await upload(page, '/resize', small);
  assert.equal(await page.locator('.site-language').getAttribute('href'), '/en/resize');
  await button(page, '开始处理').click();
  const resized = await sharp(await download(page, button(page, '下载图片'))).metadata();
  assert.deepEqual([resized.format, resized.width, resized.height], ['png', 640, 480]);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  await upload(page, '/metadata', photo);
  await text(page, 'GPSLatitude').waitFor();
  await button(page, '清除全部元数据').click();
  const clean = await download(page, button(page, '下载当前文件'));
  assert.equal((await sharp(clean).metadata()).exif, undefined);
}

let browser;
try {
  const baseURL = process.env.TEST_BASE_URL || await startProduction();
  const useChrome = process.platform === 'win32' && existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe');
  const channel = process.env.PLAYWRIGHT_CHANNEL || (useChrome ? 'chrome' : undefined);
  browser = await chromium.launch({ channel });
  const page = await browser.newPage({ baseURL, viewport: { width: 1440, height: 960 } });
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    if (location.search === '?no-worker') {
      window.Worker = undefined;
      return;
    }
    window.Worker = class extends Worker {
      postMessage(request, options) {
        if (request.action === 'writeMetadataEntries' && window.partialWrite) {
          const failedTags = ['Artist', 'LensModel'].map(key => ({ key, error: 'Simulated failure' }));
          const result = { success: true, file: request.file, failedTags };
          this.dispatchEvent(new MessageEvent('message', { data: { id: request.id, ok: true, data: result } }));
          return;
        }
        if (request.action === 'readMetadata') {
          const observe = ({ data }) => {
            if (data.id !== request.id) return;
            if (data.ok && Array.isArray(data.data)) window.workerRead = true;
            this.removeEventListener('message', observe);
          };
          this.addEventListener('message', observe);
        }
        if (request.action === 'clearGps' && (window.simulateNoop || request.file.name === 'blocked.jpg')) {
          const result = { success: true, file: request.file, failedTags: [] };
          this.dispatchEvent(new MessageEvent('message', { data: { id: request.id, ok: true, data: result } }));
          return;
        }
        super.postMessage(request, options);
      }
    };
  });
  try {
    await watermark(page);
    console.log('Watermark: pixels, duplicate names, ZIP, delayed decode, missing logo and clear passed');
    await selectionAndHistory(page);
    console.log('Selection, paste, history shortcuts and logo recovery passed');
    const compressed = await compression(page);
    console.log('Compression: restart, JPEG/PNG/WebP, deletion, ZIP and settings passed');
    await targetSize(page);
    console.log('Target size: byte limits, resizing, transparency, animation protection, ZIP and slider passed');
    await metadata(page, compressed);
    console.log('Metadata: Worker, GPS removal, re-upload, partial ZIP and fallback passed');
    await resize(page);
    console.log('Resize: actual dimensions, crop anchors, padding pixels, ratio, enlargement, template and ZIP passed');
    await conversion(page);
    console.log('Conversion: SVG pixels, HEIC, JPG background, alpha round trips, mixed batch, ZIP and navigation passed');
    await sessionAndDrafts(page);
    console.log('Sessions: retained queues, generic MIME, ZIP coverage, drafts, EXIF orientation and write errors passed');
    await watermarkGuards(page);
    console.log('Watermark: mobile validation, animation protection and literal filenames passed');
    await mobile(page);
    console.log('Mobile: Chinese language prompt, small icon, compression, conversion, resize and metadata removal passed');
    assert.deepEqual(errors, []);
  } catch (error) {
    console.error(error, errors, (await page.locator('body').innerText()).slice(0, 500));
    throw error;
  }
} finally {
  await browser?.close();
  if (server && server.exitCode === null) {
    const exited = once(server, 'exit');
    server.kill();
    await exited;
  }
}
