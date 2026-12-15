---
'react-native-gesture-image-viewer': patch
---

Fix missed page swipes and dismiss gestures on web. Fast and diagonal drags follow the first clear direction, count the full distance from pointer down, and keep tracking beyond the viewer bounds.
