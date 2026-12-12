// 水印配置状态管理

import { create } from 'zustand';
import { devtools, persist } from 'zustand/middleware';
import {
  WatermarkConfig,
  WatermarkType,
  ScaleMode,
  WatermarkPosition,
  TextWatermarkStyle,
  ImageWatermarkStyle,
  FullscreenWatermarkStyle,
  AdaptiveConfig,
  PositionConfig,
  PositionMode,
  ProportionData,
} from '../../types';
import { safeUUID } from '@/lib/utils';
import {
  calculateProportions,
  createDefaultProportions,
} from '../canvas/proportionUtils';

// 20 次撤销需要保留当前状态和此前的 20 个快照。
const MAX_HISTORY_LENGTH = 21;

// 默认文字水印样式
const defaultTextStyle: TextWatermarkStyle = {
  content: '水印文字',
  fontFamily: 'Arial',
  fontSize: 24,
  fontWeight: 'normal',
  color: '#000000',
  opacity: 0.5,
  rotation: 0,
  stroke: { color: '#ffffff', width: 2, widthRatio: 0.06 },
};

// 默认图片水印样式
const defaultImageStyle: ImageWatermarkStyle = {
  imageUrl: '',
  width: 100,
  height: 100,
  scale: 1.0,
  opacity: 0.8,
  rotation: 0,
  blendMode: 'normal',
  maintainAspectRatio: true,
};

// 默认全屏水印样式
const defaultFullscreenStyle: FullscreenWatermarkStyle = {
  mode: 'text',
  content: '水印',
  fontFamily: 'Arial',
  fontSize: 48,
  color: '#000000',
  imageUrl: '',
  imageScale: 1.0,
  imageOriginalWidth: 100,
  imageOriginalHeight: 100,
  opacity: 0.1,
  rotation: -45,
  tileSpacing: 200,
  tileDensity: 0.5,
  diagonalMode: true,
};

// 默认自适应配置
const defaultAdaptiveConfig: AdaptiveConfig = {
  enableAutoScale: true,
  minSize: 12,
  maxSize: 200,
  scaleRatio: 0.05,
  marginRatio: 0.03,
  baseOn: 'width',
};

// 默认位置配置
const defaultPositionConfig: PositionConfig = {
  mode: 'pixel',
  position: 'bottom-right',
  x: 0,
  y: 0,
  marginX: 20,
  marginY: 20,
  marginPercent: 5,
  offsetX: 0,
  offsetY: 0,
  proportions: createDefaultProportions(),
};

const getNow = () => (typeof window !== 'undefined' ? new Date() : new Date(0));

// 默认水印配置
const createDefaultWatermarkConfig = (): WatermarkConfig => ({
  id: safeUUID(),
  type: 'text',
  scaleMode: 'adaptive',
  position: { ...defaultPositionConfig },
  adaptive: { ...defaultAdaptiveConfig },
  textStyle: { ...defaultTextStyle },
  imageStyle: { ...defaultImageStyle },
  fullscreenStyle: { ...defaultFullscreenStyle },
  enabled: true,
  createdAt: getNow(),
  updatedAt: getNow(),
});

/**
 * 持久化到 localStorage 前清理临时 Blob URL 和大体积 Data URL，
 * 避免刷新后加载失效 URL 或超出 5MB 存储配额。
 */
function sanitizeConfigForPersistence(config: WatermarkConfig): WatermarkConfig {
  return {
    ...config,
    type: config.type === 'image' ? 'text' : config.type,
    imageStyle: config.imageStyle
      ? { ...config.imageStyle, imageUrl: '', sourceFile: undefined }
      : undefined,
    fullscreenStyle: config.fullscreenStyle
      ? {
          ...config.fullscreenStyle,
          imageUrl: '',
          mode: config.fullscreenStyle.mode === 'image' ? 'text' : config.fullscreenStyle.mode,
        }
      : undefined,
  };
}

/**
 * 统一记录状态快照，保证撤销/重做索引一致且有上限约束。
 */
function commitConfigChange(
  state: WatermarkState,
  nextConfig: WatermarkConfig,
  section?: string,
  updates?: object,
) {
  // 连续输入和滑块拖动合并；模式切换、上传、移除以及撤销后的新分支始终独立。
  const entries = Object.entries(updates ?? {});
  const [field, value] = entries[0] ?? [];
  const mergeKey = entries.length === 1 && (typeof value === 'number' || ['content', 'color', 'stroke'].includes(field))
    ? `${section}.${field}` : undefined;
  const merge = mergeKey && state.lastEdit === mergeKey &&
    state.historyIndex === state.history.length - 1 &&
    nextConfig.updatedAt.getTime() - state.currentConfig.updatedAt.getTime() < 650;
  const baseHistory = state.history.slice(0, state.historyIndex + (merge ? 0 : 1));
  const appended = [...baseHistory, nextConfig];
  const trimmed =
    appended.length > MAX_HISTORY_LENGTH
      ? appended.slice(appended.length - MAX_HISTORY_LENGTH)
      : appended;

  return {
    currentConfig: nextConfig,
    history: trimmed,
    lastEdit: mergeKey,
    historyIndex: trimmed.length - 1,
    isDirty: true,
  };
}

// 水印状态接口
export interface WatermarkState {
  // 当前水印配置
  currentConfig: WatermarkConfig;

  // 历史配置（用于撤销/重做）
  history: WatermarkConfig[];
  historyIndex: number;
  lastEdit?: string;

  // UI状态
  isPreviewMode: boolean;
  isDirty: boolean;

  // 操作方法
  updateConfig: (updates: Partial<WatermarkConfig>) => void;
  updateTextStyle: (updates: Partial<TextWatermarkStyle>) => void;
  updateImageStyle: (updates: Partial<ImageWatermarkStyle>) => void;
  updateFullscreenStyle: (updates: Partial<FullscreenWatermarkStyle>) => void;
  updatePosition: (updates: Partial<PositionConfig>) => void;
  updateAdaptive: (updates: Partial<AdaptiveConfig>) => void;

  setWatermarkType: (type: WatermarkType) => void;
  setScaleMode: (mode: ScaleMode) => void;
  setPosition: (position: WatermarkPosition) => void;

  // 历史操作
  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;

  // 配置管理
  resetConfig: () => void;
  loadConfig: (config: WatermarkConfig) => void;
  duplicateConfig: () => WatermarkConfig;

  // 预览模式
  togglePreview: () => void;
  setPreviewMode: (enabled: boolean) => void;

  // 工具方法
  markDirty: () => void;
  markClean: () => void;

  // 比例模式相关方法
  togglePositionMode: () => void;
  setPositionMode: (mode: PositionMode) => void;
  calculateAndSaveProportions: (canvasWidth: number, canvasHeight: number, watermarkWidth: number, watermarkHeight: number) => void;
  updateProportions: (proportions: Partial<ProportionData>) => void;
}

const initialConfig = createDefaultWatermarkConfig();

// 创建水印状态管理
export const useWatermarkStore = create<WatermarkState>()(
  devtools(
    persist(
      (set, get) => ({
        // 初始状态
        currentConfig: initialConfig,
        history: [initialConfig],
        historyIndex: 0,
        isPreviewMode: false,
        isDirty: false,

        // 更新配置
        updateConfig: (updates) => {
          set((state) =>
            commitConfigChange(state, {
              ...state.currentConfig,
              ...updates,
              updatedAt: getNow(),
            })
          );
        },

        // 更新文字样式
        updateTextStyle: (updates) => {
          set((state) =>
            commitConfigChange(state, {
              ...state.currentConfig,
              textStyle: {
                ...defaultTextStyle,
                ...state.currentConfig.textStyle,
                ...updates,
              },
              updatedAt: getNow(),
            }, 'textStyle', updates)
          );
        },

        // 更新图片样式
        updateImageStyle: (updates) => {
          set((state) =>
            commitConfigChange(state, {
              ...state.currentConfig,
              imageStyle: {
                ...defaultImageStyle,
                ...state.currentConfig.imageStyle,
                ...updates,
              },
              updatedAt: getNow(),
            }, 'imageStyle', updates)
          );
        },

        // 更新全屏样式
        updateFullscreenStyle: (updates) => {
          set((state) =>
            commitConfigChange(state, {
              ...state.currentConfig,
              fullscreenStyle: {
                ...defaultFullscreenStyle,
                ...state.currentConfig.fullscreenStyle,
                ...updates,
              },
              updatedAt: getNow(),
            }, 'fullscreenStyle', updates)
          );
        },

        // 更新位置配置
        updatePosition: (updates) => {
          set((state) =>
            commitConfigChange(state, {
              ...state.currentConfig,
              position: {
                ...state.currentConfig.position,
                ...updates,
              },
              updatedAt: getNow(),
            }, 'position', updates)
          );
        },

        // 更新自适应配置
        updateAdaptive: (updates) => {
          set((state) =>
            commitConfigChange(state, {
              ...state.currentConfig,
              adaptive: {
                ...state.currentConfig.adaptive,
                ...updates,
              },
              updatedAt: getNow(),
            }, 'adaptive', updates)
          );
        },

        // 设置水印类型
        setWatermarkType: (type) => {
          get().updateConfig({ type });
        },

        // 设置缩放模式
        setScaleMode: (mode) => {
          get().updateConfig({ scaleMode: mode });
        },

        // 设置位置
        setPosition: (position) => {
          get().updatePosition({ position });
        },

        // 撤销
        undo: () => {
          set((state) => {
            if (state.historyIndex > 0) {
              const nextIndex = state.historyIndex - 1;
              return {
                currentConfig: state.history[nextIndex],
                historyIndex: nextIndex,
                lastEdit: undefined,
                isDirty: true,
              };
            }
            return state;
          });
        },

        // 重做
        redo: () => {
          set((state) => {
            if (state.historyIndex < state.history.length - 1) {
              const nextIndex = state.historyIndex + 1;
              return {
                currentConfig: state.history[nextIndex],
                historyIndex: nextIndex,
                lastEdit: undefined,
                isDirty: true,
              };
            }
            return state;
          });
        },

        // 检查是否可以撤销
        canUndo: () => get().historyIndex > 0,

        // 检查是否可以重做
        canRedo: () => {
          const state = get();
          return state.historyIndex < state.history.length - 1;
        },

        // 重置配置
        resetConfig: () => {
          const next = createDefaultWatermarkConfig();
          set({
            currentConfig: next,
            history: [next],
            lastEdit: undefined,
            historyIndex: 0,
            isDirty: true,
          });
        },

        // 加载配置
        loadConfig: (config) => {
          const next = { ...config };
          set({
            currentConfig: next,
            history: [next],
            lastEdit: undefined,
            historyIndex: 0,
            isDirty: false,
          });
        },

        // 复制配置
        duplicateConfig: () => {
          const state = get();
          return {
            ...state.currentConfig,
            id: safeUUID(),
            createdAt: getNow(),
            updatedAt: getNow(),
          };
        },

        // 切换预览模式
        togglePreview: () => {
          set((state) => ({
            isPreviewMode: !state.isPreviewMode,
          }));
        },

        // 设置预览模式
        setPreviewMode: (enabled) => {
          set({ isPreviewMode: enabled });
        },

        // 标记为已修改
        markDirty: () => {
          set({ isDirty: true });
        },

        // 标记为未修改
        markClean: () => {
          set({ isDirty: false });
        },

        // 切换位置模式（像素 ↔ 比例）
        togglePositionMode: () => {
          const currentMode = get().currentConfig.position.mode || 'pixel';
          const newMode: PositionMode = currentMode === 'pixel' ? 'proportion' : 'pixel';
          get().updatePosition({ mode: newMode });
        },

        // 设置位置模式
        setPositionMode: (mode: PositionMode) => {
          get().updatePosition({ mode });
        },

        // 计算并保存当前配置的比例
        calculateAndSaveProportions: (canvasWidth, canvasHeight, watermarkWidth, watermarkHeight) => {
          const currentPosition = get().currentConfig.position;
          const proportions = calculateProportions(
            currentPosition,
            canvasWidth,
            canvasHeight,
            watermarkWidth,
            watermarkHeight
          );
          get().updatePosition({
            mode: 'proportion',
            proportions,
          });
        },

        // 更新比例数据
        updateProportions: (proportions: Partial<ProportionData>) => {
          const existing = get().currentConfig.position.proportions;
          get().updatePosition({
            proportions: existing ? { ...existing, ...proportions } : undefined,
          });
        },
      }),
      {
        name: 'watermark-config',
        // 仅持久化清理后的当前配置，避免临时 Blob/大 Base64 写入 localStorage 与 historyIndex 错位
        partialize: (state) => ({
          currentConfig: sanitizeConfigForPersistence(state.currentConfig),
        }),
        onRehydrateStorage: () => (state) => {
          if (!state) return;
          const sanitized = sanitizeConfigForPersistence(state.currentConfig);
          state.currentConfig = sanitized;
          state.history = [sanitized];
          state.historyIndex = 0;
        },
      }
    ),
    {
      name: 'watermark-store',
      enabled: process.env.NODE_ENV !== 'production',
    }
  )
);

// 普通与平铺 Logo 的生命周期由快照决定，截断重做分支或淘汰旧快照后才释放 URL。
function logoUrls(history: WatermarkConfig[]) {
  const urls = new Set<string>();
  for (const config of history) {
    for (const url of [config.imageStyle?.imageUrl, config.fullscreenStyle?.imageUrl]) {
      if (url?.startsWith('blob:')) urls.add(url);
    }
  }
  return urls;
}

useWatermarkStore.subscribe((state, previous) => {
  if (state.history === previous.history) return;
  const retained = logoUrls(state.history);
  for (const url of logoUrls(previous.history)) {
    if (!retained.has(url)) URL.revokeObjectURL(url);
  }
});
