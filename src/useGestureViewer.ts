import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Platform, useWindowDimensions } from 'react-native';
import { Gesture, type GestureType } from 'react-native-gesture-handler';
import {
  Easing,
  cancelAnimation,
  interpolate,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';

import {
  PAGE_SPRING_CONFIG,
  SWIPE_THRESHOLD_RATIO,
  SWIPE_VELOCITY_THRESHOLD,
} from './gestureViewerAnimation';
import type GestureViewerManager from './GestureViewerManager';
import { normalizeHorizontalSwipeThreshold } from './gestureViewerPaging';
import { type GestureTriggerNode, registry } from './GestureViewerRegistry';
import { resolveGestureViewerRenderWindow } from './gestureViewerRenderWindow';
import {
  type ItemDimensionsRegistry,
  pruneItemDimensionsRegistry,
  registerItemDimensions,
  resolveItemDimensions,
} from './itemDimensions';
import { enableNativeTapGestures } from './platformTapGestures';
import {
  type NavigationOptions,
  getLogicalIndex,
  getPageStride,
  getVirtualIndexForLogicalIndex,
  normalizePageSpacing,
  clampIndex,
  resolveNavigation,
  shouldRunNavigationDuringTransition,
} from './renderWindow';
import type {
  GestureViewerItemDimensions,
  GestureViewerPagingDirection,
  GestureViewerProps,
  TriggerRect,
} from './types';
import { useGestureViewerManagerBridge } from './useGestureViewerManagerBridge';
import { useGestureViewerPaging } from './useGestureViewerPaging';
import { usePanInertia } from './usePanInertia';
import { type EmitSingleTap, useWebClickHandler } from './useWebClickHandler';
import { useWebSingleTapTimer } from './useWebSingleTapTimer';
import { clampTranslationToBounds, resolveGeometrySyncTranslationMode } from './utils';
import { getDismissDistance, shouldDismissByDirection } from './utils/dismiss';
import { getEdgeHandoffDistance, resolveEdgeHandoffPaging } from './utils/edgeHandoffPaging';
import { applyTapZoomAtPoint, finishTapZoomOut } from './utils/tapZoom';
import { calculateFocalPointTranslation, shouldAcceptFocalPoint } from './utils/zoom';

const NATIVE_TAP_MAX_DISTANCE = 10;

const isValidTriggerRect = (rect: TriggerRect | null): rect is TriggerRect => {
  return !!rect && rect.width > 0 && rect.height > 0;
};

type UseGestureViewerProps<ItemT> = Omit<
  GestureViewerProps<ItemT>,
  'renderItem' | 'renderContainer' | 'containerStyle' | 'backdropStyle'
>;

type ContentViewport = Readonly<{
  height: number;
  width: number;
}>;

function fitItemDimensions(
  dimensions: GestureViewerItemDimensions | undefined,
  viewport: ContentViewport,
): GestureViewerItemDimensions {
  if (!dimensions) {
    return viewport;
  }

  const fit = Math.min(viewport.width / dimensions.width, viewport.height / dimensions.height);
  return { height: dimensions.height * fit, width: dimensions.width * fit };
}

export const useGestureViewer = <ItemT>({
  data,
  initialIndex = 0,
  onDismiss,
  onSingleTap,
  width: customWidth,
  dismiss,
  enableDoubleTapZoom = true,
  enablePinchZoom = true,
  paging,
  horizontalSwipe,
  enablePanWhenZoomed = true,
  panInertia,
  edgeHandoffPaging,
  enableLoop = false,
  maxZoomScale = 2,
  pageSpacing = 0,
  windowSize = 3,
  height: customHeight,
  id = 'default',
  onDismissStart,
  triggerAnimation,
  autoPlay = false,
  autoPlayInterval = 3000,
  getItemDimensions,
  getItemKey,
}: UseGestureViewerProps<ItemT>) => {
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const width = customWidth || screenWidth;
  const height = customHeight || screenHeight;
  const dataLength = data?.length || 0;
  const pagingDirection: GestureViewerPagingDirection =
    paging?.direction === 'vertical' ? 'vertical' : 'horizontal';
  const isVerticalPaging = pagingDirection === 'vertical';
  const pageExtent = isVerticalPaging ? height : width;
  const normalizedPageSpacing = normalizePageSpacing(pageSpacing);
  const pageStride = getPageStride(pageExtent, normalizedPageSpacing);
  const initialCurrentIndex = clampIndex(initialIndex, dataLength);
  const legacySwipe = isVerticalPaging ? undefined : horizontalSwipe;
  const swipeEnabled = paging?.swipe?.enabled ?? legacySwipe?.enabled ?? true;
  const swipeDistanceThresholdRatio = normalizeHorizontalSwipeThreshold(
    paging?.swipe?.distanceThresholdRatio ?? legacySwipe?.distanceThresholdRatio,
    SWIPE_THRESHOLD_RATIO,
  );
  const swipeVelocityThreshold = normalizeHorizontalSwipeThreshold(
    paging?.swipe?.velocityThreshold ?? legacySwipe?.velocityThreshold,
    SWIPE_VELOCITY_THRESHOLD,
  );

  const dismissGestureRef = useRef<GestureType>(undefined);

  const [isZoomed, setIsZoomed] = useState(false);
  const [isRotated, setIsRotated] = useState(false);
  const [isPinching, setIsPinching] = useState(false);
  const [shouldStartTriggerAnimation, setShouldStartTriggerAnimation] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(initialCurrentIndex);
  const [centerVirtualIndex, setCenterVirtualIndex] = useState(initialCurrentIndex);
  const [activeTriggerNode, setActiveTriggerNode] = useState<GestureTriggerNode | null>(() =>
    registry.getActiveTriggerNode(id),
  );
  const [isTriggerOpening, setIsTriggerOpening] = useState(
    () => !!registry.getActiveTriggerNode(id),
  );

  const triggerRectRef = useRef<TriggerRect | null>(null);
  const pendingIndexRef = useRef(initialCurrentIndex);
  const currentIndexRef = useRef(initialCurrentIndex);
  const centerVirtualIndexRef = useRef(initialCurrentIndex);
  const previousInitialIndexRef = useRef(initialIndex);
  const hasResolvedInitialIndexRef = useRef(dataLength > 0);
  const onAnimationCompleteRef = useRef(triggerAnimation?.onAnimationComplete);
  const onSingleTapRef = useRef(onSingleTap);
  const dataRef = useRef(data);
  const getItemDimensionsRef = useRef(getItemDimensions);
  const getItemKeyRef = useRef(getItemKey);
  const dataLengthRef = useRef(dataLength);
  const enableLoopRef = useRef(enableLoop);
  const managerRef = useRef<GestureViewerManager | null>(null);
  const isZoomedRef = useRef(isZoomed);
  const isRotatedRef = useRef(isRotated);
  const isPinchingRef = useRef(isPinching);
  const itemDimensionsRef = useRef<ItemDimensionsRegistry<ItemT>>(new Map());
  const viewportRef = useRef({ height, width });
  const activeGeometryRef = useRef<{
    contentHeight: number;
    contentWidth: number;
    height: number;
    width: number;
  } | null>(null);
  const activeGeometryIndexRef = useRef<number | null>(null);

  const initialTranslateY = useSharedValue(0);
  const initialTranslateX = useSharedValue(0);
  const panOverflowX = useSharedValue(0);
  const panOverflowY = useSharedValue(0);
  const startScale = useSharedValue(1);

  const translateY = useSharedValue(0);
  const translateX = useSharedValue(0);
  const dismissTranslation = isVerticalPaging ? translateX : translateY;
  const activePagingMode = useSharedValue({ vertical: isVerticalPaging, revision: 0 });
  const pagingModeRef = useRef({ vertical: isVerticalPaging, revision: 0 });
  const dismissTouchRevision = useSharedValue<number | null>(null);
  const zoomPanTouchRevision = useSharedValue<number | null>(null);
  const scale = useSharedValue(1);
  const tapZoomTarget = useSharedValue<number | null>(null);
  const rotation = useSharedValue(0);
  const contentWidth = useSharedValue(width);
  const contentHeight = useSharedValue(height);

  const edgeHandoff = resolveEdgeHandoffPaging(edgeHandoffPaging);
  const edgeHandoffEnabled = edgeHandoff.enabled;
  const edgeHandoffThreshold = edgeHandoff.threshold;

  const { startPanInertia, stopPanInertia } = usePanInertia({
    panInertia,
    enablePanWhenZoomed,
    width,
    height,
    contentWidth,
    contentHeight,
    scale,
    rotation,
    translateX,
    translateY,
  });

  const finishPendingZoomOut = useCallback(() => {
    'worklet';
    finishTapZoomOut({ tapZoomTarget, scale, translateX, translateY });
  }, [tapZoomTarget, scale, translateX, translateY]);

  const triggerScale = useSharedValue(1);
  const triggerTranslateX = useSharedValue(0);
  const triggerTranslateY = useSharedValue(0);
  const triggerOpacity = useSharedValue(activeTriggerNode ? 0 : 1);

  const hasZoomChangeListeners = useSharedValue(false);
  const hasRotationChangeListeners = useSharedValue(false);

  const lastFocalX = useSharedValue(0);
  const lastFocalY = useSharedValue(0);
  const startFocalX = useSharedValue(0);
  const startFocalY = useSharedValue(0);
  const hasActiveFocal = useSharedValue(false);
  const nativeInteractionHadMultipleTouches = useSharedValue(false);
  const suppressNativeTap = useSharedValue(false);
  const { clearPendingWebSingleTap, scheduleWebSingleTap } = useWebSingleTapTimer();

  useLayoutEffect(() => {
    const previousMode = pagingModeRef.current;
    if (previousMode.vertical === isVerticalPaging) {
      return;
    }

    const nextMode = { vertical: isVerticalPaging, revision: previousMode.revision + 1 };
    pagingModeRef.current = nextMode;
    clearPendingWebSingleTap();
    scheduleOnUI(() => {
      'worklet';
      activePagingMode.set(nextMode);
      stopPanInertia();
      if (scale.get() <= 1) {
        const previousDismissTranslation = previousMode.vertical ? translateX : translateY;
        cancelAnimation(previousDismissTranslation);
        previousDismissTranslation.set(0);
      }
    });
  }, [
    activePagingMode,
    clearPendingWebSingleTap,
    isVerticalPaging,
    scale,
    stopPanInertia,
    translateX,
    translateY,
  ]);

  const isCurrentPagingTouch = useCallback(
    (revision: number | null) => {
      'worklet';
      const mode = activePagingMode.get();
      return mode.vertical === isVerticalPaging && revision === mode.revision;
    },
    [activePagingMode, isVerticalPaging],
  );

  const animationConfig = useMemo(
    () => ({
      duration: triggerAnimation?.duration ?? 300,
      easing: triggerAnimation?.easing ?? Easing.bezier(0.25, 0.1, 0.25, 1),
      reduceMotion: triggerAnimation?.reduceMotion,
    }),
    [triggerAnimation?.duration, triggerAnimation?.easing, triggerAnimation?.reduceMotion],
  );

  const dismissDirection = isVerticalPaging ? 'both' : (dismiss?.direction ?? 'down');
  const dismissOptions = useMemo(
    () => ({
      enabled: dismiss?.enabled ?? true,
      fadeBackdrop: dismiss?.fadeBackdrop ?? true,
      resistance: dismiss?.resistance ?? 2,
      threshold: dismiss?.threshold ?? 80,
    }),
    [dismiss?.enabled, dismiss?.threshold, dismiss?.resistance, dismiss?.fadeBackdrop],
  );

  const {
    centerVirtualIndex: renderCenterVirtualIndex,
    currentIndex: renderCurrentIndex,
    slots: renderWindowSlots,
  } = resolveGestureViewerRenderWindow({
    centerVirtualIndex,
    currentIndex,
    data,
    enableLoop,
    isTriggerOpening,
    windowSize,
  });

  const syncActiveContentDimensions = useCallback(
    (index = pendingIndexRef.current) => {
      const viewport = viewportRef.current;
      const fitted = fitItemDimensions(
        resolveItemDimensions({
          data: dataRef.current,
          getItemKey: getItemKeyRef.current,
          getItemDimensions: getItemDimensionsRef.current,
          index,
          registry: itemDimensionsRef.current,
        }),
        viewport,
      );
      const nextGeometry = {
        contentHeight: fitted.height,
        contentWidth: fitted.width,
        height: viewport.height,
        width: viewport.width,
      };
      const previousGeometry = activeGeometryRef.current;
      const previousGeometryIndex = activeGeometryIndexRef.current;

      activeGeometryIndexRef.current = index;

      const currentScale = scale.get();
      const translationMode = resolveGeometrySyncTranslationMode(
        previousGeometryIndex,
        index,
        currentScale,
      );

      if (translationMode === 'reset') {
        // Complete the page-owned reset before the next item's geometry can reuse the old offset.
        translateX.set(0);
        translateY.set(0);
      }

      if (
        previousGeometry?.contentHeight === nextGeometry.contentHeight &&
        previousGeometry.contentWidth === nextGeometry.contentWidth &&
        previousGeometry.height === nextGeometry.height &&
        previousGeometry.width === nextGeometry.width
      ) {
        return;
      }

      activeGeometryRef.current = nextGeometry;

      if (contentWidth.get() !== fitted.width) {
        contentWidth.set(fitted.width);
      }
      if (contentHeight.get() !== fitted.height) {
        contentHeight.set(fitted.height);
      }

      if (translationMode !== 'constrain') {
        return;
      }

      const constrained = clampTranslationToBounds({
        contentHeight: fitted.height,
        contentWidth: fitted.width,
        height: viewport.height,
        width: viewport.width,
        scale: currentScale,
        translateX: translateX.get(),
        translateY: translateY.get(),
      });
      translateX.set(withTiming(constrained.translateX));
      translateY.set(withTiming(constrained.translateY));
    },
    [contentHeight, contentWidth, scale, translateX, translateY],
  );

  const setItemDimensions = useCallback(
    (index: number, item: ItemT, dimensions: GestureViewerItemDimensions) => {
      if (
        registerItemDimensions({
          data: dataRef.current,
          dimensions,
          getItemKey: getItemKeyRef.current,
          index,
          item,
          registry: itemDimensionsRef.current,
        }) === 'updated' &&
        index === pendingIndexRef.current
      ) {
        syncActiveContentDimensions(index);
      }
    },
    [syncActiveContentDimensions],
  );

  const constrainTranslation = useCallback(
    ({
      scale: targetScale,
      translateX: targetX,
      translateY: targetY,
      overflowX,
      overflowY,
    }: {
      scale: number;
      overflowX?: number;
      overflowY?: number;
      translateX: number;
      translateY: number;
    }) => {
      'worklet';
      return clampTranslationToBounds({
        overflowX,
        overflowY,
        contentHeight: contentHeight.get(),
        contentWidth: contentWidth.get(),
        height,
        scale: targetScale,
        translateX: targetX,
        translateY: targetY,
        width,
      });
    },
    [contentHeight, contentWidth, height, width],
  );

  const resetTransformState = useCallback(() => {
    translateX.set(withTiming(0));
    translateY.set(withTiming(0));
    initialTranslateX.set(withTiming(0));
    initialTranslateY.set(withTiming(0));
    startScale.set(withTiming(1));
    scale.set(withTiming(1));
    rotation.set(0);
  }, [initialTranslateX, initialTranslateY, rotation, scale, startScale, translateX, translateY]);

  const resetTransformStateImmediately = useCallback(() => {
    cancelAnimation(translateX);
    cancelAnimation(translateY);
    cancelAnimation(initialTranslateX);
    cancelAnimation(initialTranslateY);
    cancelAnimation(startScale);
    cancelAnimation(scale);
    cancelAnimation(rotation);
    translateX.set(0);
    translateY.set(0);
    initialTranslateX.set(0);
    initialTranslateY.set(0);
    startScale.set(1);
    scale.set(1);
    rotation.set(0);
  }, [initialTranslateX, initialTranslateY, rotation, scale, startScale, translateX, translateY]);

  const commitCurrentIndex = useCallback(
    (nextIndex: number) => {
      pendingIndexRef.current = nextIndex;
      currentIndexRef.current = nextIndex;
      syncActiveContentDimensions(nextIndex);
      setCurrentIndex(nextIndex);
      managerRef.current?.notifyStateChange();
    },
    [syncActiveContentDimensions],
  );

  const commitVirtualIndexOnly = useCallback(
    (nextVirtualIndex: number) => {
      const nextLogicalIndex = getLogicalIndex(
        nextVirtualIndex,
        dataLengthRef.current,
        enableLoopRef.current,
      );

      if (nextLogicalIndex === null) {
        return;
      }

      centerVirtualIndexRef.current = nextVirtualIndex;
      setCenterVirtualIndex(nextVirtualIndex);
      commitCurrentIndex(nextLogicalIndex);
    },
    [commitCurrentIndex],
  );

  const {
    animateToVirtualPage,
    cancelEdgeHandoff,
    edgeHandoffActive,
    pagingGesture,
    isPageTransitioningRef,
    pageTransitionLocked,
    releaseEdgeHandoff,
    snapToVirtualPage,
    updateEdgeHandoff,
    visualPage,
  } = useGestureViewerPaging({
    centerVirtualIndex,
    clearPendingWebSingleTap,
    commitVirtualIndexOnly,
    currentIndex,
    dataLength,
    enableLoop,
    swipeDistanceThresholdRatio,
    swipeEnabled,
    swipeVelocityThreshold,
    initialPage: initialCurrentIndex,
    isPinching,
    isRotated,
    isTriggerOpening,
    isZoomed,
    pageExtent,
    pageStride,
    pagingDirection,
    resetTransformImmediately: resetTransformStateImmediately,
    suppressNativeTap,
  });

  const navigateToIndex = useCallback(
    (targetIndex: number, options?: NavigationOptions, preferredDirection?: -1 | 1) => {
      const resolution = resolveNavigation({
        currentIndex: currentIndexRef.current,
        dataLength: dataLengthRef.current,
        enableLoop: enableLoopRef.current,
        preferredDirection,
        targetIndex,
      });

      if (resolution.kind === 'noop') {
        return;
      }

      if (
        isPageTransitioningRef.current &&
        !shouldRunNavigationDuringTransition(resolution, options)
      ) {
        return;
      }

      const targetVirtualIndex =
        resolution.kind === 'step'
          ? centerVirtualIndexRef.current + resolution.direction
          : getVirtualIndexForLogicalIndex(
              resolution.targetIndex,
              centerVirtualIndexRef.current,
              dataLengthRef.current,
              enableLoopRef.current,
            );

      if (targetVirtualIndex === null) {
        return;
      }

      if (resolution.kind !== 'step' || options?.animated === false) {
        resetTransformStateImmediately();
        snapToVirtualPage(targetVirtualIndex);
        return;
      }

      resetTransformState();
      animateToVirtualPage(targetVirtualIndex);
    },
    [
      animateToVirtualPage,
      isPageTransitioningRef,
      resetTransformStateImmediately,
      resetTransformState,
      snapToVirtualPage,
    ],
  );

  const navigateByDirection = useCallback(
    (direction: -1 | 1) => {
      const currentDataLength = dataLengthRef.current;

      if (currentDataLength <= 0) {
        return;
      }

      const nextIndex = currentIndexRef.current + direction;

      if (nextIndex >= 0 && nextIndex < currentDataLength) {
        navigateToIndex(nextIndex, undefined, direction);
        return;
      }

      if (!enableLoopRef.current || currentDataLength <= 1) {
        return;
      }

      navigateToIndex(direction === 1 ? 0 : currentDataLength - 1, undefined, direction);
    },
    [navigateToIndex],
  );

  const navigateToNext = useCallback(() => {
    navigateByDirection(1);
  }, [navigateByDirection]);

  const navigateToPrevious = useCallback(() => {
    navigateByDirection(-1);
  }, [navigateByDirection]);

  useGestureViewerManagerBridge({
    contentHeight,
    contentWidth,
    currentIndexRef,
    dataLengthRef,
    goToIndex: navigateToIndex,
    goToNext: navigateToNext,
    goToPrevious: navigateToPrevious,
    hasRotationChangeListeners,
    hasZoomChangeListeners,
    height,
    id,
    managerRef,
    maxZoomScale,
    rotation,
    scale,
    translateX,
    translateY,
    width,
  });

  const emitZoomChange = useCallback((currentScale: number, prevScale: number | null) => {
    managerRef.current?.emitZoomChange(currentScale, prevScale);
  }, []);

  const emitRotationChange = useCallback((currentRotation: number, prevRotation: number | null) => {
    managerRef.current?.emitRotationChange(currentRotation, prevRotation);
  }, []);

  const finishTriggerOpening = useCallback(() => {
    setIsTriggerOpening(false);
    onAnimationCompleteRef.current?.();
  }, []);

  useAnimatedReaction(
    () => scale.get(),
    (currentScale, previousScale) => {
      if (currentScale !== previousScale && hasZoomChangeListeners.get()) {
        scheduleOnRN(emitZoomChange, currentScale, previousScale);
      }

      const currentIsZoomed = currentScale > 1;
      const previousIsZoomed = (previousScale ?? 1) > 1;

      if (previousScale === null || currentIsZoomed !== previousIsZoomed) {
        scheduleOnRN(setIsZoomed, currentIsZoomed);
      }
    },
  );

  useAnimatedReaction(
    () => rotation.get(),
    (currentRotation, previousRotation) => {
      if (currentRotation !== previousRotation && hasRotationChangeListeners.get()) {
        scheduleOnRN(emitRotationChange, currentRotation, previousRotation);
      }

      const currentIsRotated = currentRotation % 360 !== 0;
      const previousIsRotated = (previousRotation ?? 0) % 360 !== 0;

      if (previousRotation === null || currentIsRotated !== previousIsRotated) {
        scheduleOnRN(setIsRotated, currentIsRotated);
      }
    },
  );

  useEffect(() => {
    return registry.subscribeToActiveTrigger(id, (node) => {
      setActiveTriggerNode(node);

      if (node) {
        setIsTriggerOpening(true);
      }
    });
  }, [id]);

  useLayoutEffect(() => {
    dataRef.current = data;
    getItemDimensionsRef.current = getItemDimensions;
    getItemKeyRef.current = getItemKey;
    viewportRef.current = { height, width };
    syncActiveContentDimensions();
  }, [data, dataLength, getItemDimensions, getItemKey, height, syncActiveContentDimensions, width]);

  useEffect(() => {
    pruneItemDimensionsRegistry(itemDimensionsRef.current, dataLength);
  }, [dataLength]);

  useEffect(() => {
    isZoomedRef.current = isZoomed;
  }, [isZoomed]);

  useEffect(() => {
    isRotatedRef.current = isRotated;
  }, [isRotated]);

  useEffect(() => {
    isPinchingRef.current = isPinching;
  }, [isPinching]);

  useEffect(() => {
    onSingleTapRef.current = onSingleTap;
  }, [onSingleTap]);

  useEffect(() => {
    onAnimationCompleteRef.current = triggerAnimation?.onAnimationComplete;
  }, [triggerAnimation?.onAnimationComplete]);

  useLayoutEffect(() => {
    const initialIndexChanged = previousInitialIndexRef.current !== initialIndex;
    const shouldResolveInitialIndex =
      initialIndexChanged || (!hasResolvedInitialIndexRef.current && dataLength > 0);

    previousInitialIndexRef.current = initialIndex;
    dataLengthRef.current = dataLength;
    enableLoopRef.current = enableLoop;

    hasResolvedInitialIndexRef.current = dataLength > 0;

    const nextIndex = shouldResolveInitialIndex
      ? clampIndex(initialIndex, dataLength)
      : clampIndex(currentIndexRef.current, dataLength);

    const nextVirtualIndex =
      getVirtualIndexForLogicalIndex(
        nextIndex,
        centerVirtualIndexRef.current,
        dataLength,
        enableLoop,
      ) ?? nextIndex;

    const previousIndex = currentIndexRef.current;
    const previousVirtualIndex = centerVirtualIndexRef.current;
    const shouldSyncVirtualPage =
      isPageTransitioningRef.current || previousVirtualIndex !== nextVirtualIndex;
    const shouldResetTransform =
      initialIndexChanged || previousIndex !== nextIndex || shouldSyncVirtualPage;

    if (shouldSyncVirtualPage) {
      snapToVirtualPage(nextVirtualIndex);

      if (dataLength === 0) {
        centerVirtualIndexRef.current = nextVirtualIndex;
        setCenterVirtualIndex(nextVirtualIndex);
      }
    }

    const shouldCommitIndexOutsidePaging = !shouldSyncVirtualPage || dataLength === 0;

    if (shouldCommitIndexOutsidePaging && previousIndex !== nextIndex) {
      commitCurrentIndex(nextIndex);
    }

    if (shouldCommitIndexOutsidePaging && previousIndex === nextIndex) {
      managerRef.current?.notifyStateChange();
    }

    if (shouldResetTransform) {
      resetTransformState();
    }
  }, [
    commitCurrentIndex,
    dataLength,
    enableLoop,
    initialIndex,
    isPageTransitioningRef,
    resetTransformState,
    snapToVirtualPage,
  ]);

  useEffect(() => {
    return () => {
      triggerRectRef.current = null;
      clearPendingWebSingleTap();
    };
  }, [clearPendingWebSingleTap]);

  useEffect(() => {
    if (
      !autoPlay ||
      dataLength <= 1 ||
      isTriggerOpening ||
      isZoomed ||
      isRotated ||
      isPinching ||
      (!enableLoop && currentIndex >= dataLength - 1)
    ) {
      return;
    }

    const interval = Math.max(250, Math.floor(autoPlayInterval || 0));

    if (!Number.isFinite(interval)) {
      return;
    }

    const timer = setInterval(() => {
      if (
        isPageTransitioningRef.current ||
        isZoomedRef.current ||
        isRotatedRef.current ||
        isPinchingRef.current
      ) {
        return;
      }

      const nextIndex =
        currentIndexRef.current >= dataLengthRef.current - 1
          ? enableLoopRef.current
            ? 0
            : null
          : currentIndexRef.current + 1;

      if (nextIndex === null) {
        return;
      }

      navigateToIndex(nextIndex);
    }, interval);

    return () => clearInterval(timer);
  }, [
    autoPlay,
    autoPlayInterval,
    currentIndex,
    dataLength,
    enableLoop,
    isPinching,
    isRotated,
    isTriggerOpening,
    isZoomed,
    isPageTransitioningRef,
    navigateToIndex,
  ]);

  useEffect(() => {
    if (shouldStartTriggerAnimation && triggerRectRef.current) {
      const startX = triggerRectRef.current.x + triggerRectRef.current.width / 2 - width / 2;
      const startY = triggerRectRef.current.y + triggerRectRef.current.height / 2 - height / 2;
      const initialScaleFromTrigger = Math.min(
        triggerRectRef.current.width / width,
        triggerRectRef.current.height / height,
      );

      triggerScale.set(initialScaleFromTrigger);
      triggerTranslateX.set(startX);
      triggerTranslateY.set(startY);
      triggerOpacity.set(0);

      triggerScale.set(
        withTiming(1, animationConfig, (finished) => {
          if (finished) {
            scheduleOnRN(finishTriggerOpening);
          }
        }),
      );
      triggerTranslateX.set(withTiming(0, animationConfig));
      triggerTranslateY.set(withTiming(0, animationConfig));
      triggerOpacity.set(
        withTiming(1, {
          duration: animationConfig.duration / 2,
          easing: animationConfig.easing,
          reduceMotion: animationConfig.reduceMotion,
        }),
      );

      setShouldStartTriggerAnimation(false);
    }
  }, [
    shouldStartTriggerAnimation,
    animationConfig,
    width,
    height,
    triggerOpacity,
    triggerScale,
    triggerTranslateX,
    triggerTranslateY,
    finishTriggerOpening,
  ]);

  useEffect(() => {
    if (!activeTriggerNode) {
      return;
    }

    if (typeof activeTriggerNode.measure !== 'function') {
      setIsTriggerOpening(false);
      triggerOpacity.set(1);
      registry.clearActiveTriggerNode(id);
      return;
    }

    activeTriggerNode.measure((_x, _y, measuredWidth, measuredHeight, pageX, pageY) => {
      const nextTriggerRect = {
        height: measuredHeight,
        width: measuredWidth,
        x: pageX,
        y: pageY,
      } satisfies TriggerRect;

      if (!isValidTriggerRect(nextTriggerRect)) {
        setIsTriggerOpening(false);
        triggerOpacity.set(1);
        registry.clearActiveTriggerNode(id);
        return;
      }

      triggerRectRef.current = nextTriggerRect;
      triggerOpacity.set(0);
      setShouldStartTriggerAnimation(true);
      registry.clearActiveTriggerNode(id);
    });
  }, [activeTriggerNode, id, triggerOpacity]);

  const animateDismissToRect = useCallback(
    (rect: TriggerRect) => {
      const endX = rect.x + rect.width / 2 - width / 2;
      const endY = rect.y + rect.height / 2 - height / 2;
      const endScale = Math.min(rect.width / width, rect.height / height);

      triggerScale.set(withTiming(endScale, animationConfig));
      triggerTranslateX.set(withTiming(endX, animationConfig));
      triggerTranslateY.set(withTiming(endY, animationConfig));
      triggerOpacity.set(
        withTiming(0, animationConfig, (finished) => {
          if (finished && onDismiss) {
            scheduleOnRN(onDismiss);
          }
        }),
      );
    },
    [
      animationConfig,
      height,
      onDismiss,
      triggerOpacity,
      triggerScale,
      triggerTranslateX,
      triggerTranslateY,
      width,
    ],
  );

  const dismissWithoutTrigger = useCallback(() => {
    if (onDismiss) {
      scheduleOnRN(onDismiss);
    }
  }, [onDismiss]);

  const handleDismiss = useCallback(() => {
    if (isPageTransitioningRef.current) {
      return;
    }

    scheduleOnUI(stopPanInertia);
    onDismissStart?.();

    const dismissTargetIndex = pendingIndexRef.current;
    const indexedTriggerNode = registry.getIndexedTriggerNode(id, dismissTargetIndex);

    if (indexedTriggerNode && typeof indexedTriggerNode.measure === 'function') {
      indexedTriggerNode.measure((_x, _y, measuredWidth, measuredHeight, pageX, pageY) => {
        const currentTriggerRect = {
          height: measuredHeight,
          width: measuredWidth,
          x: pageX,
          y: pageY,
        } satisfies TriggerRect;

        if (isValidTriggerRect(currentTriggerRect)) {
          animateDismissToRect(currentTriggerRect);
          return;
        }

        if (isValidTriggerRect(triggerRectRef.current)) {
          animateDismissToRect(triggerRectRef.current);
          return;
        }

        dismissWithoutTrigger();
      });
      return;
    }

    if (isValidTriggerRect(triggerRectRef.current)) {
      animateDismissToRect(triggerRectRef.current);
      return;
    }

    dismissWithoutTrigger();
  }, [
    stopPanInertia,
    animateDismissToRect,
    dismissWithoutTrigger,
    id,
    isPageTransitioningRef,
    onDismissStart,
  ]);

  const finishSwipeDismiss = useCallback(
    (revision: number) => {
      if (pagingModeRef.current.revision === revision) {
        handleDismiss();
      }
    },
    [handleDismiss],
  );

  // Keep recognizers stable across zoom changes; choose ownership at touch-down
  // on the UI thread instead of toggling enabled mid-touch through React state.
  const dismissGesture = useMemo(() => {
    const canDismiss = !isTriggerOpening && !isPinching && dismissOptions.enabled;
    const resetDismissTranslation = () => {
      'worklet';
      cancelAnimation(dismissTranslation);
      dismissTranslation.set(0);
    };

    const pan = Gesture.Pan()
      .minDistance(10)
      .maxPointers(1)
      .averageTouches(true)
      .activeCursor('grabbing');

    if (isVerticalPaging) {
      pan.activeOffsetX([-10, 10]).failOffsetY([-10, 10]);
    } else {
      pan.activeOffsetY([-10, 10]).failOffsetX([-10, 10]);
    }

    return pan
      .withRef(dismissGestureRef)
      .enabled(canDismiss)
      .onTouchesDown((event, stateManager) => {
        'worklet';
        const mode = activePagingMode.get();
        if (mode.vertical !== isVerticalPaging) {
          stateManager.fail();
          return;
        }
        if (event.numberOfTouches > 1) {
          nativeInteractionHadMultipleTouches.set(true);
          suppressNativeTap.set(true);
          if (dismissTouchRevision.get() === mode.revision) {
            resetDismissTranslation();
          }
          dismissTouchRevision.set(null);
          stateManager.fail();
          return;
        }
        if (event.numberOfTouches !== 1) {
          return;
        }
        if (scale.get() > 1 && tapZoomTarget.get() !== 1) {
          stateManager.fail();
          return;
        }
        dismissTouchRevision.set(mode.revision);
        nativeInteractionHadMultipleTouches.set(false);
      })
      .onStart(() => {
        'worklet';
        if (!isCurrentPagingTouch(dismissTouchRevision.get())) {
          return;
        }
        finishPendingZoomOut();
        suppressNativeTap.set(true);
      })
      .onUpdate((event) => {
        'worklet';
        if (
          !isCurrentPagingTouch(dismissTouchRevision.get()) ||
          nativeInteractionHadMultipleTouches.get() ||
          pageTransitionLocked.get()
        ) {
          return;
        }

        const translation = isVerticalPaging ? event.translationX : event.translationY;
        dismissTranslation.set(translation / dismissOptions.resistance);
      })
      .onEnd((event, success) => {
        'worklet';
        const revision = dismissTouchRevision.get();
        if (!success || revision === null || !isCurrentPagingTouch(revision)) {
          return;
        }
        if (nativeInteractionHadMultipleTouches.get() || pageTransitionLocked.get()) {
          resetDismissTranslation();
          return;
        }

        const translation = isVerticalPaging ? event.translationX : event.translationY;
        if (
          canDismiss &&
          shouldDismissByDirection(translation, dismissOptions.threshold, dismissDirection)
        ) {
          scheduleOnRN(finishSwipeDismiss, revision);
          return;
        }

        dismissTranslation.set(withSpring(0, PAGE_SPRING_CONFIG));
      })
      .onFinalize((_event, success) => {
        'worklet';
        if (!isCurrentPagingTouch(dismissTouchRevision.get())) {
          return;
        }
        dismissTouchRevision.set(null);
        if ((!success || nativeInteractionHadMultipleTouches.get()) && scale.get() <= 1) {
          resetDismissTranslation();
        }
      });
  }, [
    activePagingMode,
    dismissDirection,
    dismissOptions,
    dismissTouchRevision,
    dismissTranslation,
    finishPendingZoomOut,
    finishSwipeDismiss,
    tapZoomTarget,
    isPinching,
    isTriggerOpening,
    isVerticalPaging,
    isCurrentPagingTouch,
    nativeInteractionHadMultipleTouches,
    pageTransitionLocked,
    scale,
    suppressNativeTap,
  ]);

  const getCurrentTapTarget = useCallback((): { index: number; item: ItemT } | null => {
    const index = pendingIndexRef.current;

    if (index < 0 || index >= dataRef.current.length || !(index in dataRef.current)) {
      return null;
    }

    return { index, item: dataRef.current[index] as ItemT };
  }, []);

  const isWebInteractionLocked = useCallback(
    () => isPageTransitioningRef.current || pageTransitionLocked.get(),
    [isPageTransitioningRef, pageTransitionLocked],
  );

  const emitSingleTap = useCallback<EmitSingleTap<ItemT>>(
    (x, y, tapTarget) => {
      if (isPageTransitioningRef.current) {
        return;
      }

      const target = tapTarget ?? getCurrentTapTarget();

      if (!target) {
        return;
      }

      const { index: targetIndex, item: targetItem } = target;

      if (targetIndex < 0) {
        return;
      }

      managerRef.current?.emitTap({ kind: 'single', x, y, index: targetIndex });
      onSingleTapRef.current?.({ x, y, index: targetIndex, item: targetItem });
    },
    [getCurrentTapTarget, isPageTransitioningRef],
  );

  const singleTapGesture = useMemo(
    () =>
      Gesture.Tap()
        .enabled(enableNativeTapGestures)
        .numberOfTaps(1)
        .maxDistance(NATIVE_TAP_MAX_DISTANCE)
        .onTouchesDown((event, stateManager) => {
          if (event.numberOfTouches === 1) {
            nativeInteractionHadMultipleTouches.set(false);
            suppressNativeTap.set(false);
            return;
          }

          nativeInteractionHadMultipleTouches.set(true);
          suppressNativeTap.set(true);
          stateManager.fail();
        })
        .onEnd((event, success) => {
          if (!success || pageTransitionLocked.get() || suppressNativeTap.get()) {
            return;
          }

          scheduleOnRN(emitSingleTap, event.x, event.y);
        }),
    [emitSingleTap, nativeInteractionHadMultipleTouches, pageTransitionLocked, suppressNativeTap],
  );

  const doubleTapGesture = useMemo(
    () =>
      Gesture.Tap()
        .enabled(enableDoubleTapZoom && enableNativeTapGestures)
        .numberOfTaps(2)
        .maxDistance(NATIVE_TAP_MAX_DISTANCE)
        .onTouchesDown((event, stateManager) => {
          if (event.numberOfTouches === 1) {
            return;
          }

          nativeInteractionHadMultipleTouches.set(true);
          suppressNativeTap.set(true);
          stateManager.fail();
        })
        .onEnd((event) => {
          if (pageTransitionLocked.get() || suppressNativeTap.get()) {
            return;
          }

          applyTapZoomAtPoint({
            tapZoomTarget,
            contentHeight: contentHeight.get(),
            contentWidth: contentWidth.get(),
            x: event.x,
            y: event.y,
            width,
            height,
            maxZoomScale,
            scale,
            translateX,
            translateY,
          });
        }),
    [
      tapZoomTarget,
      contentHeight,
      contentWidth,
      enableDoubleTapZoom,
      height,
      maxZoomScale,
      nativeInteractionHadMultipleTouches,
      pageTransitionLocked,
      scale,
      suppressNativeTap,
      translateX,
      translateY,
      width,
    ],
  );

  const tapGesture = useMemo(
    () => Gesture.Exclusive(doubleTapGesture, singleTapGesture),
    [doubleTapGesture, singleTapGesture],
  );

  const zoomPinchGesture = useMemo(
    () =>
      Gesture.Pinch()
        .enabled(enablePinchZoom)
        .onTouchesDown((event) => {
          if (event.numberOfTouches === 2) {
            stopPanInertia();
            nativeInteractionHadMultipleTouches.set(true);
            suppressNativeTap.set(true);
            scheduleOnRN(setIsPinching, true);
          }
        })
        .onStart((event) => {
          if (pageTransitionLocked.get()) {
            return;
          }

          stopPanInertia();
          const currentScale = scale.get();

          nativeInteractionHadMultipleTouches.set(true);
          suppressNativeTap.set(true);
          startScale.set(currentScale);

          if (currentScale <= 1) {
            cancelAnimation(translateX);
            cancelAnimation(translateY);
            translateX.set(0);
            translateY.set(0);
          }

          initialTranslateX.set(translateX.get());
          initialTranslateY.set(translateY.get());
          startFocalX.set(event.focalX);
          startFocalY.set(event.focalY);
          lastFocalX.set(event.focalX);
          lastFocalY.set(event.focalY);
          hasActiveFocal.set(false);
        })
        .onUpdate((event) => {
          if (pageTransitionLocked.get()) {
            return;
          }

          const initialScale = startScale.get();
          const newScale = initialScale * event.scale;

          scale.set(newScale);

          if (newScale <= 1) {
            translateX.set(withTiming(0));
            translateY.set(withTiming(0));
            return;
          }

          const threshold = 50;

          if (
            shouldAcceptFocalPoint({
              focalX: event.focalX,
              focalY: event.focalY,
              hasActiveFocal: hasActiveFocal.get(),
              lastFocalX: lastFocalX.get(),
              lastFocalY: lastFocalY.get(),
              threshold,
            })
          ) {
            if (!hasActiveFocal.get()) {
              startFocalX.set(event.focalX);
              startFocalY.set(event.focalY);
            }

            lastFocalX.set(event.focalX);
            lastFocalY.set(event.focalY);
            hasActiveFocal.set(true);
          }

          const nextLastFocalX = lastFocalX.get();
          const nextLastFocalY = lastFocalY.get();

          const { translateX: newTranslateX, translateY: newTranslateY } =
            calculateFocalPointTranslation({
              currentFocalX: nextLastFocalX,
              currentFocalY: nextLastFocalY,
              height,
              initialScale,
              initialTranslateX: initialTranslateX.get(),
              initialTranslateY: initialTranslateY.get(),
              nextScale: newScale,
              startFocalX: startFocalX.get(),
              startFocalY: startFocalY.get(),
              width,
            });

          const { translateX: constrainedTranslateX, translateY: constrainedTranslateY } =
            constrainTranslation({
              scale: newScale,
              translateX: newTranslateX,
              translateY: newTranslateY,
            });

          translateX.set(constrainedTranslateX);
          translateY.set(constrainedTranslateY);
        })
        .onEnd(() => {
          if (pageTransitionLocked.get()) {
            return;
          }

          const currentScale = scale.get();

          if (currentScale > maxZoomScale) {
            const focalX = hasActiveFocal.get() ? lastFocalX.get() : width / 2;
            const focalY = hasActiveFocal.get() ? lastFocalY.get() : height / 2;
            const { translateX: targetTranslateX, translateY: targetTranslateY } =
              calculateFocalPointTranslation({
                currentFocalX: focalX,
                currentFocalY: focalY,
                height,
                initialScale: currentScale,
                initialTranslateX: translateX.get(),
                initialTranslateY: translateY.get(),
                nextScale: maxZoomScale,
                startFocalX: focalX,
                startFocalY: focalY,
                width,
              });
            const { translateX: constrainedTranslateX, translateY: constrainedTranslateY } =
              constrainTranslation({
                scale: maxZoomScale,
                translateX: maxZoomScale <= 1 ? 0 : targetTranslateX,
                translateY: maxZoomScale <= 1 ? 0 : targetTranslateY,
              });
            const settleConfig = {
              duration: 300,
              easing: Easing.bezier(0.25, 0.1, 0.25, 1),
            };

            scale.set(withTiming(maxZoomScale, settleConfig));
            translateX.set(withTiming(constrainedTranslateX, settleConfig));
            translateY.set(withTiming(constrainedTranslateY, settleConfig));

            return;
          }

          if (currentScale < 1) {
            scale.set(
              withTiming(1, {
                duration: 300,
                easing: Easing.bezier(0.25, 0.1, 0.25, 1),
              }),
            );
            translateX.set(withTiming(0));
            translateY.set(withTiming(0));
            initialTranslateX.set(withTiming(0));
            initialTranslateY.set(withTiming(0));
            hasActiveFocal.set(false);
            return;
          }

          const { translateX: constrainedTranslateX, translateY: constrainedTranslateY } =
            constrainTranslation({
              scale: currentScale,
              translateX: translateX.get(),
              translateY: translateY.get(),
            });

          translateX.set(withTiming(constrainedTranslateX));
          translateY.set(withTiming(constrainedTranslateY));
        })
        .onTouchesUp(() => {
          scheduleOnRN(setIsPinching, false);
        })
        .onFinalize(() => {
          hasActiveFocal.set(false);
          scheduleOnRN(setIsPinching, false);
        }),
    [
      stopPanInertia,
      scale,
      enablePinchZoom,
      maxZoomScale,
      translateX,
      translateY,
      startScale,
      initialTranslateX,
      initialTranslateY,
      width,
      height,
      constrainTranslation,
      lastFocalX,
      lastFocalY,
      startFocalX,
      startFocalY,
      hasActiveFocal,
      nativeInteractionHadMultipleTouches,
      pageTransitionLocked,
      suppressNativeTap,
    ],
  );

  const zoomPanGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(enablePanWhenZoomed && !isPinching)
        .maxPointers(1)
        .activeCursor('grabbing')
        .averageTouches(true)
        .onTouchesDown((event, stateManager) => {
          const mode = activePagingMode.get();
          if (mode.vertical !== isVerticalPaging) {
            stateManager.fail();
            return;
          }
          stopPanInertia();
          if (event.numberOfTouches > 1) {
            cancelEdgeHandoff();
            nativeInteractionHadMultipleTouches.set(true);
            suppressNativeTap.set(true);
            zoomPanTouchRevision.set(null);
            stateManager.fail();
            return;
          }
          if (event.numberOfTouches !== 1) {
            return;
          }
          if (scale.get() <= 1 || tapZoomTarget.get() === 1) {
            stateManager.fail();
            return;
          }
          zoomPanTouchRevision.set(mode.revision);
          nativeInteractionHadMultipleTouches.set(false);
        })
        .onBegin(() => {
          if (nativeInteractionHadMultipleTouches.get() || pageTransitionLocked.get()) {
            return;
          }

          stopPanInertia();
          initialTranslateX.set(translateX.get());
          initialTranslateY.set(translateY.get());
          const bounded = constrainTranslation({
            scale: scale.get(),
            translateX: translateX.get(),
            translateY: translateY.get(),
          });
          panOverflowX.set(translateX.get() - bounded.translateX);
          panOverflowY.set(translateY.get() - bounded.translateY);
        })
        .onStart(() => {
          if (isCurrentPagingTouch(zoomPanTouchRevision.get())) {
            suppressNativeTap.set(true);
          }
        })
        .onUpdate((event) => {
          if (
            !isCurrentPagingTouch(zoomPanTouchRevision.get()) ||
            nativeInteractionHadMultipleTouches.get() ||
            pageTransitionLocked.get()
          ) {
            return;
          }

          const currentScale = scale.get();

          if (currentScale > 1) {
            const newTranslateX = initialTranslateX.get() + event.translationX;
            const newTranslateY = initialTranslateY.get() + event.translationY;

            const { translateX: constrainedTranslateX, translateY: constrainedTranslateY } =
              constrainTranslation({
                scale: currentScale,
                overflowX: panOverflowX.get(),
                overflowY: panOverflowY.get(),
                translateX: newTranslateX,
                translateY: newTranslateY,
              });

            const alongPaging = isVerticalPaging ? translateY : translateX;
            const acrossPaging = isVerticalPaging ? translateX : translateY;
            alongPaging.set(isVerticalPaging ? constrainedTranslateY : constrainedTranslateX);

            if (edgeHandoffEnabled && rotation.get() % 360 === 0) {
              const wasHandingOff = edgeHandoffActive.get();
              const overshoot = isVerticalPaging
                ? newTranslateY - constrainedTranslateY
                : newTranslateX - constrainedTranslateX;
              const dragX = Math.abs(event.translationX);
              const dragY = Math.abs(event.translationY);
              updateEdgeHandoff(
                getEdgeHandoffDistance(overshoot, edgeHandoffThreshold),
                isVerticalPaging ? dragY > dragX : dragX > dragY,
              );

              if (wasHandingOff || edgeHandoffActive.get()) {
                if (!wasHandingOff) {
                  cancelAnimation(acrossPaging);
                }
                // Preserve the cross-axis position even on the sample that ends the handoff.
                const acrossStart = isVerticalPaging ? initialTranslateX : initialTranslateY;
                const acrossTravel = isVerticalPaging ? event.translationX : event.translationY;
                acrossStart.set(acrossPaging.get() - acrossTravel);
                return;
              }
            }

            acrossPaging.set(isVerticalPaging ? constrainedTranslateX : constrainedTranslateY);
          }
        })
        .onEnd((event, success) => {
          if (
            !success ||
            !isCurrentPagingTouch(zoomPanTouchRevision.get()) ||
            nativeInteractionHadMultipleTouches.get() ||
            pageTransitionLocked.get()
          ) {
            return;
          }
          const itemVelocityAlongPaging = releaseEdgeHandoff(event.velocityX, event.velocityY);
          startPanInertia(
            isVerticalPaging ? event.velocityX : (itemVelocityAlongPaging ?? event.velocityX),
            isVerticalPaging ? (itemVelocityAlongPaging ?? event.velocityY) : event.velocityY,
          );
        })
        .onFinalize((_event, success) => {
          if (!isCurrentPagingTouch(zoomPanTouchRevision.get())) {
            return;
          }
          zoomPanTouchRevision.set(null);
          cancelEdgeHandoff();
          // A tap zoom owns the translations once it starts; a late pan failure
          // must not replace that animation with an overscroll return.
          if (
            success ||
            tapZoomTarget.get() !== null ||
            nativeInteractionHadMultipleTouches.get() ||
            pageTransitionLocked.get()
          ) {
            return;
          }
          const bounded = constrainTranslation({
            scale: scale.get(),
            translateX: translateX.get(),
            translateY: translateY.get(),
          });
          if (bounded.translateX !== translateX.get() || bounded.translateY !== translateY.get()) {
            startPanInertia(0, 0);
          }
        }),
    [
      activePagingMode,
      tapZoomTarget,
      cancelEdgeHandoff,
      edgeHandoffActive,
      edgeHandoffEnabled,
      edgeHandoffThreshold,
      isVerticalPaging,
      isCurrentPagingTouch,
      releaseEdgeHandoff,
      rotation,
      updateEdgeHandoff,
      startPanInertia,
      stopPanInertia,
      translateX,
      translateY,
      enablePanWhenZoomed,
      isPinching,
      scale,
      panOverflowX,
      panOverflowY,
      initialTranslateX,
      initialTranslateY,
      constrainTranslation,
      nativeInteractionHadMultipleTouches,
      pageTransitionLocked,
      suppressNativeTap,
      zoomPanTouchRevision,
    ],
  );

  const zoomGesture = useMemo(
    () => Gesture.Exclusive(zoomPanGesture, tapGesture),
    [zoomPanGesture, tapGesture],
  );

  const onWebClick = useWebClickHandler({
    tapZoomTarget,
    clearPendingWebSingleTap,
    contentHeight,
    contentWidth,
    emitSingleTap,
    enableDoubleTapZoom,
    getCurrentTapTarget,
    height,
    maxZoomScale,
    scale,
    scheduleWebSingleTap,
    isInteractionLocked: isWebInteractionLocked,
    translateX,
    translateY,
    width,
  });

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: triggerOpacity.get(),
    transform: [
      { translateX: triggerTranslateX.get() },
      { translateY: triggerTranslateY.get() },
      { scale: triggerScale.get() },

      { translateY: translateY.get() },
      { translateX: translateX.get() },
      { scale: scale.get() },
      { rotate: `${rotation.get()}deg` },
    ],
  }));

  const backdropStyle = useAnimatedStyle(
    () => {
      const baseOpacity = triggerOpacity.get();

      if (!dismissOptions.fadeBackdrop || scale.get() !== 1) {
        return { opacity: baseOpacity };
      }

      const dismissDistance = getDismissDistance(dismissTranslation.get(), dismissDirection);
      const dismissOpacity = interpolate(dismissDistance, [0, 200], [1, 0], 'clamp');

      return { opacity: baseOpacity * dismissOpacity };
    },
    Platform.OS === 'web'
      ? [dismissDirection, dismissOptions.fadeBackdrop, dismissTranslation]
      : undefined,
  );

  return {
    animatedStyle,
    backdropStyle,
    centerVirtualIndex: renderCenterVirtualIndex,
    currentIndex: renderCurrentIndex,
    dataLength,
    dismissGesture,
    handleDismiss,
    pagingDirection,
    pagingGesture,
    isPinching,
    isRotated,
    isZoomed,
    onWebClick,
    pageStride,
    renderWindowSlots,
    visualPage,
    setItemDimensions,
    zoomGesture,
    zoomPinchGesture,
  };
};
