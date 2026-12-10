---
'react-native-gesture-image-viewer': patch
---

Correct the minimum React Native peer requirement to 0.78 to match Reanimated 4's supported range.

Apply absolute-fill styles through style arrays so the viewer source type-checks on React Native 0.78. Gesture Handler 2 remains supported with compatible React Native, Reanimated, and Worklets versions.
