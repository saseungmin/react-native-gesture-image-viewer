---
'react-native-gesture-image-viewer': patch
---

Settle a pinch released just above the fitted scale (less than 5% above it) back to fitted. Such an image looked fitted but still counted as zoomed, so swiping to the next item did nothing until it was pinched again.
