import { Platform } from 'react-native';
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
  if (Platform.OS === 'web') {
    return Gesture.Simultaneous(
      zoomPinchGesture,
      Gesture.Race(Gesture.Simultaneous(dismissGesture, horizontalPagingGesture), zoomGesture),
    );
  }

  return Gesture.Simultaneous(
    zoomPinchGesture,
    Gesture.Race(dismissGesture, horizontalPagingGesture, zoomGesture),
  );
}
