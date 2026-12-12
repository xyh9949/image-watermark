import { conversionCopy } from '../conversion/copy';

export const resizeCopy = {
  zh: {
    ...conversionCopy.zh,
    title: '批量调整尺寸', settings: '尺寸设置', start: '开始处理', running: '处理中', complete: '已处理',
    seoTitle: '批量调整图片尺寸、裁剪与补边 - 在线等比缩放图片',
    preset: '常用尺寸', custom: '自定义', presets: ['电商主图', '高清商品图', '详情页宽度', '方形图片', '竖版图片', '视频封面', '分享卡片'],
    sizing: '调整方式', box: '指定宽高', width: '宽度', height: '高度', long: '长边', short: '短边', percent: '百分比', ratio: '按比例裁剪',
    sizeModes: ['指定宽高', '按宽度', '按高度', '按长边', '按短边', '按百分比', '按比例裁剪'],
    mode: '适配方式', fit: '等比适应', crop: '裁剪填满', pad: '补边填满',
    lock: '锁定宽高比', unlock: '解除宽高比锁定', enlarge: '允许放大原图', limited: '原图未放大',
    anchor: '定位', anchors: ['左上', '顶部', '右上', '左侧', '居中', '右侧', '左下', '底部', '右下'],
    transparent: '透明补边', fill: '背景色', before: '原图', after: '效果', template: '文件名模板',
    noName: '请输入有效的文件名模板。', numericRatio: '宽高比', outputSize: '输出尺寸',
    errors: {
      ...conversionCopy.zh.errors,
      failed: '处理失败，请减小图片尺寸或尝试其他输出格式。',
      small: '原图尺寸不足。请允许放大原图或减小目标尺寸。',
      dimensions: '请输入正整数：单边最多 16384 像素，总计最多 3200 万像素，百分比最多 1000%。',
    },
    geo: {
      heading: '免费批量调整图片尺寸、裁剪与补边',
      paragraphs: ['在浏览器中按宽度、高度、长边、短边或百分比缩放图片。可按固定像素或比例裁剪，也可加白边、彩色边或透明边。文件保留在本机，不上传服务器。'],
      features: [
        { title: '批量等比缩放', description: '为电商主图、社交图片和视频封面选择常用尺寸，或自定义像素。' },
        { title: '九宫格裁剪', description: '选择保留画面的位置，预览每张图片的构图和输出尺寸。' },
        { title: '补边与批量导出', description: '保留画面内容并统一画布大小，支持 JPG、PNG、WebP 和 AVIF，结果可打包下载。' },
      ],
      faqHeading: '常见问题',
      faqs: [
        { question: '等比适应、裁剪和补边有什么区别？', answer: '等比适应把完整图片缩放到宽高上限内。裁剪填满会去掉超出部分，补边填满会保留整张图片。后两种按指定宽高输出。' },
        { question: '小图会被放大吗？', answer: '默认不放大。等比适应会保留小图原尺寸，补边会扩大画布。如果裁剪需要放大，请先允许放大原图。' },
        { question: '支持哪些文件？', answer: '可处理静态 JPG、PNG、WebP、AVIF、HEIC、HEIF 和自包含 SVG。单张最多 50 MB，原图和成品单边最多 16384 像素、总计最多 3200 万像素。输出不复制原图 EXIF。JPG 不支持透明度。' },
      ],
    },
  },
  en: {
    ...conversionCopy.en,
    title: 'Batch image resize', settings: 'Resize settings', start: 'Resize images', running: 'Processing', complete: 'Processed',
    seoTitle: 'Free batch image resizer - Resize, crop and pad images online',
    preset: 'Size preset', custom: 'Custom', presets: ['Product image', 'HD product', 'Detail page', 'Square', 'Portrait', 'Video cover', 'Link preview'],
    sizing: 'Resize by', box: 'Dimensions', width: 'Width', height: 'Height', long: 'Long edge', short: 'Short edge', percent: 'Percentage', ratio: 'Crop by ratio',
    sizeModes: ['Dimensions', 'Width', 'Height', 'Long edge', 'Short edge', 'Percentage', 'Crop by ratio'],
    mode: 'Fit mode', fit: 'Fit', crop: 'Crop', pad: 'Pad',
    lock: 'Lock aspect ratio', unlock: 'Unlock aspect ratio', enlarge: 'Allow enlargement', limited: 'No enlargement',
    anchor: 'Position', anchors: ['Top left', 'Top center', 'Top right', 'Middle left', 'Center', 'Middle right', 'Bottom left', 'Bottom center', 'Bottom right'],
    transparent: 'Transparent padding', fill: 'Background', before: 'Original', after: 'Preview', template: 'Filename template',
    noName: 'Enter a valid filename template.', numericRatio: 'Aspect ratio', outputSize: 'Output size',
    errors: {
      ...conversionCopy.en.errors,
      failed: 'Processing failed. Try a smaller size or another output format.',
      small: 'Image too small. Allow enlargement or reduce the target size.',
      dimensions: 'Use positive integers. Maximum: 16384 px per side, 32 megapixels in total, or 1000%.',
    },
    geo: {
      heading: 'Free batch image resizing, cropping and padding',
      paragraphs: ['Resize images by width, height, long edge, short edge or percentage. Crop by pixels or aspect ratio, or add white, colored or transparent padding. Images stay in your browser.'],
      features: [
        { title: 'Proportional resizing', description: 'Use presets for product photos, social posts and video covers or set your own dimensions.' },
        { title: 'Nine crop positions', description: 'Choose which part of the image to keep and preview the composition and output size for each file.' },
        { title: 'Padding and export', description: 'Keep the whole image on a fixed canvas. Export JPG, PNG, WebP or AVIF and download the batch as a ZIP.' },
      ],
      faqHeading: 'Image resize FAQ',
      faqs: [
        { question: 'How do Fit, Crop and Pad differ?', answer: 'Fit keeps the full image within the bounds. Crop fills the exact size by trimming the edges. Pad fills the exact size by adding space around the image.' },
        { question: 'Are small images enlarged?', answer: 'Not by default. Fit keeps smaller originals at their native size. Pad expands the canvas. Enable enlargement to crop to a larger size.' },
        { question: 'What can I resize?', answer: 'Use still JPG, PNG, WebP, AVIF, HEIC, HEIF or self-contained SVG files up to 50 MB each. Input and output are limited to 16384 pixels per side and 32 megapixels. Export does not copy EXIF. JPG does not support transparency.' },
      ],
    },
  },
} as const;
