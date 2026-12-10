---
'react-native-gesture-image-viewer': minor
---

Add `useGestureViewerPagePosition` to follow the viewer's page position continuously on the UI thread, for page indicators that move with the finger during a swipe.

```tsx
const position = useGestureViewerPagePosition();

const style = useAnimatedStyle(() => ({
  // Without enableLoop; with it, measure the distance around the loop.
  opacity: interpolate(Math.abs(position.value - index), [0, 1], [1, 0.4], 'clamp'),
}));
```

The value is the fractional index of the item in view. With `enableLoop` it wraps into `[0, totalCount)`. Nothing is computed unless the hook is used.
