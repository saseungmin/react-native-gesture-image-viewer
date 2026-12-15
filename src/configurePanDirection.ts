import type { RefObject } from 'react';
import { Platform } from 'react-native';
import type {
  Gesture,
  GestureStateChangeEvent,
  PanGestureHandlerEventPayload,
} from 'react-native-gesture-handler';

const PAN_THRESHOLD = 10;

type Axis = 'horizontal' | 'vertical';

// RNGH can replace callbacks without replaying onBegin/onStart during a drag.
export type WebPanSession = {
  startX: number;
  startY: number;
  activation?: GestureStateChangeEvent<PanGestureHandlerEventPayload>;
  axis?: Axis;
};

export function configurePanDirection(
  pan: ReturnType<typeof Gesture.Pan>,
  direction: Axis,
  session: RefObject<WebPanSession | null>,
) {
  if (Platform.OS !== 'web') {
    const offsets: [number, number] = [-PAN_THRESHOLD, PAN_THRESHOLD];
    pan.minDistance(PAN_THRESHOLD);
    return direction === 'horizontal'
      ? pan.activeOffsetX(offsets).failOffsetY(offsets)
      : pan.activeOffsetY(offsets).failOffsetX(offsets);
  }

  // RNGH only sends out-of-bounds moves to active pans. Let both web pans
  // activate automatically, then forward events only to the dominant axis.
  const { onStart, onUpdate, onEnd, onFinalize } = pan.handlers;
  return pan
    .minDistance(PAN_THRESHOLD)
    .onBegin(({ absoluteX, absoluteY }) => {
      session.current = { startX: absoluteX, startY: absoluteY };
    })
    .onStart((event) => {
      const drag = session.current;
      if (drag) drag.activation = event;
    })
    .onUpdate((event) => {
      const drag = session.current;
      if (!drag?.activation) return;

      // Web resets translation at activation, including on a one-move swipe.
      const translationX = event.translationX + (drag.activation.absoluteX - drag.startX);
      const translationY = event.translationY + (drag.activation.absoluteY - drag.startY);
      if (!drag.axis) {
        const dx = Math.abs(translationX);
        const dy = Math.abs(translationY);
        if (Math.max(dx, dy) <= PAN_THRESHOLD || dx === dy) return;
        drag.axis = dx > dy ? 'horizontal' : 'vertical';
        if (drag.axis === direction) onStart?.(drag.activation);
      }
      if (drag.axis === direction) onUpdate?.({ ...event, translationX, translationY });
    })
    .onEnd((event, success) => {
      const drag = session.current;
      if (!success || !drag?.activation || drag.axis !== direction) return;
      onEnd?.(
        {
          ...event,
          translationX: event.translationX + (drag.activation.absoluteX - drag.startX),
          translationY: event.translationY + (drag.activation.absoluteY - drag.startY),
        },
        success,
      );
    })
    .onFinalize((event, success) => {
      session.current = null;
      onFinalize?.(event, success);
    });
}
