import { Gesture, type GestureType } from 'react-native-gesture-handler';

type ComposedGesture = ReturnType<typeof Gesture.Race>;

type GestureViewerGestures = {
  dismissGesture: GestureType;
  pagingGesture: GestureType;
  zoomGesture: ComposedGesture;
  zoomPinchGesture: GestureType;
};

export function composeGestureViewerGestures({
  dismissGesture,
  pagingGesture,
  zoomGesture,
  zoomPinchGesture,
}: GestureViewerGestures): ComposedGesture {
  return Gesture.Simultaneous(
    zoomPinchGesture,
    Gesture.Race(dismissGesture, pagingGesture, zoomGesture),
  );
}
