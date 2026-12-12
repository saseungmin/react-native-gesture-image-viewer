---
'react-native-gesture-image-viewer': minor
---

Add opt-in `resetOnPinchEnd` to animate back to scale `1` and the center when a pinch ends or is cancelled, preserving rotation.

```tsx
<GestureViewer data={images} renderItem={renderImage} resetOnPinchEnd />
```

The default is `false`. Requires `enablePinchZoom`. Double-tap zoom remains configurable through `enableDoubleTapZoom`; a later pinch returns the image to scale `1` when released. A new pinch during the return continues from the current transform, and a double tap zooms in again.
