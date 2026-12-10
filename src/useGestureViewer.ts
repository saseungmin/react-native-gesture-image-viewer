import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Platform, type View, useWindowDimensions } from 'react-native';
import { Gesture, type GestureType } from 'react-native-gesture-handler';
import {
  Easing,
  interpolate,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';

import type GestureViewerManager from './GestureViewerManager';
import { registry } from './GestureViewerRegistry';
import {
  type ItemDimensionsRegistry,
  pruneItemDimensionsRegistry,
  registerItemDimensions,
  resolveItemDimensions,
} from './itemDimensions';
import { scheduleInitialScroll } from './scheduleInitialScroll';
import type { GestureViewerItemDimensions, GestureViewerProps, TriggerRect } from './types';
import { useGestureViewerPaging } from './useGestureViewerPaging';
import { usePanInertia } from './usePanInertia';
import {
  clampIndex,
  clampTranslationToBounds,
  createScrollAction,
  getLoopAdjustedIndex,
  getLoopPhysicalIndex,
  resolveGeometrySyncTranslationMode,
} from './utils';
import { animateZoom } from './utils/animateZoom';
import { getDismissDistance, shouldDismissByDirection } from './utils/dismiss';
import { applyTapZoomAtPoint, finishTapZoomOut } from './utils/tapZoom';
import { calculateFocalPointTranslation, shouldAcceptFocalPoint } from './utils/zoom';

type UseGestureViewerProps<ItemT, LC> = Omit<
  GestureViewerProps<ItemT, LC>,
  | 'renderItem'
  | 'renderContainer'
  | 'ListComponent'
  | 'listProps'
  | 'containerStyle'
  | 'backdropStyle'
  | 'enableSnapMode'
>;

type ViewerPositionSnapshot = Readonly<{
  dataLength: number;
  initialIndex: number;
  pageStride: number;
  usesLoopSentinels: boolean;
}>;

function getViewerPositionChanges(
  previous: ViewerPositionSnapshot | null,
  current: ViewerPositionSnapshot,
) {
  return {
    isInitial: previous === null,
    didDataLengthChange: previous !== null && previous.dataLength !== current.dataLength,
    didInitialIndexChange: previous !== null && previous.initialIndex !== current.initialIndex,
    didLoopLayoutChange:
      previous !== null && previous.usesLoopSentinels !== current.usesLoopSentinels,
    didPageStrideChange: previous !== null && previous.pageStride !== current.pageStride,
  };
}

function fitItemDimensions(
  dimensions: GestureViewerItemDimensions | undefined,
  viewport: GestureViewerItemDimensions,
): GestureViewerItemDimensions {
  if (!dimensions) {
    return viewport;
  }

  const fitScale = Math.min(viewport.width / dimensions.width, viewport.height / dimensions.height);

  return {
    width: dimensions.width * fitScale,
    height: dimensions.height * fitScale,
  };
}

export const useGestureViewer = <ItemT, LC>({
  data,
  initialIndex = 0,
  onDismiss,
  onSingleTap,
  width: customWidth,
  dismiss,
  enableDoubleTapZoom = true,
  enablePinchZoom = true,
  enableHorizontalSwipe = true,
  enablePanWhenZoomed = true,
  panInertia,
  enableLoop = false,
  maxZoomScale = 2,
  itemSpacing = 0,
  height: customHeight,
  id = 'default',
  onDismissStart,
  triggerAnimation,
  autoPlay = false,
  autoPlayInterval = 3000,
  getItemDimensions,
  getItemKey,
}: UseGestureViewerProps<ItemT, LC>) => {
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const width = customWidth || screenWidth;
  const height = customHeight || screenHeight;

  const dismissGestureRef = useRef<GestureType>(undefined);

  const [isZoomed, setIsZoomed] = useState(false);
  const [isRotated, setIsRotated] = useState(false);
  const [isPinching, setIsPinching] = useState(false);
  const [shouldStartTriggerAnimation, setShouldStartTriggerAnimation] = useState(false);
  const [manager, setManager] = useState<GestureViewerManager | null>(null);
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [activeTriggerNode, setActiveTriggerNode] = useState<View | null>(null);

  const listRef = useRef<any>(null);
  const triggerRectRef = useRef<TriggerRect | null>(null);
  const pendingIndexRef = useRef(initialIndex);
  const onAnimationCompleteRef = useRef(triggerAnimation?.onAnimationComplete);
  const onSingleTapRef = useRef(onSingleTap);
  const dataRef = useRef(data);
  const getItemDimensionsRef = useRef(getItemDimensions);
  const getItemKeyRef = useRef(getItemKey);
  const managerRef = useRef(manager);
  const configuredManagerRef = useRef<GestureViewerManager | null>(null);
  const itemDimensionsRef = useRef<ItemDimensionsRegistry<ItemT>>(new Map());

  const isValidTriggerRect = useCallback((rect: TriggerRect | null): rect is TriggerRect => {
    return !!rect && rect.width > 0 && rect.height > 0;
  }, []);

  const initialTranslateY = useSharedValue(0);
  const initialTranslateX = useSharedValue(0);
  const panOverflowX = useSharedValue(0);
  const panOverflowY = useSharedValue(0);
  const activePanTranslation = useSharedValue<{ x: number; y: number } | null>(null);
  const startScale = useSharedValue(1);

  const translateY = useSharedValue(0);
  const translateX = useSharedValue(0);
  const scale = useSharedValue(1);
  const tapZoomTarget = useSharedValue<number | null>(null);
  const backdropOpacity = useSharedValue(1);
  const rotation = useSharedValue(0);
  const viewportSize = useSharedValue({ width, height });
  const contentWidth = useSharedValue(width);
  const contentHeight = useSharedValue(height);

  const inertiaHadMultipleTouches = useSharedValue(false);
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
  const triggerOpacity = useSharedValue(1);

  const lastFocalX = useSharedValue(0);
  const lastFocalY = useSharedValue(0);
  const startFocalX = useSharedValue(0);
  const startFocalY = useSharedValue(0);
  const hasActiveFocal = useSharedValue(false);

  const dataLength = data?.length || 0;
  const usesLoopSentinels = enableLoop && dataLength > 1;
  const pageStride = width + itemSpacing;
  const adjustedInitialIndex = getLoopPhysicalIndex(initialIndex, dataLength, enableLoop);
  // Manager setup can rerender before a deferred list scroll runs, so each consumer tracks
  // the last committed position inputs independently.
  const managerPositionSnapshotRef = useRef<ViewerPositionSnapshot | null>(null);
  const listPositionSnapshotRef = useRef<ViewerPositionSnapshot | null>(null);
  const viewportRef = useRef({ height, width });
  const loopConfigRef = useRef({ dataLength, enableLoop });
  const activeGeometryRef = useRef<{
    contentHeight: number;
    contentWidth: number;
    height: number;
    width: number;
  } | null>(null);
  const activeGeometryIndexRef = useRef<number | null>(null);

  const syncActiveContentDimensions = useCallback(
    (logicalIndex = pendingIndexRef.current) => {
      const viewport = viewportRef.current;
      if (
        viewportSize.get().width !== viewport.width ||
        viewportSize.get().height !== viewport.height
      ) {
        viewportSize.set(viewport);
      }
      const fitted = fitItemDimensions(
        resolveItemDimensions({
          data: dataRef.current,
          getItemDimensions: getItemDimensionsRef.current,
          getItemKey: getItemKeyRef.current,
          index: logicalIndex,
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

      activeGeometryIndexRef.current = logicalIndex;

      const currentScale = scale.get();
      const translationMode = resolveGeometrySyncTranslationMode(
        previousGeometryIndex,
        logicalIndex,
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

      const { translateX: constrainedTranslateX, translateY: constrainedTranslateY } =
        clampTranslationToBounds({
          contentHeight: fitted.height,
          contentWidth: fitted.width,
          rotation: rotation.get(),
          height: viewport.height,
          scale: currentScale,
          translateX: translateX.get(),
          translateY: translateY.get(),
          width: viewport.width,
        });

      translateX.set(withTiming(constrainedTranslateX));
      translateY.set(withTiming(constrainedTranslateY));
    },
    [contentHeight, contentWidth, rotation, scale, translateX, translateY, viewportSize],
  );

  const setItemDimensions = useCallback(
    (listIndex: number, item: ItemT, dimensions: GestureViewerItemDimensions) => {
      const { dataLength: currentDataLength, enableLoop: currentEnableLoop } =
        loopConfigRef.current;
      const logicalIndex =
        currentDataLength <= 0
          ? listIndex
          : getLoopAdjustedIndex(listIndex, currentDataLength, currentEnableLoop).realIndex;
      const didUpdateDimensions = registerItemDimensions({
        data: dataRef.current,
        dimensions,
        getItemKey: getItemKeyRef.current,
        index: logicalIndex,
        item,
        registry: itemDimensionsRef.current,
      });

      if (didUpdateDimensions && logicalIndex === pendingIndexRef.current) {
        syncActiveContentDimensions(logicalIndex);
      }
    },
    [syncActiveContentDimensions],
  );

  const animationConfig = useMemo(
    () => ({
      duration: triggerAnimation?.duration ?? 300,
      easing: triggerAnimation?.easing ?? Easing.bezier(0.25, 0.1, 0.25, 1),
      reduceMotion: triggerAnimation?.reduceMotion,
    }),
    [triggerAnimation?.duration, triggerAnimation?.easing, triggerAnimation?.reduceMotion],
  );

  const dismissOptions = useMemo(
    () => ({
      direction: dismiss?.direction ?? 'down',
      enabled: dismiss?.enabled ?? true,
      fadeBackdrop: dismiss?.fadeBackdrop ?? true,
      resistance: dismiss?.resistance ?? 2,
      threshold: dismiss?.threshold ?? 80,
    }),
    [
      dismiss?.direction,
      dismiss?.enabled,
      dismiss?.threshold,
      dismiss?.resistance,
      dismiss?.fadeBackdrop,
    ],
  );

  const constrainTranslation = useCallback(
    ({
      scale: targetScale,
      translateX: targetTranslateX,
      translateY: targetTranslateY,
      overflowX,
      overflowY,
    }: {
      translateX: number;
      translateY: number;
      scale: number;
      overflowX?: number;
      overflowY?: number;
    }) => {
      'worklet';

      return clampTranslationToBounds({
        overflowX,
        overflowY,
        contentHeight: contentHeight.get(),
        contentWidth: contentWidth.get(),
        rotation: rotation.get(),
        height,
        scale: targetScale,
        translateX: targetTranslateX,
        translateY: targetTranslateY,
        width,
      });
    },
    [contentHeight, contentWidth, height, rotation, width],
  );

  const scrollTo = useCallback(
    (index: number, animated: boolean) => {
      const scrollAction = createScrollAction(listRef.current, pageStride);

      return scrollAction.scrollTo(index, animated);
    },
    [pageStride],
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

  const syncPendingIndex = useCallback(
    (nextIndex: number) => {
      if (nextIndex < 0 || nextIndex >= dataLength) {
        return;
      }

      if (nextIndex === pendingIndexRef.current) {
        return;
      }

      pendingIndexRef.current = nextIndex;
      syncActiveContentDimensions(nextIndex);
    },
    [dataLength, syncActiveContentDimensions],
  );

  const syncCurrentIndex = useCallback(
    (nextIndex: number) => {
      if (!manager || nextIndex < 0 || nextIndex >= dataLength) {
        return;
      }

      pendingIndexRef.current = nextIndex;
      syncActiveContentDimensions(nextIndex);

      const managerCurrentIndex = manager.getState().currentIndex;

      if (nextIndex === managerCurrentIndex) {
        return;
      }

      manager.setCurrentIndex(nextIndex);
      manager.notifyStateChange();
      resetTransformState();
    },
    [dataLength, manager, resetTransformState, syncActiveContentDimensions],
  );

  const emitZoomChange = useCallback((currentScale: number, prevScale: number | null) => {
    managerRef.current?.emitZoomChange(currentScale, prevScale);
  }, []);

  const emitRotationChange = useCallback((currentRotation: number, prevRotation: number | null) => {
    managerRef.current?.emitRotationChange(currentRotation, prevRotation);
  }, []);

  const onAnimationComplete = useCallback(() => {
    onAnimationCompleteRef.current?.();
  }, []);

  useAnimatedReaction(
    () => scale.get(),
    (currentScale, previousScale) => {
      if (currentScale !== previousScale) {
        scheduleOnRN(emitZoomChange, currentScale, previousScale);
      }

      scheduleOnRN(setIsZoomed, currentScale > 1);
    },
  );

  useAnimatedReaction(
    () => rotation.get(),
    (currentRotation, previousRotation) => {
      if (currentRotation !== previousRotation) {
        scheduleOnRN(emitRotationChange, currentRotation, previousRotation);
      }

      if (
        previousRotation !== null &&
        currentRotation !== previousRotation &&
        scale.get() > 1 &&
        tapZoomTarget.get() !== 1
      ) {
        panOverflowX.set(0);
        panOverflowY.set(0);
        const currentX = translateX.get();
        const currentY = translateY.get();
        const constrained = constrainTranslation({
          scale: scale.get(),
          translateX: currentX,
          translateY: currentY,
        });

        const panTranslation = activePanTranslation.get();
        if (hasActiveFocal.get()) {
          // Rebase from the last accepted sample, including movement clipped by the old bounds.
          const projected = calculateFocalPointTranslation({
            currentFocalX: lastFocalX.get(),
            currentFocalY: lastFocalY.get(),
            height,
            initialScale: startScale.get(),
            initialTranslateX: initialTranslateX.get(),
            initialTranslateY: initialTranslateY.get(),
            nextScale: scale.get(),
            startFocalX: startFocalX.get(),
            startFocalY: startFocalY.get(),
            width,
          });
          const baselineRatio = startScale.get() / scale.get();
          initialTranslateX.set(
            initialTranslateX.get() +
              (constrained.translateX - projected.translateX) * baselineRatio,
          );
          initialTranslateY.set(
            initialTranslateY.get() +
              (constrained.translateY - projected.translateY) * baselineRatio,
          );
        } else if (panTranslation !== null) {
          initialTranslateX.set(constrained.translateX - panTranslation.x);
          initialTranslateY.set(constrained.translateY - panTranslation.y);
        }
        // Ignore rounding noise so it cannot cancel an otherwise valid timing animation.
        if (Math.abs(constrained.translateX - currentX) > 0.000001) {
          translateX.set(constrained.translateX);
        }
        if (Math.abs(constrained.translateY - currentY) > 0.000001) {
          translateY.set(constrained.translateY);
        }
      }

      const currentIsRotated = currentRotation % 360 !== 0;
      const previousIsRotated = (previousRotation ?? 0) % 360 !== 0;

      if (previousRotation === null || currentIsRotated !== previousIsRotated) {
        scheduleOnRN(setIsRotated, currentIsRotated);
      }
    },
  );

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;

    const unsubscribeFromRegistry = registry.subscribeToManager(id, (managerInstance) => {
      setManager(managerInstance);
      unsubscribe = managerInstance?.subscribe((state) => {
        pendingIndexRef.current = state.currentIndex;
        setCurrentIndex(state.currentIndex);
      });
    });

    return () => {
      unsubscribeFromRegistry();
      unsubscribe?.();
    };
  }, [id]);

  useEffect(() => {
    return registry.subscribeToActiveTrigger(id, setActiveTriggerNode);
  }, [id]);

  useEffect(() => {
    const currentPositionSnapshot = {
      dataLength,
      initialIndex,
      pageStride,
      usesLoopSentinels,
    };
    const { didDataLengthChange, didInitialIndexChange, didLoopLayoutChange } =
      getViewerPositionChanges(managerPositionSnapshotRef.current, currentPositionSnapshot);

    managerPositionSnapshotRef.current = currentPositionSnapshot;

    if (!manager) {
      configuredManagerRef.current = null;
      return;
    }

    const isNewManager = configuredManagerRef.current !== manager;
    const shouldApplyInitialIndex =
      isNewManager || didInitialIndexChange || didDataLengthChange || didLoopLayoutChange;
    const shouldSyncInitialIndex =
      didInitialIndexChange ||
      didDataLengthChange ||
      didLoopLayoutChange ||
      activeGeometryIndexRef.current !== initialIndex;

    manager.setDataLength(dataLength);
    manager.setEnableHorizontalSwipe(enableHorizontalSwipe);
    manager.setPagingStride(pageStride);
    manager.setViewportWidth(width);
    manager.setHeight(height);
    manager.setZoomSharedValues({
      viewportSize,
      contentHeight,
      contentWidth,
      maxZoomScale,
      scale,
      translateX,
      translateY,
    });
    manager.setResetTransformCallback(resetTransformState);
    manager.setRotation(rotation);
    manager.setEnableLoop(enableLoop);

    if (shouldApplyInitialIndex) {
      pendingIndexRef.current = initialIndex;
      manager.setCurrentIndex(initialIndex);

      if (shouldSyncInitialIndex) {
        syncActiveContentDimensions(initialIndex);
      }
    }

    configuredManagerRef.current = manager;
    manager.notifyStateChange();
  }, [
    dataLength,
    enableHorizontalSwipe,
    initialIndex,
    manager,
    pageStride,
    width,
    maxZoomScale,
    enableLoop,
    scale,
    height,
    contentWidth,
    contentHeight,
    viewportSize,
    resetTransformState,
    syncActiveContentDimensions,
    translateX,
    translateY,
    rotation,
    usesLoopSentinels,
  ]);

  useEffect(() => {
    if (!manager || !listRef.current) {
      return;
    }

    manager.setListRef(listRef.current);
  }, [manager]);

  useEffect(() => {
    const currentPositionSnapshot = {
      dataLength,
      initialIndex,
      pageStride,
      usesLoopSentinels,
    };
    const {
      didDataLengthChange,
      didInitialIndexChange,
      didLoopLayoutChange,
      didPageStrideChange,
      isInitial: isInitialPositionRender,
    } = getViewerPositionChanges(listPositionSnapshotRef.current, currentPositionSnapshot);
    const commitPositionSnapshot = () => {
      listPositionSnapshotRef.current = currentPositionSnapshot;
    };

    const shouldResetToInitialIndex =
      isInitialPositionRender ||
      didInitialIndexChange ||
      didDataLengthChange ||
      didLoopLayoutChange;
    const shouldRealignCurrentIndex = didPageStrideChange && !shouldResetToInitialIndex;

    if (!shouldResetToInitialIndex && !shouldRealignCurrentIndex) {
      commitPositionSnapshot();
      return;
    }

    translateY.set(0);
    translateX.set(0);
    scale.set(1);
    backdropOpacity.set(1);
    startScale.set(1);
    rotation.set(0);

    if (dataLength === 0 || !listRef.current) {
      commitPositionSnapshot();
      return;
    }

    if (isInitialPositionRender && adjustedInitialIndex === 0) {
      commitPositionSnapshot();
      return;
    }

    const logicalIndex = shouldResetToInitialIndex
      ? initialIndex
      : clampIndex(
          managerRef.current?.getState().currentIndex ?? pendingIndexRef.current,
          dataLength,
        );
    const physicalIndex = getLoopPhysicalIndex(logicalIndex, dataLength, enableLoop);

    if (shouldRealignCurrentIndex) {
      pendingIndexRef.current = logicalIndex;
      syncActiveContentDimensions(logicalIndex);
    }

    if (shouldRealignCurrentIndex && physicalIndex === 0) {
      commitPositionSnapshot();
      return;
    }

    return scheduleInitialScroll(() => {
      scrollTo(physicalIndex, false);
      commitPositionSnapshot();
    });
  }, [
    adjustedInitialIndex,
    dataLength,
    enableLoop,
    initialIndex,
    pageStride,
    translateY,
    backdropOpacity,
    translateX,
    scale,
    startScale,
    rotation,
    scrollTo,
    syncActiveContentDimensions,
    usesLoopSentinels,
  ]);

  useEffect(() => {
    onAnimationCompleteRef.current = triggerAnimation?.onAnimationComplete;
  }, [triggerAnimation?.onAnimationComplete]);

  useLayoutEffect(() => {
    // Retained virtualized-cell callbacks read only the most recently committed props.
    dataRef.current = data;
    getItemDimensionsRef.current = getItemDimensions;
    getItemKeyRef.current = getItemKey;
    viewportRef.current = { height, width };
    loopConfigRef.current = { dataLength, enableLoop };
    syncActiveContentDimensions();
  }, [
    data,
    dataLength,
    enableLoop,
    getItemDimensions,
    getItemKey,
    height,
    syncActiveContentDimensions,
    width,
  ]);

  useEffect(() => {
    pruneItemDimensionsRegistry(itemDimensionsRef.current, dataLength);
  }, [dataLength]);

  useEffect(() => {
    managerRef.current = manager;
  }, [manager]);

  useEffect(() => {
    onSingleTapRef.current = onSingleTap;
  }, [onSingleTap]);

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
            scheduleOnRN(onAnimationComplete);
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
    onAnimationComplete,
  ]);

  useEffect(() => {
    if (!activeTriggerNode || typeof activeTriggerNode.measure !== 'function') {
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
        registry.clearActiveTriggerNode(id);
        return;
      }

      triggerRectRef.current = nextTriggerRect;
      triggerOpacity.set(0);
      setShouldStartTriggerAnimation(true);
      registry.clearActiveTriggerNode(id);
    });
  }, [activeTriggerNode, id, isValidTriggerRect, triggerOpacity]);

  useEffect(() => {
    return () => {
      triggerRectRef.current = null;
    };
  }, []);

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
    isValidTriggerRect,
    onDismissStart,
  ]);

  // Keep recognizers stable across zoom changes; choose ownership at touch-down
  // on the UI thread instead of toggling enabled mid-touch through React state.
  const dismissGesture = useMemo(() => {
    const canDismiss = dismissOptions.enabled;

    return Gesture.Pan()
      .minDistance(10)
      .averageTouches(true)
      .activeCursor('grabbing')
      .activeOffsetY([-10, 10])
      .failOffsetX([-10, 10])
      .withRef(dismissGestureRef)
      .enabled(canDismiss)
      .onTouchesDown((event, stateManager) => {
        if (event.numberOfTouches > 1 || (scale.get() > 1 && tapZoomTarget.get() !== 1)) {
          stateManager.fail();
        }
      })
      .onStart(() => {
        finishPendingZoomOut();
      })
      .onUpdate((event) => {
        translateY.set(event.translationY / dismissOptions.resistance);
      })
      .onEnd((event) => {
        if (
          canDismiss &&
          shouldDismissByDirection(
            event.translationY,
            dismissOptions.threshold,
            dismissOptions.direction,
          )
        ) {
          scheduleOnRN(handleDismiss);
          return;
        }

        translateY.set(
          withSpring(0, {
            damping: 50,
            energyThreshold: 6e-9,
            mass: 4,
            overshootClamping: false,
            stiffness: 600,
          }),
        );
      });
  }, [translateY, dismissOptions, handleDismiss, finishPendingZoomOut, scale, tapZoomTarget]);

  const zoomPinchGesture = useMemo(
    () =>
      Gesture.Pinch()
        .enabled(enablePinchZoom)
        .onTouchesDown((event) => {
          if (event.numberOfTouches === 2) {
            stopPanInertia();
            inertiaHadMultipleTouches.set(true);
            scheduleOnRN(setIsPinching, true);
          }
        })
        .onStart((event) => {
          stopPanInertia();
          inertiaHadMultipleTouches.set(true);
          startScale.set(scale.get());
          initialTranslateX.set(translateX.get());
          initialTranslateY.set(translateY.get());
          startFocalX.set(event.focalX);
          startFocalY.set(event.focalY);
          lastFocalX.set(event.focalX);
          lastFocalY.set(event.focalY);
          hasActiveFocal.set(false);
        })
        .onUpdate((event) => {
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

            animateZoom({
              width,
              height,
              viewportSize,
              contentWidth,
              contentHeight,
              rotation,
              scale,
              translateX,
              translateY,
              target: {
                scale: maxZoomScale,
                translateX: constrainedTranslateX,
                translateY: constrainedTranslateY,
              },
              config: settleConfig,
            });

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
      inertiaHadMultipleTouches,
      scale,
      enablePinchZoom,
      maxZoomScale,
      viewportSize,
      contentWidth,
      contentHeight,
      rotation,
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
    ],
  );

  const zoomPanGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(enablePanWhenZoomed)
        .activeCursor('grabbing')
        .averageTouches(true)
        .onTouchesDown((event, stateManager) => {
          stopPanInertia();
          if (scale.get() <= 1 || tapZoomTarget.get() === 1) {
            stateManager.fail();
            return;
          }
          // Keep v2's existing pan arbitration; only suppress inertia after multitouch.
          inertiaHadMultipleTouches.set(event.numberOfTouches > 1);
        })
        .onBegin(() => {
          stopPanInertia();
          activePanTranslation.set({ x: 0, y: 0 });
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
        .onUpdate((event) => {
          const currentScale = scale.get();

          if (currentScale > 1) {
            activePanTranslation.set({ x: event.translationX, y: event.translationY });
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

            translateX.set(constrainedTranslateX);
            translateY.set(constrainedTranslateY);
          }
        })
        .onEnd((event, success) => {
          if (!success || inertiaHadMultipleTouches.get()) {
            return;
          }
          startPanInertia(event.velocityX, event.velocityY);
        })
        .onFinalize((_event, success) => {
          activePanTranslation.set(null);
          // A tap zoom owns the translations once it starts; a late pan failure
          // must not replace that animation with an overscroll return.
          if (success || tapZoomTarget.get() !== null || inertiaHadMultipleTouches.get()) {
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
      activePanTranslation,
      tapZoomTarget,
      startPanInertia,
      stopPanInertia,
      inertiaHadMultipleTouches,
      translateX,
      translateY,
      enablePanWhenZoomed,
      scale,
      panOverflowX,
      panOverflowY,
      initialTranslateX,
      initialTranslateY,
      constrainTranslation,
    ],
  );

  const emitSingleTap = useCallback((x: number, y: number) => {
    const index = pendingIndexRef.current;
    const currentData = dataRef.current;

    if (index < 0 || index >= currentData.length) {
      return;
    }

    managerRef.current?.emitTap({ kind: 'single', x, y, index });

    const item = currentData[index];

    if (item === undefined) {
      return;
    }

    onSingleTapRef.current?.({ x, y, index, item });
  }, []);

  const singleTapGesture = useMemo(
    () =>
      Gesture.Tap()
        .enabled(Platform.OS !== 'web')
        .numberOfTaps(1)
        .onEnd((event, success) => {
          if (!success) {
            return;
          }

          scheduleOnRN(emitSingleTap, event.x, event.y);
        }),
    [emitSingleTap],
  );

  const doubleTapGesture = useMemo(
    () =>
      Gesture.Tap()
        .enabled(enableDoubleTapZoom && Platform.OS !== 'web')
        .numberOfTaps(2)
        .onEnd((event) => {
          applyTapZoomAtPoint({
            tapZoomTarget,
            viewportSize,
            contentHeight,
            contentWidth,
            rotation,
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
      viewportSize,
      contentHeight,
      contentWidth,
      rotation,
      enableDoubleTapZoom,
      height,
      maxZoomScale,
      scale,
      translateX,
      translateY,
      width,
    ],
  );

  const tapGesture = useMemo(
    () => Gesture.Exclusive(doubleTapGesture, singleTapGesture),
    [doubleTapGesture, singleTapGesture],
  );

  const zoomGesture = useMemo(
    () => Gesture.Race(zoomPinchGesture, Gesture.Exclusive(zoomPanGesture, tapGesture)),
    [zoomPinchGesture, zoomPanGesture, tapGesture],
  );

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

  const backdropStyle = useAnimatedStyle(() => {
    const baseOpacity = triggerOpacity.get();

    if (!dismissOptions.fadeBackdrop || scale.get() !== 1) {
      return { opacity: baseOpacity };
    }

    const dismissDistance = getDismissDistance(translateY.get(), dismissOptions.direction);
    const dismissOpacity = interpolate(dismissDistance, [0, 200], [1, 0], 'clamp');

    return { opacity: baseOpacity * dismissOpacity };
  }, [dismissOptions.direction, dismissOptions.fadeBackdrop]);

  const nativeScrollGesture = useMemo(() => {
    return Gesture.Native().requireExternalGestureToFail(dismissGestureRef);
  }, []);

  const { activeListIndex, onMomentumScrollEnd, onScroll, onScrollBeginDrag, onWebClick } =
    useGestureViewerPaging({
      tapZoomTarget,
      adjustedInitialIndex,
      autoPlay,
      autoPlayInterval,
      viewportSize,
      contentHeight,
      contentWidth,
      currentIndex,
      dataLength,
      enableDoubleTapZoom,
      enableHorizontalSwipe,
      enableLoop,
      height,
      isRotated,
      rotation,
      isZoomed,
      itemSpacing,
      manager,
      maxZoomScale,
      onSingleTap: emitSingleTap,
      scale,
      scrollTo,
      syncCurrentIndex,
      syncPendingIndex,
      translateX,
      translateY,
      width,
    });

  return {
    activeListIndex,
    animatedStyle,
    backdropStyle,
    dataLength,
    dismissGesture,
    handleDismiss,
    isPinching,
    isRotated,

    isZoomed,
    listRef,
    nativeScrollGesture,
    onWebClick,
    onMomentumScrollEnd,
    onScroll,

    onScrollBeginDrag,
    setItemDimensions,
    zoomGesture,
  };
};
