import { useCallback } from 'react';
import type { SharedValue } from 'react-native-reanimated';

import type { ScheduleWebSingleTap } from './useWebSingleTapTimer';

export type WebTapTarget<ItemT> = {
  index: number;
  item: ItemT;
};

export type WebClickEvent = {
  clientX: number;
  clientY: number;
  currentTarget: {
    getBoundingClientRect: () => {
      left: number;
      top: number;
    };
  };
  detail: number;
};

export type WebClickHandler = (event: WebClickEvent) => void;

export type EmitSingleTap<ItemT> = (x: number, y: number, tapTarget?: WebTapTarget<ItemT>) => void;

export type WebClickHandlerConfig<ItemT> = {
  clearPendingWebSingleTap: () => void;
  viewportSize: SharedValue<{ width: number; height: number }>;
  contentHeight: SharedValue<number>;
  contentWidth: SharedValue<number>;
  rotation: SharedValue<number>;
  emitSingleTap: EmitSingleTap<ItemT>;
  enableDoubleTapZoom: boolean;
  getCurrentTapTarget: () => WebTapTarget<ItemT> | null;
  height: number;
  isInteractionLocked: () => boolean;
  maxZoomScale: number;
  scale: SharedValue<number>;
  tapZoomTarget?: SharedValue<number | null>;
  scheduleWebSingleTap: ScheduleWebSingleTap;
  translateX: SharedValue<number>;
  translateY: SharedValue<number>;
  width: number;
};

export function useWebClickHandler<ItemT>(_config: WebClickHandlerConfig<ItemT>): WebClickHandler {
  return useCallback(() => {}, []);
}
