---
'react-native-gesture-image-viewer': patch
---

Fix missed fast and diagonal swipes on web. A single pan now tracks the full drag distance and keeps the initial direction through rerenders and resizes.
