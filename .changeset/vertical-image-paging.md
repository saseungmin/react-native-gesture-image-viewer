---
'react-native-gesture-image-viewer': minor
---

Add opt-in vertical paging with `paging={{ direction: 'vertical' }}`. Vertical paging swipes up/down between images and left/right to dismiss. Page spacing, controller navigation, autoplay, and zoomed edge handoff follow the selected axis.

Use `paging.swipe` to configure user-driven paging in either mode. Deprecate `horizontalSwipe` while preserving its v3 horizontal behavior. Each specified `paging.swipe` field takes precedence over its legacy counterpart.

Inferred or explicitly typed vertical TypeScript calls reject `dismiss.direction`. Runtime vertical mode ignores that legacy field and uses left/right dismissal. Other dismiss settings continue to apply, including `dismiss.enabled: false`.
