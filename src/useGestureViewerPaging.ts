import { useCallback, useMemo, useRef } from 'react';
import { Gesture } from 'react-native-gesture-handler';
import {
  cancelAnimation,
  type SharedValue,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import {
  EDGE_RESISTANCE,
  PAGE_SPRING_CONFIG,
  PAGE_TRANSITION_CONFIG,
} from './gestureViewerAnimation';
import {
  applyHorizontalEdgeResistance,
  isOutsideHorizontalPageRange,
  resolveHorizontalPagingTarget,
  resolveHorizontalSwipeDirection,
} from './gestureViewerPaging';

type UseGestureViewerPagingOptions = {
  centerVirtualIndex: number;
  clearPendingWebSingleTap: () => void;
  commitVirtualIndexOnly: (targetVirtualIndex: number) => void;
  currentIndex: number;
  dataLength: number;
  enableLoop: boolean;
  horizontalSwipeDistanceThresholdRatio: number;
  horizontalSwipeEnabled: boolean;
  horizontalSwipeVelocityThreshold: number;
  initialPage: number;
  isPinching: boolean;
  isRotated: boolean;
  isTriggerOpening: boolean;
  isZoomed: boolean;
  pageStride: number;
  pinchReset?: {
    activePinch: SharedValue<boolean>;
    multipleTouches: SharedValue<boolean>;
    pending: SharedValue<boolean>;
    scale: SharedValue<number>;
    finish: () => void;
  };
  resetTransformImmediately: () => void;
  suppressNativeTap: SharedValue<boolean>;
  width: number;
};

/**
 * Owns horizontal paging shared values, transition state, and paging commands.
 */
export function useGestureViewerPaging({
  centerVirtualIndex,
  clearPendingWebSingleTap,
  commitVirtualIndexOnly,
  currentIndex,
  dataLength,
  enableLoop,
  horizontalSwipeDistanceThresholdRatio,
  horizontalSwipeEnabled,
  horizontalSwipeVelocityThreshold,
  initialPage,
  isPinching,
  isRotated,
  isTriggerOpening,
  isZoomed,
  pageStride,
  pinchReset,
  resetTransformImmediately,
  suppressNativeTap,
  width,
}: UseGestureViewerPagingOptions) {
  const visualPage = useSharedValue(initialPage);
  const pagingStartPage = useSharedValue(initialPage);
  const pagingAnimationActive = useSharedValue(false);
  const pagingGestureActive = useSharedValue(false);
  const pageTransitionLocked = useSharedValue(false);
  const edgeHandoffActive = useSharedValue(false);
  const edgeHandoffDistancePoints = useSharedValue(0);
  const edgeHandoffRawOffsetPages = useSharedValue(0);
  const isPageTransitioningRef = useRef(false);

  const setPageTransitioning = useCallback(
    (nextTransitioning: boolean) => {
      isPageTransitioningRef.current = nextTransitioning;
      pageTransitionLocked.set(nextTransitioning);

      if (nextTransitioning) {
        clearPendingWebSingleTap();
      }
    },
    [clearPendingWebSingleTap, pageTransitionLocked],
  );

  const clearPagingFlags = useCallback(() => {
    pagingAnimationActive.set(false);
    pagingGestureActive.set(false);
    edgeHandoffActive.set(false);
    edgeHandoffDistancePoints.set(0);
  }, [edgeHandoffActive, edgeHandoffDistancePoints, pagingAnimationActive, pagingGestureActive]);

  const cancelPagingInteraction = useCallback(() => {
    clearPendingWebSingleTap();
    cancelAnimation(visualPage);
    clearPagingFlags();
    setPageTransitioning(false);
  }, [clearPendingWebSingleTap, clearPagingFlags, setPageTransitioning, visualPage]);

  const snapToVirtualPage = useCallback(
    (targetVirtualIndex: number) => {
      clearPendingWebSingleTap();
      cancelAnimation(visualPage);
      clearPagingFlags();
      visualPage.set(targetVirtualIndex);
      commitVirtualIndexOnly(targetVirtualIndex);
      setPageTransitioning(false);
    },
    [
      clearPendingWebSingleTap,
      clearPagingFlags,
      commitVirtualIndexOnly,
      setPageTransitioning,
      visualPage,
    ],
  );

  const completeAnimatedVirtualPage = useCallback(
    (targetVirtualIndex: number) => {
      commitVirtualIndexOnly(targetVirtualIndex);
      setPageTransitioning(false);
    },
    [commitVirtualIndexOnly, setPageTransitioning],
  );

  const cancelAnimatedVirtualPage = useCallback(() => {
    setPageTransitioning(false);
  }, [setPageTransitioning]);

  const runPageTransition = useCallback(
    (targetVirtualIndex: number, onComplete: (index: number) => void) => {
      'worklet';

      visualPage.set(
        withTiming(targetVirtualIndex, PAGE_TRANSITION_CONFIG, (finished) => {
          pagingAnimationActive.set(false);

          if (finished) {
            scheduleOnRN(onComplete, targetVirtualIndex);
            return;
          }

          scheduleOnRN(cancelAnimatedVirtualPage);
        }),
      );
    },
    [cancelAnimatedVirtualPage, pagingAnimationActive, visualPage],
  );

  const animateToVirtualPage = useCallback(
    (targetVirtualIndex: number) => {
      cancelAnimation(visualPage);
      clearPagingFlags();
      pagingAnimationActive.set(true);
      setPageTransitioning(true);
      runPageTransition(targetVirtualIndex, completeAnimatedVirtualPage);
    },
    [
      clearPagingFlags,
      completeAnimatedVirtualPage,
      pagingAnimationActive,
      runPageTransition,
      setPageTransitioning,
      visualPage,
    ],
  );

  const completeEdgeHandoffPage = useCallback(
    (targetVirtualIndex: number) => {
      // The zoomed item is off screen by now. Reset it before the incoming item
      // becomes active so that item never inherits the outgoing zoom.
      resetTransformImmediately();
      completeAnimatedVirtualPage(targetVirtualIndex);
    },
    [completeAnimatedVirtualPage, resetTransformImmediately],
  );

  const settleToCenter = useCallback(() => {
    'worklet';
    pagingAnimationActive.set(true);
    visualPage.set(
      withSpring(centerVirtualIndex, PAGE_SPRING_CONFIG, (finished) => {
        pagingAnimationActive.set(false);

        if (finished) {
          scheduleOnRN(setPageTransitioning, false);
        }
      }),
    );
  }, [centerVirtualIndex, pagingAnimationActive, setPageTransitioning, visualPage]);

  const canHandOffFromEdge = horizontalSwipeEnabled && dataLength > 1 && pageStride > 0;

  /**
   * Moves the page by the part of a zoomed drag that the item's bounds clamp away.
   * @param distancePoints Signed drag travel in points past the edge threshold, positive toward the previous item.
   * @param horizontal Whether the drag so far is more horizontal than vertical; a handoff only starts on one.
   */
  const updateEdgeHandoff = useCallback(
    (distancePoints: number, horizontal: boolean) => {
      'worklet';
      if (!canHandOffFromEdge || pageTransitionLocked.get()) {
        return;
      }

      if (!edgeHandoffActive.get()) {
        if (distancePoints === 0 || !horizontal) {
          return;
        }

        cancelAnimation(visualPage);
        pagingAnimationActive.set(false);
        const visualOffsetPages = visualPage.get() - centerVirtualIndex;
        // A settling page can still be in the resisted region. Undo that resistance
        // before combining the retained position with new finger travel.
        edgeHandoffRawOffsetPages.set(
          isOutsideHorizontalPageRange(visualOffsetPages, currentIndex, dataLength, enableLoop)
            ? visualOffsetPages / EDGE_RESISTANCE
            : visualOffsetPages,
        );
        edgeHandoffActive.set(true);
      }

      if (distancePoints === 0) {
        // Back inside the item: the pan owns the drag again.
        edgeHandoffActive.set(false);
        edgeHandoffDistancePoints.set(0);
        const retainedPage = applyHorizontalEdgeResistance(
          centerVirtualIndex + edgeHandoffRawOffsetPages.get(),
          currentIndex,
          dataLength,
          centerVirtualIndex,
          enableLoop,
          EDGE_RESISTANCE,
        );
        if (Math.abs(retainedPage - centerVirtualIndex) > 0.001) {
          settleToCenter();
          return;
        }
        visualPage.set(centerVirtualIndex);
        return;
      }

      edgeHandoffDistancePoints.set(distancePoints);
      visualPage.set(
        applyHorizontalEdgeResistance(
          centerVirtualIndex + edgeHandoffRawOffsetPages.get() - distancePoints / pageStride,
          currentIndex,
          dataLength,
          centerVirtualIndex,
          enableLoop,
          EDGE_RESISTANCE,
        ),
      );
    },
    [
      canHandOffFromEdge,
      centerVirtualIndex,
      currentIndex,
      dataLength,
      edgeHandoffActive,
      edgeHandoffDistancePoints,
      edgeHandoffRawOffsetPages,
      enableLoop,
      pageStride,
      pageTransitionLocked,
      pagingAnimationActive,
      settleToCenter,
      visualPage,
    ],
  );

  /**
   * Settles or commits an edge handoff with the horizontal swipe thresholds.
   * @returns `null` when no handoff was in progress. Otherwise the horizontal velocity the item
   * may still use for momentum: `0` toward the edge or on a page turn, the release velocity when
   * flicked back into the item.
   */
  const releaseEdgeHandoff = useCallback(
    (velocityX: number, velocityY: number): number | null => {
      'worklet';
      if (!edgeHandoffActive.get()) {
        return null;
      }

      const distancePoints = edgeHandoffDistancePoints.get();
      edgeHandoffActive.set(false);
      edgeHandoffDistancePoints.set(0);

      // A mostly vertical flick is a pan of the item, not a page turn.
      const pagingVelocityX = Math.abs(velocityX) > Math.abs(velocityY) ? velocityX : 0;
      const direction = resolveHorizontalSwipeDirection(
        distancePoints,
        pagingVelocityX,
        width,
        horizontalSwipeDistanceThresholdRatio,
        horizontalSwipeVelocityThreshold,
      );
      // A flick back toward the item must not page the other way.
      const towardHandoff = distancePoints > 0 ? -1 : 1;

      if (direction !== towardHandoff) {
        settleToCenter();
        // Momentum back into the item is the item's; momentum toward the edge has nowhere to go.
        return Math.sign(velocityX) === Math.sign(distancePoints) ? 0 : velocityX;
      }

      const pagingTarget = resolveHorizontalPagingTarget(
        centerVirtualIndex,
        currentIndex,
        dataLength,
        direction,
        enableLoop,
      );

      if (pagingTarget.kind === 'settle') {
        settleToCenter();
        return 0;
      }

      const targetVirtualIndex = pagingTarget.targetVirtualIndex;

      pageTransitionLocked.set(true);
      scheduleOnRN(setPageTransitioning, true);
      pagingAnimationActive.set(true);
      runPageTransition(targetVirtualIndex, completeEdgeHandoffPage);

      return 0;
    },
    [
      centerVirtualIndex,
      completeEdgeHandoffPage,
      currentIndex,
      dataLength,
      edgeHandoffActive,
      edgeHandoffDistancePoints,
      enableLoop,
      horizontalSwipeDistanceThresholdRatio,
      horizontalSwipeVelocityThreshold,
      pageTransitionLocked,
      pagingAnimationActive,
      runPageTransition,
      setPageTransitioning,
      settleToCenter,
      width,
    ],
  );

  const cancelEdgeHandoff = useCallback(() => {
    'worklet';
    if (!edgeHandoffActive.get()) {
      return;
    }

    edgeHandoffActive.set(false);
    edgeHandoffDistancePoints.set(0);
    settleToCenter();
  }, [edgeHandoffActive, edgeHandoffDistancePoints, settleToCenter]);

  const canSwipe =
    horizontalSwipeEnabled &&
    dataLength > 1 &&
    !isTriggerOpening &&
    (!isZoomed || pinchReset !== undefined) &&
    !isRotated &&
    !isPinching &&
    pageStride > 0;

  const horizontalPagingGesture = useMemo(() => {
    const releasePagingForPinch = () => {
      'worklet';
      if (!pagingGestureActive.get()) {
        return;
      }

      cancelAnimation(visualPage);
      pagingAnimationActive.set(false);
      pagingGestureActive.set(false);
      pageTransitionLocked.set(false);
      visualPage.set(centerVirtualIndex);
      scheduleOnRN(setPageTransitioning, false);
    };

    return Gesture.Pan()
      .minDistance(10)
      .maxPointers(1)
      .averageTouches(true)
      .activeCursor('grabbing')
      .activeOffsetX([-10, 10])
      .failOffsetY([-10, 10])
      .enabled(canSwipe)
      .onTouchesDown((event, stateManager) => {
        if (event.numberOfTouches > 1) {
          pinchReset?.multipleTouches.set(true);
          suppressNativeTap.set(true);
          releasePagingForPinch();
          stateManager.fail();
          return;
        }
        // In reset mode this recognizer stays enabled across scale changes.
        // Admit a fresh touch on the UI thread so it can take over a return.
        if (!pinchReset || event.numberOfTouches !== 1) {
          return;
        }
        pinchReset.multipleTouches.set(false);
        if (pinchReset.scale.get() > 1 && !pinchReset.pending.get()) {
          stateManager.fail();
        }
      })
      .onStart(() => {
        if (
          pageTransitionLocked.get() ||
          pinchReset?.activePinch.get() ||
          pinchReset?.multipleTouches.get() ||
          (pinchReset && pinchReset.scale.get() > 1 && !pinchReset.pending.get())
        ) {
          return;
        }

        pinchReset?.finish();
        // Pan enters BEGAN for ordinary taps, so lock paging only after swipe activation.
        cancelAnimation(visualPage);
        pagingAnimationActive.set(false);
        pagingGestureActive.set(true);
        pagingStartPage.set(visualPage.get());
        suppressNativeTap.set(true);
        scheduleOnRN(setPageTransitioning, true);
      })
      .onUpdate((event) => {
        if (!pagingGestureActive.get()) {
          return;
        }

        const dragPageDelta = -event.translationX / pageStride;
        const basePage = pagingStartPage.get();
        const nextPage = applyHorizontalEdgeResistance(
          basePage + dragPageDelta,
          currentIndex,
          dataLength,
          centerVirtualIndex,
          enableLoop,
          EDGE_RESISTANCE,
        );

        visualPage.set(nextPage);
      })
      .onEnd((event) => {
        if (!pagingGestureActive.get()) {
          return;
        }

        pagingGestureActive.set(false);

        const direction = resolveHorizontalSwipeDirection(
          event.translationX,
          event.velocityX,
          width,
          horizontalSwipeDistanceThresholdRatio,
          horizontalSwipeVelocityThreshold,
        );

        if (direction === 0) {
          settleToCenter();
          return;
        }

        const pagingTarget = resolveHorizontalPagingTarget(
          centerVirtualIndex,
          currentIndex,
          dataLength,
          direction,
          enableLoop,
        );

        if (pagingTarget.kind === 'settle') {
          settleToCenter();
          return;
        }

        const targetVirtualIndex = pagingTarget.targetVirtualIndex;

        pagingAnimationActive.set(true);
        runPageTransition(targetVirtualIndex, completeAnimatedVirtualPage);
      })
      .onFinalize(() => {
        if (pagingAnimationActive.get()) {
          return;
        }

        if (!pagingGestureActive.get()) {
          return;
        }

        pagingGestureActive.set(false);

        if (Math.abs(visualPage.get() - centerVirtualIndex) > 0.001) {
          settleToCenter();
          return;
        }

        scheduleOnRN(setPageTransitioning, false);
      });
  }, [
    centerVirtualIndex,
    completeAnimatedVirtualPage,
    currentIndex,
    dataLength,
    enableLoop,
    horizontalSwipeDistanceThresholdRatio,
    horizontalSwipeVelocityThreshold,
    canSwipe,
    pageTransitionLocked,
    pageStride,
    pagingAnimationActive,
    pagingGestureActive,
    pagingStartPage,
    pinchReset,
    runPageTransition,
    setPageTransitioning,
    settleToCenter,
    suppressNativeTap,
    visualPage,
    width,
  ]);

  return {
    animateToVirtualPage,
    cancelEdgeHandoff,
    cancelPagingInteraction,
    edgeHandoffActive,
    horizontalPagingGesture,
    isPageTransitioningRef,
    pageTransitionLocked,
    releaseEdgeHandoff,
    snapToVirtualPage,
    updateEdgeHandoff,
    visualPage,
  };
}
