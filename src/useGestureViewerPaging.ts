import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import { Gesture } from 'react-native-gesture-handler';
import {
  cancelAnimation,
  type SharedValue,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';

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
import type { GestureViewerPagingDirection } from './types';

type UseGestureViewerPagingOptions = {
  centerVirtualIndex: number;
  clearPendingWebSingleTap: () => void;
  commitVirtualIndexOnly: (targetVirtualIndex: number) => void;
  currentIndex: number;
  dataLength: number;
  enableLoop: boolean;
  swipeDistanceThresholdRatio: number;
  swipeEnabled: boolean;
  swipeVelocityThreshold: number;
  initialPage: number;
  isPinching: boolean;
  isRotated: boolean;
  isTriggerOpening: boolean;
  isZoomed: boolean;
  pageStride: number;
  resetTransformImmediately: () => void;
  suppressNativeTap: SharedValue<boolean>;
  pageExtent: number;
  pagingDirection: GestureViewerPagingDirection;
};

type TransitionVersion = Readonly<{ rn: number; ui: number }>;

function matchesTransitionVersion(current: TransitionVersion, expected: TransitionVersion) {
  'worklet';
  return current.rn === expected.rn && current.ui === expected.ui;
}

/**
 * Owns paging shared values, transition state, and paging commands.
 */
export function useGestureViewerPaging({
  centerVirtualIndex,
  clearPendingWebSingleTap,
  commitVirtualIndexOnly,
  currentIndex,
  dataLength,
  enableLoop,
  swipeDistanceThresholdRatio,
  swipeEnabled,
  swipeVelocityThreshold,
  initialPage,
  isPinching,
  isRotated,
  isTriggerOpening,
  isZoomed,
  pageStride,
  resetTransformImmediately,
  suppressNativeTap,
  pageExtent,
  pagingDirection,
}: UseGestureViewerPagingOptions) {
  const isVertical = pagingDirection === 'vertical';
  const visualPage = useSharedValue(initialPage);
  const pagingStartPage = useSharedValue(initialPage);
  const pagingAnimationActive = useSharedValue(false);
  const pagingGestureActive = useSharedValue(false);
  const pageTransitionLocked = useSharedValue(false);
  const edgeHandoffActive = useSharedValue(false);
  const edgeHandoffDistancePoints = useSharedValue(0);
  const edgeHandoffRawOffsetPages = useSharedValue(0);
  const isPageTransitioningRef = useRef(false);
  const transitionVersion = useSharedValue<TransitionVersion>({ rn: 0, ui: 0 });
  const rnTransitionVersion = useRef(0);
  const activeDirection = useSharedValue(pagingDirection);
  const pagingTouchDirection = useSharedValue<GestureViewerPagingDirection | null>(null);
  const previousDirection = useRef(pagingDirection);

  const advanceRNTransitionVersion = useCallback(() => {
    // Reject callbacks already queued on RN before the UI runtime receives the cancellation.
    const version = { rn: ++rnTransitionVersion.current, ui: 0 };
    // Use the same shared-value write order as visualPage, including immediate completion on Web.
    transitionVersion.set(version);
    return version;
  }, [transitionVersion]);

  const advanceUITransitionVersion = useCallback(() => {
    'worklet';
    const current = transitionVersion.get();
    const version = { rn: current.rn, ui: current.ui + 1 };
    transitionVersion.set(version);
    return version;
  }, [transitionVersion]);

  const ownsRNTransition = useCallback(
    (version: TransitionVersion) =>
      rnTransitionVersion.current === version.rn &&
      matchesTransitionVersion(transitionVersion.get(), version),
    [transitionVersion],
  );

  const setPageTransitioning = useCallback(
    (nextTransitioning: boolean, version?: TransitionVersion) => {
      if (version && !ownsRNTransition(version)) {
        return;
      }
      isPageTransitioningRef.current = nextTransitioning;
      if (!version) {
        pageTransitionLocked.set(nextTransitioning);
      } else if (!nextTransitioning) {
        // UI-started transitions already acquired the lock before notifying RN.
        scheduleOnUI(() => {
          'worklet';
          if (matchesTransitionVersion(transitionVersion.get(), version)) {
            pageTransitionLocked.set(false);
          }
        });
      }

      if (nextTransitioning) {
        clearPendingWebSingleTap();
      }
    },
    [clearPendingWebSingleTap, ownsRNTransition, pageTransitionLocked, transitionVersion],
  );

  const clearPagingFlags = useCallback(() => {
    pagingAnimationActive.set(false);
    pagingGestureActive.set(false);
    edgeHandoffActive.set(false);
    edgeHandoffDistancePoints.set(0);
  }, [edgeHandoffActive, edgeHandoffDistancePoints, pagingAnimationActive, pagingGestureActive]);

  const cancelPagingInteraction = useCallback(() => {
    advanceRNTransitionVersion();
    clearPendingWebSingleTap();
    cancelAnimation(visualPage);
    clearPagingFlags();
    setPageTransitioning(false);
  }, [
    advanceRNTransitionVersion,
    clearPendingWebSingleTap,
    clearPagingFlags,
    setPageTransitioning,
    visualPage,
  ]);

  useLayoutEffect(() => {
    if (previousDirection.current === pagingDirection) {
      return;
    }

    previousDirection.current = pagingDirection;
    // RNGH can retain a touch that is still waiting to activate.
    pagingTouchDirection.set(null);
    activeDirection.set(pagingDirection);
    cancelPagingInteraction();
    visualPage.set(centerVirtualIndex);
    pagingStartPage.set(centerVirtualIndex);
    edgeHandoffRawOffsetPages.set(0);
  }, [
    activeDirection,
    cancelPagingInteraction,
    centerVirtualIndex,
    edgeHandoffRawOffsetPages,
    pagingDirection,
    pagingStartPage,
    pagingTouchDirection,
    visualPage,
  ]);

  const snapToVirtualPage = useCallback(
    (targetVirtualIndex: number) => {
      advanceRNTransitionVersion();
      clearPendingWebSingleTap();
      cancelAnimation(visualPage);
      clearPagingFlags();
      visualPage.set(targetVirtualIndex);
      commitVirtualIndexOnly(targetVirtualIndex);
      setPageTransitioning(false);
    },
    [
      advanceRNTransitionVersion,
      clearPendingWebSingleTap,
      clearPagingFlags,
      commitVirtualIndexOnly,
      setPageTransitioning,
      visualPage,
    ],
  );

  const completeAnimatedVirtualPage = useCallback(
    (targetVirtualIndex: number, version: TransitionVersion) => {
      if (!ownsRNTransition(version)) {
        return;
      }
      commitVirtualIndexOnly(targetVirtualIndex);
      setPageTransitioning(false, version);
    },
    [commitVirtualIndexOnly, ownsRNTransition, setPageTransitioning],
  );

  const runPageTransition = useCallback(
    (
      targetVirtualIndex: number,
      onComplete: (index: number, version: TransitionVersion) => void,
      version: TransitionVersion,
    ) => {
      'worklet';
      visualPage.set(
        withTiming(targetVirtualIndex, PAGE_TRANSITION_CONFIG, (finished) => {
          if (!matchesTransitionVersion(transitionVersion.get(), version)) {
            return;
          }
          pagingAnimationActive.set(false);

          if (finished) {
            scheduleOnRN(onComplete, targetVirtualIndex, version);
            return;
          }

          scheduleOnRN(setPageTransitioning, false, version);
        }),
      );
    },
    [pagingAnimationActive, setPageTransitioning, transitionVersion, visualPage],
  );

  const animateToVirtualPage = useCallback(
    (targetVirtualIndex: number) => {
      const version = advanceRNTransitionVersion();
      cancelAnimation(visualPage);
      clearPagingFlags();
      pagingAnimationActive.set(true);
      setPageTransitioning(true);
      runPageTransition(targetVirtualIndex, completeAnimatedVirtualPage, version);
    },
    [
      advanceRNTransitionVersion,
      clearPagingFlags,
      completeAnimatedVirtualPage,
      pagingAnimationActive,
      runPageTransition,
      setPageTransitioning,
      visualPage,
    ],
  );

  const completeEdgeHandoffPage = useCallback(
    (targetVirtualIndex: number, version: TransitionVersion) => {
      if (!ownsRNTransition(version)) {
        return;
      }
      // The zoomed item is off screen by now. Reset it before the incoming item
      // becomes active so that item never inherits the outgoing zoom.
      resetTransformImmediately();
      completeAnimatedVirtualPage(targetVirtualIndex, version);
    },
    [completeAnimatedVirtualPage, ownsRNTransition, resetTransformImmediately],
  );

  const settleToCenter = useCallback(
    (lockPaging = false) => {
      'worklet';
      const version = advanceUITransitionVersion();
      if (lockPaging) {
        pageTransitionLocked.set(true);
        scheduleOnRN(setPageTransitioning, true, version);
      }
      pagingAnimationActive.set(true);
      visualPage.set(
        withSpring(centerVirtualIndex, PAGE_SPRING_CONFIG, (finished) => {
          if (!matchesTransitionVersion(transitionVersion.get(), version)) {
            return;
          }
          pagingAnimationActive.set(false);

          if (finished) {
            scheduleOnRN(setPageTransitioning, false, version);
          }
        }),
      );
    },
    [
      advanceUITransitionVersion,
      centerVirtualIndex,
      pageTransitionLocked,
      pagingAnimationActive,
      setPageTransitioning,
      transitionVersion,
      visualPage,
    ],
  );

  const canHandOffFromEdge = swipeEnabled && dataLength > 1 && pageStride > 0;

  /**
   * Moves the page by the part of a zoomed drag that the item's bounds clamp away.
   * @param distance Signed drag travel past the edge threshold, positive toward the previous item.
   * @param pagingAxisDominant Whether the drag is dominant along the paging axis.
   */
  const updateEdgeHandoff = useCallback(
    (distance: number, pagingAxisDominant: boolean) => {
      'worklet';
      if (
        activeDirection.get() !== pagingDirection ||
        !canHandOffFromEdge ||
        pageTransitionLocked.get()
      ) {
        return;
      }

      if (!edgeHandoffActive.get()) {
        if (distance === 0 || !pagingAxisDominant) {
          return;
        }

        advanceUITransitionVersion();
        cancelAnimation(visualPage);
        pagingAnimationActive.set(false);
        const visualOffsetPages = visualPage.get() - centerVirtualIndex;
        // Undo resistance before combining the retained position with new finger travel.
        edgeHandoffRawOffsetPages.set(
          isOutsideHorizontalPageRange(visualOffsetPages, currentIndex, dataLength, enableLoop)
            ? visualOffsetPages / EDGE_RESISTANCE
            : visualOffsetPages,
        );
        edgeHandoffActive.set(true);
      }

      if (distance === 0) {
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

      edgeHandoffDistancePoints.set(distance);
      visualPage.set(
        applyHorizontalEdgeResistance(
          centerVirtualIndex - distance / pageStride + edgeHandoffRawOffsetPages.get(),
          currentIndex,
          dataLength,
          centerVirtualIndex,
          enableLoop,
          EDGE_RESISTANCE,
        ),
      );
    },
    [
      activeDirection,
      advanceUITransitionVersion,
      canHandOffFromEdge,
      centerVirtualIndex,
      currentIndex,
      dataLength,
      edgeHandoffActive,
      edgeHandoffDistancePoints,
      edgeHandoffRawOffsetPages,
      enableLoop,
      pageStride,
      pagingDirection,
      pageTransitionLocked,
      pagingAnimationActive,
      settleToCenter,
      visualPage,
    ],
  );

  /**
   * Settles or commits an edge handoff with the paging swipe thresholds.
   * @returns `null` when no handoff was in progress. Otherwise the paging-axis velocity the item
   * may still use for momentum: `0` toward the edge or on a page turn, the release velocity when
   * flicked back into the item.
   */
  const releaseEdgeHandoff = useCallback(
    (velocityX: number, velocityY: number): number | null => {
      'worklet';
      if (activeDirection.get() !== pagingDirection || !edgeHandoffActive.get()) {
        return null;
      }

      const distance = edgeHandoffDistancePoints.get();
      edgeHandoffActive.set(false);
      edgeHandoffDistancePoints.set(0);

      const axisVelocity = isVertical ? velocityY : velocityX;
      const crossAxisVelocity = isVertical ? velocityX : velocityY;
      const pagingVelocity =
        Math.abs(axisVelocity) > Math.abs(crossAxisVelocity) ? axisVelocity : 0;
      const direction = resolveHorizontalSwipeDirection(
        distance,
        pagingVelocity,
        pageExtent,
        swipeDistanceThresholdRatio,
        swipeVelocityThreshold,
      );
      // A flick back toward the item must not page the other way.
      const towardHandoff = distance > 0 ? -1 : 1;

      if (direction !== towardHandoff) {
        settleToCenter();
        // Momentum back into the item is the item's; momentum toward the edge has nowhere to go.
        return Math.sign(axisVelocity) === Math.sign(distance) ? 0 : axisVelocity;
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
      const version = advanceUITransitionVersion();

      pageTransitionLocked.set(true);
      scheduleOnRN(setPageTransitioning, true, version);
      pagingAnimationActive.set(true);
      runPageTransition(targetVirtualIndex, completeEdgeHandoffPage, version);

      return 0;
    },
    [
      activeDirection,
      advanceUITransitionVersion,
      centerVirtualIndex,
      completeEdgeHandoffPage,
      currentIndex,
      dataLength,
      edgeHandoffActive,
      edgeHandoffDistancePoints,
      enableLoop,
      swipeDistanceThresholdRatio,
      swipeVelocityThreshold,
      isVertical,
      pageTransitionLocked,
      pagingAnimationActive,
      pagingDirection,
      runPageTransition,
      setPageTransitioning,
      settleToCenter,
      pageExtent,
    ],
  );

  const cancelEdgeHandoff = useCallback(() => {
    'worklet';
    if (activeDirection.get() !== pagingDirection || !edgeHandoffActive.get()) {
      return;
    }

    edgeHandoffActive.set(false);
    edgeHandoffDistancePoints.set(0);
    settleToCenter();
  }, [
    activeDirection,
    edgeHandoffActive,
    edgeHandoffDistancePoints,
    pagingDirection,
    settleToCenter,
  ]);

  const pagingGesture = useMemo(() => {
    const canSwipe =
      swipeEnabled &&
      dataLength > 1 &&
      !isTriggerOpening &&
      !isZoomed &&
      !isRotated &&
      !isPinching &&
      pageStride > 0;
    const ownsPagingTouch = () => {
      'worklet';
      return (
        activeDirection.get() === pagingDirection && pagingTouchDirection.get() === pagingDirection
      );
    };
    const releasePagingForPinch = () => {
      'worklet';
      if (!pagingGestureActive.get()) {
        return;
      }

      const version = advanceUITransitionVersion();
      cancelAnimation(visualPage);
      pagingAnimationActive.set(false);
      pagingGestureActive.set(false);
      pageTransitionLocked.set(false);
      visualPage.set(centerVirtualIndex);
      scheduleOnRN(setPageTransitioning, false, version);
    };

    const gesture = Gesture.Pan();
    if (isVertical) {
      gesture.activeOffsetY([-10, 10]).failOffsetX([-10, 10]);
    } else {
      gesture.activeOffsetX([-10, 10]).failOffsetY([-10, 10]);
    }

    return gesture
      .minDistance(10)
      .maxPointers(1)
      .averageTouches(true)
      .activeCursor('grabbing')
      .enabled(canSwipe)
      .onTouchesDown((event, stateManager) => {
        'worklet';
        if (activeDirection.get() !== pagingDirection) {
          stateManager.fail();
          return;
        }
        if (event.numberOfTouches > 1) {
          pagingTouchDirection.set(null);
          suppressNativeTap.set(true);
          releasePagingForPinch();
          stateManager.fail();
        } else if (event.numberOfTouches === 1) {
          pagingTouchDirection.set(pagingDirection);
        }
      })
      .onStart(() => {
        'worklet';
        if (!ownsPagingTouch() || pageTransitionLocked.get()) {
          return;
        }

        // Pan enters BEGAN for ordinary taps, so lock paging only after swipe activation.
        const version = advanceUITransitionVersion();
        cancelAnimation(visualPage);
        pagingAnimationActive.set(false);
        pagingGestureActive.set(true);
        pageTransitionLocked.set(true);
        pagingStartPage.set(visualPage.get());
        suppressNativeTap.set(true);
        scheduleOnRN(setPageTransitioning, true, version);
      })
      .onUpdate((event) => {
        'worklet';
        if (!ownsPagingTouch() || !pagingGestureActive.get()) {
          return;
        }

        const translation = isVertical ? event.translationY : event.translationX;
        const dragPageDelta = -translation / pageStride;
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
      .onEnd((event, success) => {
        'worklet';
        if (!success || !ownsPagingTouch() || !pagingGestureActive.get()) {
          return;
        }

        pagingGestureActive.set(false);

        const direction = resolveHorizontalSwipeDirection(
          isVertical ? event.translationY : event.translationX,
          isVertical ? event.velocityY : event.velocityX,
          pageExtent,
          swipeDistanceThresholdRatio,
          swipeVelocityThreshold,
        );

        if (direction === 0) {
          settleToCenter(true);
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
          settleToCenter(true);
          return;
        }

        const targetVirtualIndex = pagingTarget.targetVirtualIndex;
        const version = transitionVersion.get();

        pagingAnimationActive.set(true);
        runPageTransition(targetVirtualIndex, completeAnimatedVirtualPage, version);
      })
      .onFinalize(() => {
        'worklet';
        if (!ownsPagingTouch()) {
          return;
        }
        pagingTouchDirection.set(null);
        if (pagingAnimationActive.get()) {
          return;
        }

        if (!pagingGestureActive.get()) {
          return;
        }

        pagingGestureActive.set(false);

        if (Math.abs(visualPage.get() - centerVirtualIndex) > 0.001) {
          settleToCenter(true);
          return;
        }

        scheduleOnRN(setPageTransitioning, false, transitionVersion.get());
      });
  }, [
    activeDirection,
    advanceUITransitionVersion,
    centerVirtualIndex,
    completeAnimatedVirtualPage,
    currentIndex,
    dataLength,
    enableLoop,
    swipeDistanceThresholdRatio,
    swipeEnabled,
    swipeVelocityThreshold,
    isTriggerOpening,
    isPinching,
    isRotated,
    isZoomed,
    isVertical,
    pageTransitionLocked,
    pageStride,
    pagingAnimationActive,
    pagingDirection,
    pagingGestureActive,
    pagingStartPage,
    pagingTouchDirection,
    runPageTransition,
    setPageTransitioning,
    settleToCenter,
    suppressNativeTap,
    transitionVersion,
    visualPage,
    pageExtent,
  ]);

  return {
    animateToVirtualPage,
    cancelEdgeHandoff,
    cancelPagingInteraction,
    edgeHandoffActive,
    pagingGesture,
    isPageTransitioningRef,
    pageTransitionLocked,
    releaseEdgeHandoff,
    snapToVirtualPage,
    updateEdgeHandoff,
    visualPage,
  };
}
