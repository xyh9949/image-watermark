# Image Watermark 图片工具

[English](README.md) | 简体中文

一个浏览器端本地处理的图片工具，支持批量加水印、批量压缩、格式转换、批量调整尺寸、裁剪、补边、EXIF / 元数据查看编辑与清除。图片在用户浏览器中处理，不上传服务器。

[在线体验](https://iw.vidocat.com/) · [路线图](ROADMAP.md) · [更新日志](CHANGELOG.md) · [反馈问题](https://github.com/xyh9949/image-watermark/issues)

![GitHub stars](https://img.shields.io/github/stars/xyh9949/image-watermark?style=flat-square)
![License](https://img.shields.io/github/license/xyh9949/image-watermark?style=flat-square)
![Next.js](https://img.shields.io/badge/Next.js-16-black?style=flat-square&logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-5-blue?style=flat-square&logo=typescript)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-4-38B2AC?style=flat-square&logo=tailwind-css)

![Image Watermark 预览](public/og-image.png)

## 为什么做这个项目

很多在线图片工具需要上传文件、注册账号，或者把图片交给服务器处理。Image Watermark 更适合隐私敏感和高频批处理场景：

- 水印、压缩、格式转换、调整尺寸、元数据编辑都在浏览器本地完成。
- 不需要账号、数据库或服务器端文件存储。
- 支持批量处理，适合重复发布流程。
- 已支持中文和英文路由。
- 已补充 SEO / GEO：sitemap、canonical、hreflang、FAQ 内容和 `llms.txt`。

## 界面与操作

- 桌面端采用文件列表、预览 / 结果、设置三栏布局，操作按钮固定在设置区底部。
- 手机端顺排显示预览和设置，点击“图片”展开文件列表，折叠时保留编辑状态。
- 中文 / 英文切换位于全局导航，切换后仍进入对应工具页。
- 通过导航切换同语言工具时，文件、元数据草稿和已完成的结果保留在当前标签页内存中，进行中的压缩、格式转换和尺寸调整会停止。刷新、切换语言或关闭标签页前，请先下载结果。
- 五个工具都支持用 Ctrl+V 或 Cmd+V 粘贴支持的图片。输入框内保留原生粘贴和撤销行为。
- 常用设置直接展示，旋转、描边、位置微调、导出设置和元数据高级字段按需展开。
- 水印画布和元数据 WASM 引擎按需加载；元数据读取或写回期间锁定编辑，避免输入被覆盖。

## 功能

### 批量水印工具

仅为静态图片添加水印。检测到动图会跳过并提示，避免将动画导出为单帧。

- 添加文字水印、图片水印和全屏平铺水印。
- 支持九宫格位置和自定义位置。
- 可调整透明度、旋转、大小、描边、阴影和颜色。
- 导出前实时预览效果。
- 勾选图片后只处理选中项，未勾选则处理全部。批量编号按文件列表顺序生成。
- 本次会话内可撤销、重做最近 20 步水印设置，包括更换 Logo。支持 Ctrl/Cmd+Z 撤销、Ctrl/Cmd+Shift+Z 重做。

### 批量压缩工具

- 在浏览器中压缩 JPEG、PNG、WebP 和 GIF。
- 追加图片后可从未处理的文件继续压缩。部分下载只包含已完成的结果。
- 默认智能压缩，支持高质量、均衡、高压缩三档质量预设。
- 指定大小可选 100 KB、200 KB、500 KB、1 MB 或自定义 KB。以每张成品为准，1 KB = 1024 字节；超限文件会标注原因，不会加入下载包。
- 支持滑动对比、适应窗口和 100% 查看。100% 以原图像素为基准，将缩小的成品对齐到原图。
- 可选开启“深度压缩”，对检测到文字的 JPEG 截图和商品图多试一次，可能增加耗时；候选未通过体积或画质检查时保留普通结果。
- 可按需移除图片元数据。
- 显示原始大小、压缩后大小、节省空间和压缩率。
- 支持单文件下载和 ZIP 打包下载。

JPEG 和静态 WebP 分别由 MozJPEG、libwebp 编码，PNG 和 APNG 由 OxiPNG 无损优化。GIF 和动态 WebP 保留原始帧，可按设置移除元数据。智能压缩保留原尺寸。指定大小时，JPEG 和静态 WebP 会在有限次数内搜索合适的画质；仅在开启“允许缩小分辨率”后，才会按需等比缩小静态 JPEG、WebP 和 PNG。动图不会为达标而转为单帧。

### 批量格式转换工具

- JPG、PNG、WebP、AVIF 静态图片互转，支持 HEIC/HEIF 照片和内嵌资源的 SVG 文件输入。
- 支持设置有损编码画质、JPG 背景色和 SVG 输出宽度。PNG、WebP 和 AVIF 支持透明背景。新文件不复制原图 EXIF 和定位信息。
- 单张最多 50 MB，转换尺寸每边最多 16384 像素，总计最多 3200 万像素。暂不支持动图。

### 批量调整尺寸、裁剪与补边

- 提供 7 个常用尺寸预设，也可指定宽高，或按宽度、高度、长边、短边、百分比等比缩放。
- 等比适应保留完整画面；裁剪可指定像素或比例；补边可选透明、白色或自定义颜色。支持九宫格定位，逐张预览构图和实际输出尺寸。
- 默认不放大小图。等比适应保留小图原尺寸，补边只扩展画布；裁剪需要放大时会提示，不会自动放大。
- 输入格式与格式转换工具一致，仅处理静态图片。单张最多 50 MB，原图与成品单边最多 16384 像素，总计最多 3200 万像素。优先使用 Lanczos3，超大图采用浏览器原生缩放。
- 支持导出 JPG、PNG、WebP 和 AVIF，不复制原图元数据。支持按模板命名、单张下载或打包 ZIP。

### EXIF / 元数据工具

- 查看 JPG、JPEG、PNG、WebP 图片元数据。
- 编辑标题、描述、关键词、作者、版权、相机、镜头、拍摄时间、评论和 GPS。
- 查看高级 EXIF、IPTC、XMP、ICC、PNG、WebP、File、System、Composite 标签。
- 支持清除全部元数据、清除 GPS、清除选中字段。
- 单张清除 GPS 会保留无关的编辑草稿。修改存在冲突或要批量清除时，请先应用或撤销待保存的修改。
- 清除后回读成品，校验失败的文件禁止下载，也不会放入批量 ZIP。

**编辑边界：** 展示 ExifTool 能识别的字段，但不保证所有信息都能修改。File、System、ExifTool、Composite 等系统或计算字段只读；其他标签受 ExifTool 和目标格式的写入能力限制，失败字段会显示错误。

**清除提醒：** 清除全部元数据也会移除方向信息和色彩配置，可能改变图片的显示效果。只需要隐藏位置时，优先使用“清除 GPS”。处理结果另存为新文件，不覆盖原图。

## 快速使用

### 添加水印

1. 打开[水印工具](https://iw.vidocat.com/)，上传一张或多张图片。
2. 选择文字、图片或全屏水印，调整内容、位置、尺寸和透明度。
3. 在预览区检查效果，使用预览工具栏导出当前图片，或在文件列表中勾选后批量导出。未勾选时“开始处理”会导出全部图片。

### 压缩图片

1. 打开[压缩工具](https://iw.vidocat.com/compress)，上传图片后选择智能压缩或指定每张图片的大小上限。
2. 按需开启“移除元数据”，然后开始压缩。
3. 点击结果缩略图或对比按钮，拖动分隔线检查细节，再单独下载或批量下载达标文件。

### 转换图片格式

1. 打开[格式转换](https://iw.vidocat.com/convert)，拖入图片，选择目标格式和输出设置。
2. 点击“开始转换”，查看结果后单独下载或打包下载。部分文件失败不影响其他图片。

### 调整图片尺寸

1. 打开[批量调整尺寸](https://iw.vidocat.com/resize)，拖入多张图片，选预设或输入目标尺寸。
2. 例如要统一成 800 × 800 的商品图，选“裁剪填满”可铺满画面，选“补边填满”能保留完整商品。用九宫格调整位置，切换图片检查效果。
3. 设置输出格式和文件名模板（如 `商品-{index:03}-{name}`），点击“开始处理”，完成后下载。

### 查看、编辑与清除元数据

1. 打开[元数据工具](https://iw.vidocat.com/metadata)，上传 JPG、PNG 或 WebP，等待引擎初始化和读取完成。
2. 从文件列表选择图片，通过搜索与分组查看标签，在右侧表单或高级表格中修改可编辑字段。
3. 点击“应用修改”，检查成功提示或字段错误，再下载当前文件。也可以清除全部、GPS 或选中字段；多图勾选后可批量清除并下载 ZIP。

## 适合谁

- 摄影师：发布前清除照片 GPS 和敏感拍摄信息。
- 电商团队：批量压缩商品图，减少页面体积。
- 博主 / 自媒体：批量添加品牌水印。
- 设计师：分享草稿前添加版权标识。
- 开发者：需要一个本地优先的开源图片处理工具。

## 技术栈

| 模块 | 技术 |
| --- | --- |
| 框架 | Next.js 16、React 19 |
| 语言 | TypeScript |
| 样式 | Tailwind CSS 4 |
| 画布 | Fabric.js |
| 元数据引擎 | 通过 `@uswriting/exiftool` 在浏览器运行 ExifTool WASM |
| ZIP 导出 | `fflate` |
| UI 组件与主题 | Ant Design 6，灰白底色与蓝色主操作 |

## 本地运行

### 环境要求

- 本地验证需要 Node.js 22.15+。CI 和 Docker 使用 Node.js 22。
- 推荐 npm 10+。

### 开发模式

```bash
git clone https://github.com/xyh9949/image-watermark.git
cd image-watermark
npm install
npm run dev
```

打开 [http://localhost:3000](http://localhost:3000)。

### 本地验证

```bash
npm run verify
npx playwright install chromium --only-shell
npm run test:browser
```

`verify` 会执行类型检查、零警告 lint、元数据回归测试、生产构建和 HTML smoke 检查。元数据测试使用本地 WASM 和测试图片，不上传文件。

### 生产构建

```bash
npm run build
npm run start
```

### Docker

```bash
docker build -t image-watermark .
docker run -p 3000:3000 image-watermark
```

## 路由

| 路由 | 说明 |
| --- | --- |
| `/` | 中文水印工具 |
| `/compress` | 中文压缩工具 |
| `/convert` | 中文图片格式转换工具 |
| `/resize` | 中文批量调整尺寸、裁剪与补边工具 |
| `/metadata` | 中文 EXIF / 元数据工具 |
| `/en` | 英文水印工具 |
| `/en/compress` | 英文压缩工具 |
| `/en/convert` | 英文图片格式转换工具 |
| `/en/resize` | 英文批量调整尺寸、裁剪与补边工具 |
| `/en/metadata` | 英文 EXIF / 元数据工具 |
| `/sitemap.xml` | 网站地图 |
| `/llms.txt` | 面向 AI 的项目摘要 |

## 隐私模型

Image Watermark 是本地优先的 Web 应用。图片文件由浏览器读取，并在用户设备上处理。核心工具不依赖服务器上传、用户账号或数据库。

元数据编辑通过浏览器端 WebAssembly 版本 ExifTool 完成。处理结果会生成新文件下载，不覆盖原始文件。

## 常用命令

```bash
npm run dev          # 启动开发服务器
npm run build        # 生产构建
npm run start        # 启动生产服务
npm run lint         # ESLint 检查
npm run type-check   # TypeScript 检查
npm run test:metadata # 使用本地 WASM 运行元数据回归测试
npm run smoke:html   # HTML 和 SEO smoke 检查
npm run verify       # 类型、lint、元数据、构建和静态 HTML 验证
npm run test:browser # 在 verify 后运行，检查浏览器实际下载的图片和 ZIP
```

## 参与贡献

欢迎提交 Issue 和 Pull Request。提交 PR 前请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)。

适合优先参与的方向：

- 补充 README 示例或截图。
- 反馈特定格式下无法写入的元数据标签。
- 优化中英文文案。
- 改善无障碍和键盘操作。
- 测试大批量图片处理流程。

## 安全问题

安全相关问题请不要直接公开发 Issue，详见 [SECURITY.md](SECURITY.md)。

## 开源许可

本项目采用 MIT 许可证，详见 [LICENSE](LICENSE)。

第三方编解码器的许可见 [压缩编码器许可](public/compression-licenses.txt) 和 [转换编解码器许可](public/conversion-licenses.txt)。
