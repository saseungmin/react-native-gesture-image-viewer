import { useMemo } from 'react';
import { Gesture } from 'react-native-gesture-handler';

import { composeGestureViewerGestures } from './gestureViewerGestures';
import type { PanActions, ViewerGestures } from './panActions';

function nativePan({ enabled, onTouchDown, onStart, onUpdate, onEnd, onFinalize }: PanActions) {
  return Gesture.Pan()
    .enabled(enabled)
    .maxPointers(1)
    .averageTouches(true)
    .activeCursor('grabbing')
    .onTouchesDown((event, manager) => {
      if (!onTouchDown(event.numberOfTouches)) {
        manager.fail();
      }
    })
    .onStart(onStart)
    .onUpdate(onUpdate)
    .onEnd(onEnd)
    .onFinalize((_, success) => onFinalize(success));
}

export function createPagingGesture(paging: PanActions, isZoomed: boolean) {
  return nativePan({ ...paging, enabled: paging.enabled && !isZoomed })
    .minDistance(10)
    .activeOffsetX([-10, 10])
    .failOffsetY([-10, 10]);
}

export function useGestureViewerGestures({
  paging,
  isZoomed,
  dismiss,
  zoom,
  tapGesture,
  zoomPinchGesture,
}: ViewerGestures) {
  const horizontalPagingGesture = useMemo(
    () => createPagingGesture(paging, isZoomed),
    [paging, isZoomed],
  );
  const dismissGesture = useMemo(
    () => nativePan(dismiss).minDistance(10).activeOffsetY([-10, 10]).failOffsetX([-10, 10]),
    [dismiss],
  );
  const zoomGesture = useMemo(
    () => Gesture.Exclusive(nativePan(zoom).onBegin(zoom.onBegin), tapGesture),
    [zoom, tapGesture],
  );
  const gesture = useMemo(
    () =>
      composeGestureViewerGestures({
        dismissGesture,
        horizontalPagingGesture,
        zoomGesture,
        zoomPinchGesture,
      }),
    [dismissGesture, horizontalPagingGesture, zoomGesture, zoomPinchGesture],
  );
  return { gesture, horizontalPagingGesture, dismissGesture, zoomGesture };
}
