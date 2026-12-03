// 图片管理状态

import { create } from 'zustand';
import { devtools } from 'zustand/middleware';
import { ImageInfo, ProcessingStatus, BatchTask, WatermarkConfig } from '@/app/types';
import { safeUUID } from '@/lib/utils';

// 图片状态接口
export interface ImageState {
  // 图片列表
  images: ImageInfo[];
  selectedImageIds: string[];
  currentImageId: string | null;

  // 处理状态
  processingTasks: Record<string, ProcessingStatus>;
  batchTasks: BatchTask[];

  // UI状态
  isUploading: boolean;
  uploadProgress: number;
  dragOver: boolean;

  // 操作方法
  addImages: (files: File[]) => Promise<void>;
  removeImage: (imageId: string) => void;
  removeImages: (imageIds: string[]) => void;
  clearImages: () => void;

  // 选择操作
  selectImage: (imageId: string) => void;
  selectImages: (imageIds: string[]) => void;
  selectAllImages: () => void;
  clearSelection: () => void;
  toggleImageSelection: (imageId: string) => void;

  // 当前图片操作
  setCurrentImage: (imageId: string | null) => void;
  getCurrentImage: () => ImageInfo | null;
  getSelectedImages: () => ImageInfo[];

  // 图片信息更新
  updateImageInfo: (imageId: string, updates: Partial<ImageInfo>) => void;
  updateImageStatus: (imageId: string, status: ImageInfo['status'], error?: string) => void;
  updateUploadProgress: (imageId: string, progress: number) => void;

  // 处理状态管理
  addProcessingTask: (task: ProcessingStatus) => void;
  updateProcessingTask: (imageId: string, updates: Partial<ProcessingStatus>) => void;
  removeProcessingTask: (imageId: string) => void;
  getProcessingTask: (imageId: string) => ProcessingStatus | null;

  // 批量任务管理
  createBatchTask: (name: string, imageIds: string[]) => string;
  updateBatchTask: (taskId: string, updates: Partial<BatchTask>) => void;
  removeBatchTask: (taskId: string) => void;
  getBatchTask: (taskId: string) => BatchTask | null;

  // 拖拽状态
  setDragOver: (dragOver: boolean) => void;

  // 工具方法
  getImageById: (imageId: string) => ImageInfo | null;
  getImagesByIds: (imageIds: string[]) => ImageInfo[];
  getTotalSize: () => number;
  getImageCount: () => number;
  hasImages: () => boolean;
  hasSelectedImages: () => boolean;
}

const IMAGE_DECODE_CONCURRENCY = 4;

// 创建图片ID
const createImageId = () => safeUUID();

// 创建图片信息并复用同一个 Object URL 测量尺寸，减少重复创建/释放开销
const buildImageInfo = (file: File): Promise<ImageInfo> => {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();

    const finalize = (width: number, height: number) => {
      resolve({
        id: createImageId(),
        file,
        name: file.name,
        size: file.size,
        type: file.type,
        width,
        height,
        url,
        uploadProgress: 100,
        status: 'uploaded',
      });
    };

    img.onload = () => finalize(img.width, img.height);
    img.onerror = () => finalize(0, 0);
    img.src = url;
  });
};

// 创建图片状态管理
export const useImageStore = create<ImageState>()(
  devtools(
    (set, get) => ({
      // 初始状态
      images: [],
      selectedImageIds: [],
      currentImageId: null,
      processingTasks: {},
      batchTasks: [],
      isUploading: false,
      uploadProgress: 0,
      dragOver: false,

      // 有限并发添加图片，避免大批量上传串行阻塞
      addImages: async (files) => {
        if (files.length === 0) return;

        set({ isUploading: true, uploadProgress: 0 });

        const results = new Array<ImageInfo>(files.length);
        let completed = 0;
        let nextIndex = 0;

        const workerCount = Math.min(IMAGE_DECODE_CONCURRENCY, files.length);
        await Promise.all(
          Array.from({ length: workerCount }, async () => {
            while (nextIndex < files.length) {
              const currentIndex = nextIndex;
              nextIndex += 1;
              results[currentIndex] = await buildImageInfo(files[currentIndex]);
              completed += 1;
              set({ uploadProgress: Math.round((completed / files.length) * 100) });
            }
          })
        );

        set((state) => {
          const images = [...state.images, ...results];
          return {
            images,
            isUploading: false,
            uploadProgress: 100,
            currentImageId: state.currentImageId ?? results[0]?.id ?? null,
          };
        });
      },

      // 移除单张图片并释放资源
      removeImage: (imageId) => {
        set((state) => {
          const target = state.images.find((img) => img.id === imageId);
          if (target?.url) {
            URL.revokeObjectURL(target.url);
          }

          const remainingImages = state.images.filter((img) => img.id !== imageId);
          const remainingTasks = { ...state.processingTasks };
          delete remainingTasks[imageId];

          const nextCurrentId =
            state.currentImageId === imageId
              ? (remainingImages[0]?.id ?? null)
              : state.currentImageId;

          return {
            images: remainingImages,
            selectedImageIds: state.selectedImageIds.filter((id) => id !== imageId),
            currentImageId: nextCurrentId,
            processingTasks: remainingTasks,
          };
        });
      },

      // 批量移除图片（使用 Set 实现 O(N) 过滤）
      removeImages: (imageIds) => {
        if (imageIds.length === 0) return;
        const removeSet = new Set(imageIds);

        set((state) => {
          const remainingImages: ImageInfo[] = [];
          const remainingTasks = { ...state.processingTasks };

          for (const image of state.images) {
            if (removeSet.has(image.id)) {
              if (image.url) {
                URL.revokeObjectURL(image.url);
              }
              delete remainingTasks[image.id];
            } else {
              remainingImages.push(image);
            }
          }

          const nextCurrentId =
            state.currentImageId && removeSet.has(state.currentImageId)
              ? (remainingImages[0]?.id ?? null)
              : state.currentImageId;

          return {
            images: remainingImages,
            selectedImageIds: state.selectedImageIds.filter((id) => !removeSet.has(id)),
            currentImageId: nextCurrentId,
            processingTasks: remainingTasks,
          };
        });
      },

      // 清空图片
      clearImages: () => {
        const state = get();
        state.images.forEach((image) => {
          if (image.url) {
            URL.revokeObjectURL(image.url);
          }
        });

        set({
          images: [],
          selectedImageIds: [],
          currentImageId: null,
          processingTasks: {},
        });
      },

      // 选择图片
      selectImage: (imageId) => {
        set({ selectedImageIds: [imageId] });
      },

      // 选择多张图片
      selectImages: (imageIds) => {
        set({ selectedImageIds: imageIds });
      },

      // 选择所有图片
      selectAllImages: () => {
        const state = get();
        set({ selectedImageIds: state.images.map((img) => img.id) });
      },

      // 清空选择
      clearSelection: () => {
        set({ selectedImageIds: [] });
      },

      // 切换图片选择状态
      toggleImageSelection: (imageId) => {
        set((state) => {
          const isSelected = state.selectedImageIds.includes(imageId);
          return {
            selectedImageIds: isSelected
              ? state.selectedImageIds.filter((id) => id !== imageId)
              : [...state.selectedImageIds, imageId],
          };
        });
      },

      // 设置当前图片
      setCurrentImage: (imageId) => {
        set({ currentImageId: imageId });
      },

      // 获取当前图片
      getCurrentImage: () => {
        const state = get();
        return state.images.find((img) => img.id === state.currentImageId) || null;
      },

      // 获取选中的图片
      getSelectedImages: () => {
        const state = get();
        const selectedSet = new Set(state.selectedImageIds);
        return state.images.filter((img) => selectedSet.has(img.id));
      },

      // 更新图片信息
      updateImageInfo: (imageId, updates) => {
        set((state) => ({
          images: state.images.map((img) =>
            img.id === imageId ? { ...img, ...updates } : img
          ),
        }));
      },

      // 更新图片状态
      updateImageStatus: (imageId, status, error) => {
        get().updateImageInfo(imageId, { status, error });
      },

      // 更新上传进度
      updateUploadProgress: (imageId, progress) => {
        get().updateImageInfo(imageId, { uploadProgress: progress });
      },

      // 添加处理任务
      addProcessingTask: (task) => {
        set((state) => ({
          processingTasks: {
            ...state.processingTasks,
            [task.imageId]: task,
          },
        }));
      },

      // 更新处理任务
      updateProcessingTask: (imageId, updates) => {
        set((state) => ({
          processingTasks: {
            ...state.processingTasks,
            [imageId]: {
              ...state.processingTasks[imageId],
              ...updates,
            },
          },
        }));
      },

      // 移除处理任务
      removeProcessingTask: (imageId) => {
        set((state) => {
          const processingTasks = { ...state.processingTasks };
          delete processingTasks[imageId];
          return { processingTasks };
        });
      },

      // 获取处理任务
      getProcessingTask: (imageId) => {
        const state = get();
        return state.processingTasks[imageId] || null;
      },

      // 创建批量任务
      createBatchTask: (name, imageIds) => {
        const taskId = `batch_${safeUUID()}`;
        const state = get();
        const idSet = new Set(imageIds);
        const images = state.images.filter((img) => idSet.has(img.id));

        const batchTask: BatchTask = {
          id: taskId,
          name,
          images,
          watermarkConfig: {} as WatermarkConfig,
          status: 'pending',
          progress: 0,
          createdAt: typeof window !== 'undefined' ? new Date() : new Date(0),
        };

        set((state) => ({
          batchTasks: [...state.batchTasks, batchTask],
        }));

        return taskId;
      },

      // 更新批量任务
      updateBatchTask: (taskId, updates) => {
        set((state) => ({
          batchTasks: state.batchTasks.map((task) =>
            task.id === taskId ? { ...task, ...updates } : task
          ),
        }));
      },

      // 移除批量任务
      removeBatchTask: (taskId) => {
        set((state) => ({
          batchTasks: state.batchTasks.filter((task) => task.id !== taskId),
        }));
      },

      // 获取批量任务
      getBatchTask: (taskId) => {
        const state = get();
        return state.batchTasks.find((task) => task.id === taskId) || null;
      },

      // 设置拖拽状态
      setDragOver: (dragOver) => {
        set({ dragOver });
      },

      // 根据ID获取图片
      getImageById: (imageId) => {
        const state = get();
        return state.images.find((img) => img.id === imageId) || null;
      },

      // 根据ID列表获取图片
      getImagesByIds: (imageIds) => {
        const state = get();
        const idSet = new Set(imageIds);
        return state.images.filter((img) => idSet.has(img.id));
      },

      // 获取总大小
      getTotalSize: () => {
        const state = get();
        return state.images.reduce((total, img) => total + img.size, 0);
      },

      // 获取图片数量
      getImageCount: () => {
        const state = get();
        return state.images.length;
      },

      // 检查是否有图片
      hasImages: () => {
        const state = get();
        return state.images.length > 0;
      },

      // 检查是否有选中的图片
      hasSelectedImages: () => {
        const state = get();
        return state.selectedImageIds.length > 0;
      },
    }),
    {
      name: 'image-store',
      enabled: process.env.NODE_ENV !== 'production',
    }
  )
);
