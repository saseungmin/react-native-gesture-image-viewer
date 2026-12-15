import type { Gesture, PanGestureHandlerEventPayload } from 'react-native-gesture-handler';

export type PanActions = {
  enabled: boolean;
  onTouchDown: (touches: number) => boolean;
  onStart: () => void;
  onUpdate: (event: Pick<PanGestureHandlerEventPayload, 'translationX' | 'translationY'>) => void;
  onEnd: (
    event: Pick<
      PanGestureHandlerEventPayload,
      'translationX' | 'translationY' | 'velocityX' | 'velocityY'
    >,
    success: boolean,
  ) => void;
  onFinalize: (success: boolean) => void;
};

export type ViewerGestures = {
  isZoomed: boolean;
  finishPendingZoomOut: () => void;
  paging: PanActions;
  dismiss: PanActions;
  zoom: PanActions & { onBegin: () => void };
  tapGesture: ReturnType<typeof Gesture.Exclusive>;
  zoomPinchGesture: ReturnType<typeof Gesture.Pinch>;
};
