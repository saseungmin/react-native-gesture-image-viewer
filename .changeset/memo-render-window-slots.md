---
'react-native-gesture-image-viewer': patch
---

Skip `renderItem` for slots whose props did not change. Pinching or double-tap zooming no longer reruns `renderItem` for every slot in the render window, and a page turn only reruns the slots whose item or `isActive` changed. `renderItem` still reruns for every slot when its identity changes.
