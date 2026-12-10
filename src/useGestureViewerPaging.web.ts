import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

import type {
  UseGestureViewerPagingArgs,
  UseGestureViewerPagingResult,
  WebClickTarget,
} from './useGestureViewerPaging.types';
import { applyTapZoomAtPoint } from './utils/tapZoom';
import {
  getWebAutoPlayTargetPhysicalIndex,
  getWebScrollPhysicalIndex,
  resolveWebScrollFinalState,
} from './utils/webScroll';

type WebScrollActor = 'idle' | 'user' | 'autoplay';

type WebScrollRuntime = {
  actor: WebScrollActor;
  isAutoplayPausedByUser: boolean;
  lastSettledPhysicalIndex: number;
  latestOffsetX: number;
  latestRawPhysicalIndex: number;
  lastProgrammaticScrollVersion: number;
  settleTimer: ReturnType<typeof setTimeout> | null;
  resumeAutoplayTimer: ReturnType<typeof setTimeout> | null;
};

export function useGestureViewerPaging({
  adjustedInitialIndex,
  autoPlay,
  autoPlayInterval,
  contentHeight,
  contentWidth,
  rotation,
  viewportSize,
  currentIndex,
  dataLength,
  enableDoubleTapZoom,
  enableHorizontalSwipe,
  enableLoop,
  height,
  onSingleTap,
  isRotated,
  isZoomed,
  itemSpacing,
  manager,
  maxZoomScale,
  scale,
  tapZoomTarget,
  scrollTo,
  syncCurrentIndex,
  syncPendingIndex,
  translateX,
  translateY,
  width,
}: UseGestureViewerPagingArgs): UseGestureViewerPagingResult {
  const [activeListIndex, setActiveListIndex] = useState(adjustedInitialIndex);
  const pageStride = width + itemSpacing;
  const webSingleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const webScrollRuntimeRef = useRef<WebScrollRuntime>({
    actor: 'idle',
    isAutoplayPausedByUser: false,
    lastSettledPhysicalIndex: adjustedInitialIndex,
    latestOffsetX: adjustedInitialIndex * pageStride,
    latestRawPhysicalIndex: adjustedInitialIndex,
    lastProgrammaticScrollVersion: 0,
    settleTimer: null,
    resumeAutoplayTimer: null,
  });
  const previousPagingLayoutRef = useRef<{
    adjustedInitialIndex: number;
    dataLength: number;
    manager: typeof manager;
    pageStride: number;
  } | null>(null);

  const clearWebSingleTapTimer = useCallback(() => {
    if (webSingleTapTimerRef.current) {
      clearTimeout(webSingleTapTimerRef.current);
      webSingleTapTimerRef.current = null;
    }
  }, []);

  const clearWebSettleTimer = useCallback(() => {
    const runtime = webScrollRuntimeRef.current;

    if (runtime.settleTimer) {
      clearTimeout(runtime.settleTimer);
      runtime.settleTimer = null;
    }
  }, []);

  const clearWebAutoplayResumeTimer = useCallback(() => {
    const runtime = webScrollRuntimeRef.current;

    if (runtime.resumeAutoplayTimer) {
      clearTimeout(runtime.resumeAutoplayTimer);
      runtime.resumeAutoplayTimer = null;
    }
  }, []);

  const scheduleWebAutoplayResume = useCallback(() => {
    const runtime = webScrollRuntimeRef.current;

    clearWebAutoplayResumeTimer();
    runtime.resumeAutoplayTimer = setTimeout(() => {
      runtime.isAutoplayPausedByUser = false;
      runtime.resumeAutoplayTimer = null;
    }, 800);
  }, [clearWebAutoplayResumeTimer]);

  const pauseWebAutoplayWithoutPagingInteraction = useCallback(() => {
    const runtime = webScrollRuntimeRef.current;

    runtime.isAutoplayPausedByUser = true;
    runtime.actor = 'idle';
    clearWebAutoplayResumeTimer();
  }, [clearWebAutoplayResumeTimer]);

  const beginWebUserInteraction = useCallback(
    (force = false) => {
      const runtime = webScrollRuntimeRef.current;

      if (!force && runtime.actor === 'autoplay') {
        return;
      }

      runtime.actor = 'user';
      runtime.isAutoplayPausedByUser = true;
      clearWebAutoplayResumeTimer();
    },
    [clearWebAutoplayResumeTimer],
  );

  const beginWebAutoplayScroll = useCallback(() => {
    const runtime = webScrollRuntimeRef.current;

    runtime.actor = 'autoplay';
    runtime.isAutoplayPausedByUser = false;
    runtime.lastProgrammaticScrollVersion = manager?.getProgrammaticScrollVersion() ?? 0;
    clearWebAutoplayResumeTimer();
  }, [clearWebAutoplayResumeTimer, manager]);

  const syncProgrammaticActorFromManager = useCallback(() => {
    const runtime = webScrollRuntimeRef.current;
    const nextVersion = manager?.getProgrammaticScrollVersion() ?? 0;

    if (nextVersion === runtime.lastProgrammaticScrollVersion) {
      return;
    }

    runtime.actor = 'autoplay';
    runtime.isAutoplayPausedByUser = false;
    runtime.lastProgrammaticScrollVersion = nextVersion;
    clearWebAutoplayResumeTimer();
  }, [clearWebAutoplayResumeTimer, manager]);

  const finalizeWebScroll = useCallback(
    (offsetX: number, source: 'scroll' | 'momentum' = 'scroll') => {
      if (!enableHorizontalSwipe || dataLength <= 0) {
        return;
      }

      const runtime = webScrollRuntimeRef.current;
      const settledByActor = runtime.actor;

      clearWebSettleTimer();
      runtime.latestOffsetX = offsetX;

      const settledState = resolveWebScrollFinalState({
        dataLength,
        enableLoop,
        lastSettledPhysicalIndex: runtime.lastSettledPhysicalIndex,
        offsetX,
        pageWidth: width + itemSpacing,
      });

      if (!settledState) {
        return;
      }

      const { logicalIndex, rawPhysicalIndex, settledPhysicalIndex } = settledState;

      if (source === 'scroll' && runtime.latestRawPhysicalIndex !== rawPhysicalIndex) {
        return;
      }

      if (rawPhysicalIndex !== settledPhysicalIndex) {
        const crossedLoopBoundary =
          enableLoop &&
          dataLength > 1 &&
          (rawPhysicalIndex === 0 || rawPhysicalIndex === dataLength + 1);

        scrollTo(settledPhysicalIndex, !crossedLoopBoundary);
      }

      runtime.lastSettledPhysicalIndex = settledPhysicalIndex;
      runtime.latestOffsetX = settledPhysicalIndex * (width + itemSpacing);
      runtime.actor = 'idle';
      manager?.cancelPendingLoopTransition();
      setActiveListIndex(settledPhysicalIndex);
      syncCurrentIndex(logicalIndex);

      if (settledByActor === 'user') {
        scheduleWebAutoplayResume();
      }
    },
    [
      clearWebSettleTimer,
      dataLength,
      enableHorizontalSwipe,
      enableLoop,
      itemSpacing,
      manager,
      scheduleWebAutoplayResume,
      scrollTo,
      syncCurrentIndex,
      width,
    ],
  );

  const scheduleWebScrollSettle = useCallback(
    (offsetX: number) => {
      const runtime = webScrollRuntimeRef.current;

      runtime.latestOffsetX = offsetX;
      runtime.latestRawPhysicalIndex = getWebScrollPhysicalIndex(offsetX, width + itemSpacing);
      clearWebSettleTimer();
      runtime.settleTimer = setTimeout(() => {
        finalizeWebScroll(runtime.latestOffsetX, 'scroll');
      }, 180);
    },
    [clearWebSettleTimer, finalizeWebScroll, itemSpacing, width],
  );

  useEffect(() => {
    const runtime = webScrollRuntimeRef.current;
    const previousLayout = previousPagingLayoutRef.current;
    const shouldResetToInitialIndex =
      previousLayout === null ||
      previousLayout.adjustedInitialIndex !== adjustedInitialIndex ||
      previousLayout.dataLength !== dataLength ||
      previousLayout.manager !== manager;
    const didPageStrideChange = previousLayout !== null && previousLayout.pageStride !== pageStride;

    previousPagingLayoutRef.current = {
      adjustedInitialIndex,
      dataLength,
      manager,
      pageStride,
    };

    if (!shouldResetToInitialIndex && !didPageStrideChange) {
      return;
    }

    runtime.actor = 'idle';
    runtime.isAutoplayPausedByUser = false;

    if (shouldResetToInitialIndex) {
      runtime.lastSettledPhysicalIndex = adjustedInitialIndex;
      setActiveListIndex(adjustedInitialIndex);
    }

    runtime.latestOffsetX = runtime.lastSettledPhysicalIndex * pageStride;
    runtime.latestRawPhysicalIndex = runtime.lastSettledPhysicalIndex;
    runtime.lastProgrammaticScrollVersion = manager?.getProgrammaticScrollVersion() ?? 0;
    clearWebSettleTimer();
    clearWebAutoplayResumeTimer();
  }, [
    adjustedInitialIndex,
    clearWebAutoplayResumeTimer,
    clearWebSettleTimer,
    dataLength,
    manager,
    pageStride,
  ]);

  useEffect(() => {
    return () => {
      clearWebSingleTapTimer();
      clearWebSettleTimer();
      clearWebAutoplayResumeTimer();
    };
  }, [clearWebAutoplayResumeTimer, clearWebSettleTimer, clearWebSingleTapTimer]);

  useEffect(() => {
    if (
      !autoPlay ||
      dataLength <= 1 ||
      isZoomed ||
      isRotated ||
      (!enableLoop && currentIndex === dataLength - 1)
    ) {
      return;
    }

    const intervalMs = Math.max(250, Math.floor(autoPlayInterval || 0));

    if (!Number.isFinite(intervalMs)) {
      return;
    }

    const interval = setInterval(() => {
      if (isZoomed || isRotated) {
        return;
      }

      const runtime = webScrollRuntimeRef.current;

      if (runtime.actor !== 'idle' || runtime.isAutoplayPausedByUser || runtime.settleTimer) {
        return;
      }

      const targetPhysicalIndex = getWebAutoPlayTargetPhysicalIndex({
        currentIndex,
        dataLength,
        enableLoop,
      });

      if (targetPhysicalIndex === null) {
        return;
      }

      beginWebAutoplayScroll();
      runtime.latestOffsetX = targetPhysicalIndex * (width + itemSpacing);
      scrollTo(targetPhysicalIndex, true);
      scheduleWebScrollSettle(runtime.latestOffsetX);
    }, intervalMs);

    return () => clearInterval(interval);
  }, [
    autoPlay,
    autoPlayInterval,
    beginWebAutoplayScroll,
    currentIndex,
    dataLength,
    enableLoop,
    isRotated,
    isZoomed,
    itemSpacing,
    scheduleWebScrollSettle,
    scrollTo,
    width,
  ]);

  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (!enableHorizontalSwipe) {
        return;
      }

      const offsetX = event.nativeEvent.contentOffset.x;
      const runtime = webScrollRuntimeRef.current;
      const pendingState = resolveWebScrollFinalState({
        dataLength,
        enableLoop,
        lastSettledPhysicalIndex: runtime.lastSettledPhysicalIndex,
        offsetX,
        pageWidth: width + itemSpacing,
      });

      if (pendingState) {
        syncPendingIndex(pendingState.logicalIndex);
      }

      syncProgrammaticActorFromManager();
      beginWebUserInteraction();
      scheduleWebScrollSettle(offsetX);
    },
    [
      beginWebUserInteraction,
      dataLength,
      enableHorizontalSwipe,
      enableLoop,
      itemSpacing,
      scheduleWebScrollSettle,
      syncPendingIndex,
      syncProgrammaticActorFromManager,
      width,
    ],
  );

  const onMomentumScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (!enableHorizontalSwipe) {
        return;
      }

      finalizeWebScroll(event.nativeEvent.contentOffset.x, 'momentum');
    },
    [enableHorizontalSwipe, finalizeWebScroll],
  );

  const onScrollBeginDrag = useCallback(() => {
    beginWebUserInteraction(true);
    clearWebSettleTimer();
    manager?.handleScrollBeginDrag();
  }, [beginWebUserInteraction, clearWebSettleTimer, manager]);

  const onWebClick = useCallback(
    (event: MouseEvent<WebClickTarget>) => {
      const detail = event.detail;
      const rect = event.currentTarget.getBoundingClientRect();
      const resolvedX = event.clientX - rect.left;
      const resolvedY = event.clientY - rect.top;

      if (!enableDoubleTapZoom) {
        if (!onSingleTap) {
          return;
        }

        clearWebSingleTapTimer();
        onSingleTap(resolvedX, resolvedY);
        return;
      }

      if (detail === 2) {
        clearWebSingleTapTimer();

        pauseWebAutoplayWithoutPagingInteraction();
        scheduleWebAutoplayResume();

        applyTapZoomAtPoint({
          contentHeight,
          contentWidth,
          rotation,
          viewportSize,
          x: resolvedX,
          y: resolvedY,
          width,
          height,
          maxZoomScale,
          scale,
          tapZoomTarget,
          translateX,
          translateY,
        });
        return;
      }

      if (detail !== 1 || !onSingleTap) {
        return;
      }

      clearWebSingleTapTimer();

      webSingleTapTimerRef.current = setTimeout(() => {
        onSingleTap(resolvedX, resolvedY);
        webSingleTapTimerRef.current = null;
      }, 250);
    },
    [
      clearWebSingleTapTimer,
      contentHeight,
      contentWidth,
      rotation,
      viewportSize,
      enableDoubleTapZoom,
      height,
      maxZoomScale,
      onSingleTap,
      pauseWebAutoplayWithoutPagingInteraction,
      scale,
      tapZoomTarget,
      scheduleWebAutoplayResume,
      translateX,
      translateY,
      width,
    ],
  );

  return {
    activeListIndex,
    onMomentumScrollEnd,
    onScroll,
    onScrollBeginDrag,
    onWebClick,
  };
}
