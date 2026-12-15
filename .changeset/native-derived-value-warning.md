---
'react-native-gesture-image-viewer': patch
---

Fix a Reanimated development warning on iOS and Android by passing the `useDerivedValue` dependency array only on web in `useGestureViewerAnimatedState`.
