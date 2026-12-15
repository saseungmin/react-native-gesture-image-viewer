import { useLayoutEffect, useMemo, useRef } from 'react';
import { Gesture } from 'react-native-gesture-handler';

import type { ViewerGestures } from './panActions';

type Drag = { x: number; y: number; owner: 'zoom' | 'paging' | 'dismiss' | null };

function direction(dx: number, dy: number) {
  const x = Math.abs(dx);
  const y = Math.abs(dy);
  if (Math.max(x, y) <= 10 || x === y) {
    return null;
  }
  return x > y ? 'paging' : 'dismiss';
}

export function useGestureViewerGestures({
  paging,
  dismiss,
  zoom,
  zoomPinchGesture,
  finishPendingZoomOut,
}: ViewerGestures) {
  // RNGH may replace callbacks mid-drag without another touch-down.
  const drag = useRef<Drag | null>(null);

  // Disabling one action does not disable the shared recognizer.
  useLayoutEffect(() => {
    const owner = drag.current?.owner;
    if (!owner) {
      return;
    }
    const action = { paging, dismiss, zoom }[owner];
    if (!action.enabled) {
      drag.current = null;
      action.onFinalize(false);
    }
  }, [paging, dismiss, zoom]);

  const gesture = useMemo(() => {
    const actions = { paging, dismiss, zoom };
    const pan = Gesture.Pan()
      .enabled(paging.enabled || dismiss.enabled || zoom.enabled)
      .maxPointers(1)
      .minDistance(10)
      .activeCursor('grabbing')
      .onTouchesDown(({ numberOfTouches }, manager) => {
        if (numberOfTouches <= 1) {
          return;
        }
        const owner = drag.current?.owner;
        if (owner) {
          actions[owner].onTouchDown(numberOfTouches);
        }
        manager.fail();
      })
      .onBegin(({ absoluteX: x, absoluteY: y }) => {
        const zoomed = zoom.onTouchDown(1);
        if (!zoomed) {
          dismiss.onTouchDown(1);
          drag.current = { x, y, owner: null };
          return;
        }
        if (zoom.enabled) {
          zoom.onBegin();
          drag.current = { x, y, owner: 'zoom' };
        }
      })
      .onStart(() => {
        if (drag.current?.owner === 'zoom') {
          zoom.onStart();
        }
      })
      .onUpdate(({ absoluteX, absoluteY }) => {
        const current = drag.current;
        if (!current) {
          return;
        }
        // Web resets translation on activation. Use the actual pointer-down origin.
        const translationX = absoluteX - current.x;
        const translationY = absoluteY - current.y;
        if (!current.owner) {
          const owner = direction(translationX, translationY);
          if (!owner) {
            return;
          }
          if (!actions[owner].enabled) {
            drag.current = null;
            return;
          }
          // A zoom-out can still be animating after touch-down chose fitted mode.
          if (owner === 'paging') {
            finishPendingZoomOut();
          }
          current.owner = owner;
          actions[owner].onStart();
        }
        actions[current.owner].onUpdate({ translationX, translationY });
      })
      .onEnd(({ absoluteX, absoluteY, velocityX, velocityY }, success) => {
        const current = drag.current;
        if (!success || !current?.owner) {
          return;
        }
        actions[current.owner].onEnd(
          {
            translationX: absoluteX - current.x,
            translationY: absoluteY - current.y,
            velocityX,
            velocityY,
          },
          success,
        );
      })
      .onFinalize((_, success) => {
        const owner = drag.current?.owner;
        drag.current = null;
        if (owner) {
          actions[owner].onFinalize(success);
        }
      });
    return Gesture.Simultaneous(pan, zoomPinchGesture);
  }, [paging, dismiss, zoom, zoomPinchGesture, finishPendingZoomOut]);

  return { gesture };
}
