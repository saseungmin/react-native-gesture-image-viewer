---
'react-native-gesture-image-viewer': patch
---

Correct the minimum React Native peer requirement to 0.78 to match Reanimated 4's supported range. [Reanimated compatibility table](https://docs.swmansion.com/react-native-reanimated/docs/guides/compatibility/)

Apply absolute-fill styles through style arrays so the viewer source type-checks on React Native 0.78. Update view ref and gesture composition types for React Native 0.88 and Gesture Handler 3.

Verified source types and viewer integration on React Native 0.78.3 with Gesture Handler 2.24.0. The Expo SDK 58 example was verified on React Native 0.88.2 with Gesture Handler 3.3.0.
