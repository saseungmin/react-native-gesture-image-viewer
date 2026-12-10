import { Gesture, type GestureType } from 'react-native-gesture-handler';

type ComposedGesture = ReturnType<typeof Gesture.Race>;

type GestureViewerGestures = {
  dismissGesture: GestureType;
  horizontalPagingGesture: GestureType;
  zoomGesture: ComposedGesture;
  zoomPinchGesture: GestureType;
};

export function composeGestureViewerGestures({
  dismissGesture,
  horizontalPagingGesture,
  zoomGesture,
  zoomPinchGesture,
}: GestureViewerGestures): ComposedGesture {
  return Gesture.Simultaneous(
    zoomPinchGesture,
    Gesture.Race(dismissGesture, horizontalPagingGesture, zoomGesture),
  );
}
