# react-native-gesture-image-viewer

## 3.3.0

### Minor Changes

- [#228](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/228) [`7edfe59`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/7edfe59ddf181d3fc2e8f9dc268ecea237d1a944) Thanks [@ItsMeJules](https://github.com/ItsMeJules)! - Add `useGestureViewerAnimatedState`, which returns viewer values for Reanimated worklets. Its first value, `pagePosition`, follows the viewer's page position continuously on the UI thread, for page indicators that move with the finger during a swipe.
  
  ```tsx
  const { pagePosition } = useGestureViewerAnimatedState();
  
  const style = useAnimatedStyle(() => ({
    // Without enableLoop; with it, measure the distance around the loop.
    opacity: interpolate(Math.abs(pagePosition.value - index), [0, 1], [1, 0.4], 'clamp'),
  }));
  ```
  
  `pagePosition` is the fractional index of the item in view. With `enableLoop` it wraps into `[0, totalCount)`. Nothing is computed unless the hook is used.

### Patch Changes

- [#233](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/233) [`ef18a2f`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/ef18a2f8a0eddf88a126c7c21e4dec5cb58412b0) Thanks [@ItsMeJules](https://github.com/ItsMeJules)! - Skip `renderItem` for slots whose props did not change. Pinching or double-tap zooming no longer reruns `renderItem` for every slot in the render window, and a page turn only reruns the slots whose item or `isActive` changed. `renderItem` still reruns for every slot when its identity changes.

- [#235](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/235) [`658ad20`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/658ad20e0d5e7bd54ccb956b148cc2b410d6b330) Thanks [@saseungmin](https://github.com/saseungmin)! - Fix a Reanimated development warning on iOS and Android by passing the `useDerivedValue` dependency array only on web in `useGestureViewerAnimatedState`.

## 3.2.0

### Minor Changes

- [#217](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/217) [`77d1984`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/77d1984cf478efdf9969e5443d1d7cc229ec8cb9) Thanks [@ItsMeJules](https://github.com/ItsMeJules)! - Add opt-in `edgeHandoffPaging` to let a zoomed pan continue into paging once the image reaches its edge, as in the iOS Photos app.
  
  ```tsx
  // Enable with defaults
  <GestureViewer data={images} renderItem={renderImage} edgeHandoffPaging />
  
  // Wait for 40pt of drag past the edge before the page follows
  <GestureViewer
    data={images}
    renderItem={renderImage}
    edgeHandoffPaging={{ enabled: true, threshold: 40 }}
  />
  ```
  
  Disabled by default. The drag past the edge moves the page, the existing `horizontalSwipe` thresholds decide the release, and the incoming image arrives at its fitted scale.

### Patch Changes

- [#223](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/223) [`e760d29`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/e760d2932e0dc746c209c1b17cce4059474e4b2b) Thanks [@saseungmin](https://github.com/saseungmin)! - Correct the minimum React Native peer requirement to 0.78 to match Reanimated 4's supported range. [Reanimated compatibility table](https://docs.swmansion.com/react-native-reanimated/docs/guides/compatibility/)
  
  Apply absolute-fill styles through style arrays so the viewer source type-checks on React Native 0.78. Update view ref and gesture composition types for React Native 0.88 and Gesture Handler 3.
  
  Verified source types and viewer integration on React Native 0.78.3 with Gesture Handler 2.24.0. The Expo SDK 58 example was verified on React Native 0.88.2 with Gesture Handler 3.3.0.

- [#222](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/222) [`cac2888`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/cac28884280b5c5b1c46ba8c2b56e2acbc8c90b6) Thanks [@saseungmin](https://github.com/saseungmin)! - Keep the zoomed image's vertical position fixed while the drag moves the page. With looping off, grabbing a page again while it settles at either end of the gallery now continues from its current position without a jump.

## 3.1.0

### Minor Changes

- [#210](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/210) [`b0220e9`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/b0220e97f49c8ec241b583d6e48f45431d765286) Thanks [@saseungmin](https://github.com/saseungmin)! - Add opt-in `panInertia` to let zoomed images glide and gradually stop after a drag.
  
  ```tsx
  // Enable with defaults
  <GestureViewer data={images} renderItem={renderImage} panInertia />
  
  // Customize the motion
  <GestureViewer
    data={images}
    renderItem={renderImage}
    panInertia={{ enabled: true, deceleration: 0.9998, velocityFactor: 1, rubberBandEffect: true, rubberBandFactor: 3 }}
  />
  ```
  
  Disabled by default. When enabled, it uses a longer glide with edge rubber-banding. Customize the decay, velocity multiplier, and edge response as needed.

## 3.0.0

### Major Changes

- [#177](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/177) [`660006c`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/660006c84c79d13b3d9ebda7751c2002d0f7c1a4) Thanks [@saseungmin](https://github.com/saseungmin)! - Replace the boolean `enableHorizontalSwipe` prop with configurable `horizontalSwipe` options.

  This is a breaking API change. Migrate gesture disabling from the removed boolean prop:

  ```tsx
  // Before
  <GestureViewer
    data={images}
    renderItem={renderImage}
    enableHorizontalSwipe={false}
  />

  // After
  <GestureViewer
    data={images}
    renderItem={renderImage}
    horizontalSwipe={{ enabled: false }}
  />
  ```

  The new options also allow applications to control the distance and velocity required to change pages:

  ```tsx
  <GestureViewer
    data={images}
    renderItem={renderImage}
    horizontalSwipe={{
      enabled: true,
      distanceThresholdRatio: 0.4,
      velocityThreshold: 1200,
    }}
  />
  ```

  All fields are optional. `enabled` defaults to `true`, `distanceThresholdRatio` defaults to `0.25` of the viewer width, and `velocityThreshold` defaults to `800` points per second.

  A page transition is committed when either the absolute drag distance is strictly greater than the configured width ratio or the absolute velocity is strictly greater than the configured velocity threshold. Finite non-negative values, including `0` and distance ratios greater than `1`, are supported. Invalid values fall back to their defaults.

  Setting `horizontalSwipe.enabled` to `false` disables only touch and mouse horizontal gestures. Controller navigation and autoplay continue to work.

- [#173](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/173) [`da58c6f`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/da58c6f31f7f6230023ead29326e0747cbaeda2b) Thanks [@saseungmin](https://github.com/saseungmin)! - Replace consumer-supplied list paging with an internal gesture-driven render window in v3.

  `GestureViewer` no longer depends on a consumer-provided `ScrollView`, `FlatList`, or `FlashList` to move between items. Instead, v3 owns paging internally with Reanimated shared values and a small render window around the current item.

  By default, the viewer mounts three render-window slots: previous, current, and next. When the user swipes, or when app code moves to an adjacent item with `goToIndex`, `goToNext`, or `goToPrevious`, the viewer moves the visual page first, then rebases the internal center virtual index and recalculates the mounted slots. Non-adjacent `goToIndex` calls rebase immediately because the target page is not guaranteed to be mounted inside the small render window.

  Breaking changes:

  - Removed `ListComponent`.
  - Removed `listProps`.
  - Removed `enableSnapMode`.
  - Removed `itemSpacing`; use `pageSpacing` instead.
  - Paging props that previously belonged to `FlatList`, `FlashList`, or `ScrollView` are no longer forwarded.

  New and updated APIs:

  - Added `windowSize` to control how many internal render-window slots are mounted. The value is normalized to an odd number of at least `3`.
  - Added `pageSpacing` to render visible horizontal space between pages.
  - Updated `goToIndex` to accept `goToIndex(index, { animated?: boolean })`.
  - Keep `horizontalSwipe.enabled` scoped to user gestures only. Programmatic navigation through the controller still works when horizontal swipe gestures are disabled.

  Migration example:

  ```tsx
  // v2
  <GestureViewer
    data={images}
    renderItem={renderImage}
    ListComponent={FlatList}
    listProps={{
      keyExtractor: (item) => item.id,
      initialScrollIndex: 2,
      showsHorizontalScrollIndicator: false,
    }}
    enableSnapMode
    itemSpacing={16}
  />
  ```

  ```tsx
  // v3
  <GestureViewer
    data={images}
    renderItem={renderImage}
    initialIndex={2}
    pageSpacing={16}
    windowSize={3}
  />
  ```

  Programmatic navigation example:

  ```tsx
  const controller = useGestureViewerController();

  controller.goToIndex(2);
  controller.goToIndex(2, { animated: false });
  controller.goToNext();
  controller.goToPrevious();
  ```

  Gesture lock example:

  ```tsx
  function Viewer() {
    const controller = useGestureViewerController();

    return (
      <>
        <Button title="Next" onPress={() => controller.goToNext()} />
        <GestureViewer data={images} renderItem={renderImage} horizontalSwipe={{ enabled: false }} />
      </>
    );
  }
  ```

  In the example above, users cannot swipe horizontally, but the button can still move the viewer because gesture locking and controller navigation are intentionally separated.

  Common `listProps` replacements:

  | v2 list prop or pattern                                  | v3 replacement                                                                          |
  | -------------------------------------------------------- | --------------------------------------------------------------------------------------- |
  | `initialScrollIndex`                                     | `initialIndex`                                                                          |
  | `keyExtractor`                                           | Use `getItemKey` for cached item dimensions. Render-window slots are keyed internally. |
  | `scrollToIndex(...)` through a list ref                  | `useGestureViewerController().goToIndex(...)`                                           |
  | `snapToInterval`, `pagingEnabled`, `decelerationRate`    | Removed. Paging is gesture-owned.                                                       |
  | `itemSpacing`                                            | `pageSpacing`                                                                           |
  | `windowSize`, `maxToRenderPerBatch`, `estimatedItemSize` | `windowSize` on `GestureViewer`                                                         |

### Minor Changes

- [#196](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/196) [`f24aa25`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/f24aa250ae4edaca4cd513954ee3ce9feb8c4fa9) Thanks [@saseungmin](https://github.com/saseungmin)! - Clamp zoom and pan bounds to the rendered content rect for `contain`-fitted items. Content
  smaller than the viewport stays centered, while larger content stops when its edge reaches the
  viewport edge.

  When natural dimensions are already available, provide them through `getItemDimensions`:

  ```tsx
  type ImageItem = {
    uri: string;
    width: number;
    height: number;
  };

  const getImageDimensions = (item: ImageItem) => ({
    width: item.width,
    height: item.height,
  });

  <GestureViewer
    data={images}
    getItemDimensions={getImageDimensions}
    renderItem={(item) => (
      <Image source={{ uri: item.uri }} style={styles.image} resizeMode="contain" />
    )}
  />;
  ```

  When dimensions are only known after loading, report them through `setItemDimensions` in the third
  `renderItem` argument:

  ```tsx
  <GestureViewer
    data={images}
    renderItem={(item, _index, { setItemDimensions }) => (
      <Image
        source={{ uri: item.uri }}
        style={styles.image}
        resizeMode="contain"
        onLoad={({ nativeEvent: { source } }) => {
          setItemDimensions({ width: source.width, height: source.height });
        }}
      />
    )}
  />
  ```

  Runtime dimensions reported with `setItemDimensions` take precedence over
  `getItemDimensions`. Invalid or unavailable dimensions keep the existing viewer-cell fallback, so
  both APIs are optional and existing arbitrary-content renderers remain compatible.

  If equivalent object items are recreated while v3 render-window slots are reused, provide a stable
  content key to retain their loaded dimensions:

  ```tsx
  getItemKey={(item) => item.uri}
  ```

  The same bounds apply to pinch, pan, double-tap, web, and controller zoom paths.

  Fixes [#191](https://github.com/saseungmin/react-native-gesture-image-viewer/issues/191).

- [#178](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/178) [`d6eec7c`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/d6eec7c28470c0ca4ae99877b9fb78cca9a61345) Thanks [@saseungmin](https://github.com/saseungmin)! - Expose the committed active item through the third `renderItem` argument.

  ```tsx
  <GestureViewer
    data={mediaItems}
    renderItem={(item, index, { isActive }) => <MediaItem item={item} paused={!isActive} />}
  />
  ```

  `isActive` is `true` for exactly one mounted virtual slot when data is present, including loop windows that contain duplicate logical indices. The current item remains active while an animated page transition is in progress, and the target becomes active only after the transition commits. Existing two-argument `renderItem` callbacks remain compatible.

### Patch Changes

- [#189](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/189) [`4632798`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/46327984bb2f6451db9662a3236327ae41bc07c6) Thanks [@saseungmin](https://github.com/saseungmin)! - Prevent adjacent images from bleeding into the active page when pinch zoom takes over after horizontal paging.

  Page slots now clip their contents, and an interrupted horizontal swipe snaps back to the committed page before pinch zoom updates transforms.

- [#176](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/176) [`9708b96`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/9708b966a0c487c28769e08a5e4f69b1586beab3) Thanks [@saseungmin](https://github.com/saseungmin)! - Refactor the gesture viewer's internal paging responsibilities into focused hooks without changing the public API.

  Paging shared values, transition commands, horizontal gestures, and manager bridge effects now have dedicated ownership. This keeps `useGestureViewer` focused on navigation policy and reduces the risk of inconsistent paging state during future changes.

- [#198](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/198) [`8696e63`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/8696e6319ce0853cda88f247bded2f1f6a86deba) Thanks [@saseungmin](https://github.com/saseungmin)! - Fix focal-point drift when a pinch settles back to `maxZoomScale`, while respecting
  the rendered content bounds. Keep scale and translation animations synchronized
  throughout the return.

- [#186](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/186) [`f223e29`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/f223e29793b05f12e7622d314ab4f07bed4cc34c) Thanks [@saseungmin](https://github.com/saseungmin)! - Fix gesture conflicts between pinch zoom, one-finger drags, and single taps.

  When a second finger is added during swipe-to-dismiss, horizontal paging, or panning a zoomed image, pinch zoom now takes control. Any interrupted dismiss movement resets before zooming begins.

  Single-tap callbacks are no longer triggered after pinching, swiping, or dragging. Native taps now allow at most 10 points of movement to avoid treating an attempted drag as a tap.

- [#206](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/206) [`4f599e9`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/4f599e9d331d16f2f48014f80ecd26a7f657aa60) Thanks [@saseungmin](https://github.com/saseungmin)! - Refresh the build toolchain and generated TypeScript declarations. Relative declaration
  imports now include `.js` extensions, and component return types reference `React.JSX`.
  The emitted runtime JavaScript is unchanged.

## 3.0.0-beta.5

### Patch Changes

- [#206](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/206) [`4f599e9`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/4f599e9d331d16f2f48014f80ecd26a7f657aa60) Thanks [@saseungmin](https://github.com/saseungmin)! - Refresh the build toolchain and generated TypeScript declarations. Relative declaration imports now include `.js` extensions, and component return types reference `React.JSX`.  
The emitted runtime JavaScript is unchanged.

## 3.0.0-beta.4

### Patch Changes

- [#198](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/198) [`8696e63`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/8696e6319ce0853cda88f247bded2f1f6a86deba) Thanks [@saseungmin](https://github.com/saseungmin)! - Fix focal-point drift when a pinch settles back to `maxZoomScale`, while respecting the rendered content bounds. Keep scale and translation animations synchronized throughout the return.

## 3.0.0-beta.3

### Minor Changes

- [#196](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/196) [`f24aa25`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/f24aa250ae4edaca4cd513954ee3ce9feb8c4fa9) Thanks [@saseungmin](https://github.com/saseungmin)! - Clamp zoom and pan bounds to the rendered content rect for `contain`-fitted items. Content
  smaller than the viewport stays centered, while larger content stops when its edge reaches the
  viewport edge.

  When natural dimensions are already available, provide them through `getItemDimensions`:

  ```tsx
  type ImageItem = {
    uri: string;
    width: number;
    height: number;
  };

  const getImageDimensions = (item: ImageItem) => ({
    width: item.width,
    height: item.height,
  });

  <GestureViewer
    data={images}
    getItemDimensions={getImageDimensions}
    renderItem={(item) => (
      <Image
        source={{ uri: item.uri }}
        style={styles.image}
        resizeMode="contain"
      />
    )}
  />;
  ```

  When dimensions are only known after loading, report them through `setItemDimensions` in the third
  `renderItem` argument:

  ```tsx
  <GestureViewer
    data={images}
    renderItem={(item, _index, { setItemDimensions }) => (
      <Image
        source={{ uri: item.uri }}
        style={styles.image}
        resizeMode="contain"
        onLoad={({ nativeEvent: { source } }) => {
          setItemDimensions({ width: source.width, height: source.height });
        }}
      />
    )}
  />
  ```

  Runtime dimensions reported with `setItemDimensions` take precedence over
  `getItemDimensions`. Invalid or unavailable dimensions keep the existing viewer-cell fallback, so
  both APIs are optional and existing arbitrary-content renderers remain compatible.

  If equivalent object items are recreated while v3 render-window slots are reused, provide a stable
  content key to retain their loaded dimensions:

  ```tsx
  getItemKey={(item) => item.uri}
  ```

  The same bounds apply to pinch, pan, double-tap, web, and controller zoom paths.

  Fixes [#191](https://github.com/saseungmin/react-native-gesture-image-viewer/issues/191).

## 3.0.0-beta.2

### Patch Changes

- [#189](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/189) [`4632798`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/46327984bb2f6451db9662a3236327ae41bc07c6) Thanks [@saseungmin](https://github.com/saseungmin)! - Prevent adjacent images from bleeding into the active page when pinch zoom takes over after horizontal paging.

  Page slots now clip their contents, and an interrupted horizontal swipe snaps back to the committed page before pinch zoom updates transforms.

## 3.0.0-beta.1

### Patch Changes

- [#186](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/186) [`f223e29`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/f223e29793b05f12e7622d314ab4f07bed4cc34c) Thanks [@saseungmin](https://github.com/saseungmin)! - Fix gesture conflicts between pinch zoom, one-finger drags, and single taps.

  When a second finger is added during swipe-to-dismiss, horizontal paging, or panning a zoomed image, pinch zoom now takes control. Any interrupted dismiss movement resets before zooming begins.

  Single-tap callbacks are no longer triggered after pinching, swiping, or dragging. Native taps now allow at most 10 points of movement to avoid treating an attempted drag as a tap.

## 3.0.0-beta.0

### Major Changes

- [#177](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/177) [`660006c`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/660006c84c79d13b3d9ebda7751c2002d0f7c1a4) Thanks [@saseungmin](https://github.com/saseungmin)! - Replace the boolean `enableHorizontalSwipe` prop with configurable `horizontalSwipe` options.

  This is a breaking API change. Migrate gesture disabling from the removed boolean prop:

  ```tsx
  // Before
  <GestureViewer
    data={images}
    renderItem={renderImage}
    enableHorizontalSwipe={false}
  />

  // After
  <GestureViewer
    data={images}
    renderItem={renderImage}
    horizontalSwipe={{ enabled: false }}
  />
  ```

  The new options also allow applications to control the distance and velocity required to change pages:

  ```tsx
  <GestureViewer
    data={images}
    renderItem={renderImage}
    horizontalSwipe={{
      enabled: true,
      distanceThresholdRatio: 0.4,
      velocityThreshold: 1200,
    }}
  />
  ```

  All fields are optional. `enabled` defaults to `true`, `distanceThresholdRatio` defaults to `0.25` of the viewer width, and `velocityThreshold` defaults to `800` points per second.

  A page transition is committed when either the absolute drag distance is strictly greater than the configured width ratio or the absolute velocity is strictly greater than the configured velocity threshold. Finite non-negative values, including `0` and distance ratios greater than `1`, are supported. Invalid values fall back to their defaults.

  Setting `horizontalSwipe.enabled` to `false` disables only touch and mouse horizontal gestures. Controller navigation and autoplay continue to work.

- [#173](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/173) [`da58c6f`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/da58c6f31f7f6230023ead29326e0747cbaeda2b) Thanks [@saseungmin](https://github.com/saseungmin)! - Prepare the v3 beta by replacing consumer-supplied list paging with an internal gesture-driven render window.

  `GestureViewer` no longer depends on a consumer-provided `ScrollView`, `FlatList`, or `FlashList` to move between items. Instead, v3 owns paging internally with Reanimated shared values and a small render window around the current item.

  By default, the viewer mounts three render-window slots: previous, current, and next. When the user swipes, or when app code moves to an adjacent item with `goToIndex`, `goToNext`, or `goToPrevious`, the viewer moves the visual page first, then rebases the internal center virtual index and recalculates the mounted slots. Non-adjacent `goToIndex` calls rebase immediately because the target page is not guaranteed to be mounted inside the small render window.

  Breaking changes:

  - Removed `ListComponent`.
  - Removed `listProps`.
  - Removed `enableSnapMode`.
  - Removed `itemSpacing`; use `pageSpacing` instead.
  - Paging props that previously belonged to `FlatList`, `FlashList`, or `ScrollView` are no longer forwarded.

  New and updated APIs:

  - Added `windowSize` to control how many internal render-window slots are mounted. The value is normalized to an odd number of at least `3`.
  - Added `pageSpacing` to render visible horizontal space between pages.
  - Updated `goToIndex` to accept `goToIndex(index, { animated?: boolean })`.
  - Kept `enableHorizontalSwipe` scoped to user gestures only. Programmatic navigation through the controller still works when horizontal swipe gestures are disabled.

  Migration example:

  ```tsx
  // v2
  <GestureViewer
    data={images}
    renderItem={renderImage}
    ListComponent={FlatList}
    listProps={{
      keyExtractor: (item) => item.id,
      initialScrollIndex: 2,
      showsHorizontalScrollIndicator: false,
    }}
    enableSnapMode
    itemSpacing={16}
  />
  ```

  ```tsx
  // v3
  <GestureViewer
    data={images}
    renderItem={renderImage}
    initialIndex={2}
    pageSpacing={16}
    windowSize={3}
  />
  ```

  Programmatic navigation example:

  ```tsx
  const controller = useGestureViewerController();

  controller.goToIndex(2);
  controller.goToIndex(2, { animated: false });
  controller.goToNext();
  controller.goToPrevious();
  ```

  Gesture lock example:

  ```tsx
  function Viewer() {
    const controller = useGestureViewerController();

    return (
      <>
        <Button title="Next" onPress={() => controller.goToNext()} />
        <GestureViewer
          data={images}
          renderItem={renderImage}
          enableHorizontalSwipe={false}
        />
      </>
    );
  }
  ```

  In the example above, users cannot swipe horizontally, but the button can still move the viewer because gesture locking and controller navigation are intentionally separated.

  Common `listProps` replacements:

  | v2 list prop or pattern                                  | v3 replacement                                                                          |
  | -------------------------------------------------------- | --------------------------------------------------------------------------------------- |
  | `initialScrollIndex`                                     | `initialIndex`                                                                          |
  | `keyExtractor`                                           | Removed. Render-window slots are keyed internally. Keep item identity stable in `data`. |
  | `scrollToIndex(...)` through a list ref                  | `useGestureViewerController().goToIndex(...)`                                           |
  | `snapToInterval`, `pagingEnabled`, `decelerationRate`    | Removed. Paging is gesture-owned.                                                       |
  | `itemSpacing`                                            | `pageSpacing`                                                                           |
  | `windowSize`, `maxToRenderPerBatch`, `estimatedItemSize` | `windowSize` on `GestureViewer`                                                         |

### Minor Changes

- [#178](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/178) [`d6eec7c`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/d6eec7c28470c0ca4ae99877b9fb78cca9a61345) Thanks [@saseungmin](https://github.com/saseungmin)! - Expose the committed active item through the third `renderItem` argument.

  ```tsx
  <GestureViewer
    data={mediaItems}
    renderItem={(item, index, { isActive }) => (
      <MediaItem item={item} paused={!isActive} />
    )}
  />
  ```

  `isActive` is `true` for exactly one mounted virtual slot when data is present, including loop windows that contain duplicate logical indices. The current item remains active while an animated page transition is in progress, and the target becomes active only after the transition commits. Existing two-argument `renderItem` callbacks remain compatible.

### Patch Changes

- [#176](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/176) [`9708b96`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/9708b966a0c487c28769e08a5e4f69b1586beab3) Thanks [@saseungmin](https://github.com/saseungmin)! - Refactor the gesture viewer's internal paging responsibilities into focused hooks without changing the public API.

  Paging shared values, transition commands, horizontal gestures, and manager bridge effects now have dedicated ownership. This keeps `useGestureViewer` focused on navigation policy and reduces the risk of inconsistent paging state during future changes.

## 2.3.3

### Patch Changes

- [#172](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/172) [`021e902`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/021e9025d21fb275c47addca0f7d96cca363bb1b) Thanks [@saseungmin](https://github.com/saseungmin)! - Refresh the demo media used in the README and getting started docs.

  The documentation now points to the release-hosted demo video and includes an updated animated WebP preview asset for a clearer gesture demo.

- [#171](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/171) [`0b0ac10`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/0b0ac100da13ff3a3455b36dd60f3d4d9297dece) Thanks [@saseungmin](https://github.com/saseungmin)! - Migrate the repository release and documentation workflow from Yarn to pnpm.

  This keeps the published library API unchanged for app users, while contributors and release automation now install, build, test, and publish from the pnpm lockfile and workspace setup.

- [#169](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/169) [`4fd230e`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/4fd230ed830f483f05c5698306400006558acd08) Thanks [@saseungmin](https://github.com/saseungmin)! - Replace deprecated InteractionManager initial scroll scheduling with a cancellable idle scheduler.

  The viewer now uses React Native's [requestIdleCallback](https://reactnative.dev/docs/global-requestIdleCallback) when available and falls back to a cancellable timer so initialIndex still works on hosts without idle callback support.

- [#167](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/167) [`450ce3b`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/450ce3b08c22078b883180c582b1fc2309d0b307) Thanks [@saseungmin](https://github.com/saseungmin)! - Update the dependency baseline for Expo SDK 56 and React Native 0.85.

  The example app now uses the Expo 56 compatible React Native/Reanimated/Worklets stack, while development and example dependencies stay on the latest Gesture Handler 2.x patch line.

## 2.3.2

### Patch Changes

- [#165](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/165) [`ac41589`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/ac41589a9eab59bea836147ff2d4d3d88b33927d) Thanks [@saseungmin](https://github.com/saseungmin)! - Fix pinch zoom drift near image edges for fullscreen contained images.

  Pinch zoom now tracks the two-finger midpoint during scaling instead of feeling anchored to one finger or biased toward the viewer center.

  Fixes https://github.com/saseungmin/react-native-gesture-image-viewer/issues/164

## 2.3.1

### Patch Changes

- [#162](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/162) [`b6ed63a`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/b6ed63a201bc6a4a7c57673b7f6451a7004a68f2) Thanks [@saseungmin](https://github.com/saseungmin)! - chore: support React Compiler-safe shared value access

  Align internal Reanimated shared value access with React Compiler guidance by using `get()` and `set()` instead of direct `.value` reads and writes. Public APIs are unchanged.

  - <https://docs.swmansion.com/react-native-reanimated/docs/core/useSharedValue/#react-compiler-support>

## 2.3.0

### Minor Changes

- [#158](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/158) [`7999145`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/79991459c353814bdeb9a7a06205f74b8faf35a1) Thanks [@saseungmin](https://github.com/saseungmin)! - feat: add cross-platform single tap support for `GestureViewer`

  This release adds `onSingleTap` to `GestureViewer` so you can handle confirmed single taps without overlaying an extra pressable on top of the viewer.

  ```tsx
  <GestureViewer
    data={images}
    renderItem={renderImage}
    onSingleTap={() => setShowControls((prev) => !prev)}
  />
  ```

  It also adds a `tap` event to `useGestureViewerEvent`, currently emitting confirmed single taps with `{ kind: 'single', x, y, index }`.

  ```tsx
  useGestureViewerEvent("tap", (event) => {
    if (event.kind === "single") {
      console.log(`Tapped item ${event.index} at (${event.x}, ${event.y})`);
    }
  });
  ```

  This improves common viewer UI patterns such as toggling headers, toolbars, counters, or captions on tap while preserving swipe, pinch, dismiss, and double-tap zoom behavior.

  Related discussion: https://github.com/saseungmin/react-native-gesture-image-viewer/discussions/157

- [#161](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/161) [`5e8ad1f`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/5e8ad1f069e22fee60633a118171d45b9b78dcb0) Thanks [@saseungmin](https://github.com/saseungmin)! - feat: add configurable dismiss swipe directions

  - `GestureViewer` now supports `dismiss.direction` with `down`, `up`, and `both`.
  - The default remains `down` for backward compatibility, and backdrop fading now follows the configured dismiss direction.

  Example:

  ```tsx
  <GestureViewer
    data={images}
    renderItem={renderImage}
    dismiss={{
      direction: "both",
    }}
  />
  ```

### Patch Changes

- [#160](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/160) [`8f3ce64`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/8f3ce64761e66d753af8a2688bf6e021aa787675) Thanks [@saseungmin](https://github.com/saseungmin)! - docs: add AI documentation links to README

  - [llms.txt](https://react-native-gesture-image-viewer.pages.dev/llms.txt)
  - [llms-full.txt](https://react-native-gesture-image-viewer.pages.dev/llms-full.txt)

- [#156](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/156) [`63c258f`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/63c258f229808725c276807d404879437dcdd5a6) Thanks [@cljamal](https://github.com/cljamal)! - fix: support bidirectional (up & down) swipe-to-dismiss

## 2.2.0

### Minor Changes

- [#154](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/154) [`d7e5bd0`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/d7e5bd091e0bd551ad2dad7b2e15ee9d942871b2) Thanks [@saseungmin](https://github.com/saseungmin)! - feat(trigger): dismiss to current item thumbnail

  Adds an optional `index` prop to `GestureTrigger` to support dismiss animations that return to the currently visible item.

  This improves trigger-based gallery flows after swiping, fast swiping, autoplay, and programmatic navigation. If the current trigger cannot be resolved, dismissal falls back to the opening trigger.

  Example:

  ```tsx
  <GestureTrigger id="gallery" index={index} onPress={() => openModal(index)}>
    <Pressable>
      <Image source={{ uri }} />
    </Pressable>
  </GestureTrigger>
  ```

## 2.1.4

### Patch Changes

- [#153](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/153) [`0bb80ef`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/0bb80ef9c9fc5d9ebe8856a571bde9a93010e333) Thanks [@saseungmin](https://github.com/saseungmin)! - docs(rspress): update docs config and add versioned AI guide

  Update the Rspress docs setup and add versioned AI guide pages for both 1.x and 2.x documentation. This includes guidance for using llms.txt, llms-full.txt, and Markdown doc links with AI tools, and adjusts the docs build config to avoid the experimental worker build issue after the Rspress upgrade.

- [#152](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/152) [`bf06a80`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/bf06a80e17be01dc2ecbf3b955c4d1274d31dc29) Thanks [@saseungmin](https://github.com/saseungmin)! - fix(web): stabilize paging sync for autoplay, controller, and double-click zoom

  Fix several web-specific paging and interaction issues in `GestureViewer`.

  This improves loop and autoplay index synchronization on web, keeps controller-driven navigation in sync, restores double-click zoom, and refines web paging behavior so settled pages match the browser's final scroll position more naturally.

- [#150](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/150) [`9e78690`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/9e78690da9d08d142e16b0438b65d0c508ebfd7a) Thanks [@saseungmin](https://github.com/saseungmin)! - fix(android): restore horizontal swipe by scoping native scroll workaround to iOS

  Fix an Android regression where horizontal swiping could stop working after the iOS native scroll gesture
  workaround was introduced. The workaround is now scoped to iOS scrollables only, while still preserving the iOS dismiss behavior.

## 2.1.3

### Patch Changes

- [#147](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/147) [`5398c0d`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/5398c0d110b08fc8afe9cab8278782ec5a94ebfa) Thanks [@bhamiltoncx](https://github.com/bhamiltoncx)! - fix(ios): prevent ScrollView from stealing dismiss gesture in carousels

  On iOS, horizontal paging ScrollView with 4+ items would steal touch ownership, preventing the vertical dismiss gesture from activating.
  Fixed by wrapping ScrollView with Gesture.Native() and requireExternalGestureToFail to ensure the dismiss gesture resolves before ScrollView claims the touch.

- [#143](https://github.com/saseungmin/react-native-gesture-image-viewer/pull/143) [`84d9030`](https://github.com/saseungmin/react-native-gesture-image-viewer/commit/84d903017088dca6580c7c8685c0b92cd79bbc39) Thanks [@saseungmin](https://github.com/saseungmin)! - chore: reformat code with oxfmt

## 2.1.2

### Patch Changes

- 1cee8ad: fix(android): prevent image jump when lifting finger during pinch zoom

  Filter out sudden focal point changes when a finger is lifted during pinch-to-zoom gesture.
  This prevents the image from snapping to the remaining finger's position.

  - Add lastFocalX/lastFocalY shared values to track focal point
  - Filter focal point changes exceeding 50px threshold
  - Maintain smooth zoom behavior while preventing jump artifacts

  Related issue: [#134](https://github.com/saseungmin/react-native-gesture-image-viewer/issues/134)

## 2.1.1

### Patch Changes

- 396826d: fix: prevent image jump when lifting one finger during pinch zoom

  - Fixed an issue where the image would abruptly snap/jump when lifting one finger during a two-finger pinch-to-zoom gesture.
  - The image now maintains its position when transitioning from two fingers to one finger.

  Related issue: [#134](https://github.com/saseungmin/react-native-gesture-image-viewer/issues/134)

## 2.1.0

### Minor Changes

- 12cbc00: refactor: migrated from deprecated `runOnJS` to `scheduleOnRN` for react-native-worklets 0.5.0+

  ### What changed

  - Replaced all `runOnJS` calls with `scheduleOnRN` as `runOnJS` is deprecated in react-native-worklets 0.5.0
  - Updated peer dependency from `react-native-worklets: "*"` to `react-native-worklets: ">=0.5.0"`
  - Updated Minimum Requirements in v2 documentation

  ### Migration

  If you're using react-native-worklets < 0.5.0, you'll need to upgrade to 0.5.0 or higher.

  ### Reference

  - [react-native-worklets 0.5.0 release notes](https://github.com/software-mansion/react-native-reanimated/releases/tag/worklets-0.5.0)
  - [react-native-worklets documentation](https://docs.swmansion.com/react-native-worklets/docs/threading/runOnJS/)

## 2.0.2

### Patch Changes

- 51dc704: fix: prevent unintended horizontal scroll during pinch zoom

  Fixed unintended horizontal scroll when starting pinch zoom gesture.

  Previously, when initiating a pinch zoom with two fingers, the first finger touch could trigger horizontal scrolling before the second finger was detected. This caused unwanted page transitions while trying to zoom.

## 2.0.1

### Patch Changes

- 070e146: fix: resolve Metro bundler error for optional FlashList dependency (cherry pick)

  - Separate optional library imports into dedicated file
  - Fix "Requiring unknown module" error when FlashList is not installed

## 2.0.0

### Major Changes

- db35df7: feat: upgraded react-native-reanimated v4

  - Upgraded react-native-reanimated to version 4.x.
  - Added react-native-worklets as a dependency.
  - Enhanced `withSpring` animation responsiveness and behavior.
  - https://docs.swmansion.com/react-native-reanimated/docs/guides/migration-from-3.x

  Reanimated Configure Migration Guide:

  ```bash
  npm install react-native-worklets
  ```

  ```diff
  // babel.config.js
  module.exports = (api) => {
    api.cache(true);

    return getConfig(
      {
        presets: ['babel-preset-expo'],
        plugins: [
          // for web
          '@babel/plugin-proposal-export-namespace-from',
          // react-native-worklets/plugin has to be listed last.
  -       'react-native-reanimated/plugin',
  +       'react-native-worklets/plugin',
        ],
      },
      { root, pkg },
    );
  };
  ```

  ```diff
  // metro.config.js
  const path = require('path');
  const { getDefaultConfig } = require('@expo/metro-config');
  const { withMetroConfig } = require('react-native-monorepo-config');
  - const { wrapWithReanimatedMetroConfig } = require('react-native-reanimated/metro-config');

  const root = path.resolve(__dirname, '..');

  /**
   * Metro configuration
   * https://facebook.github.io/metro/docs/configuration
   *
   * @type {import('metro-config').MetroConfig}
   */
  const config = withMetroConfig(getDefaultConfig(__dirname), {
    root,
    dirname: __dirname,
  });

  config.resolver.unstable_enablePackageExports = true;

  - module.exports = wrapWithReanimatedMetroConfig(config);
  + module.exports = config
  ```

### Minor Changes

- 193779d: feat: add customizable `width` and `height` props to `GestureViewer`

  - Add `height` prop to enable custom viewer height
  - Remove `useSnap` restriction for `width` customization
  - Allow custom `width` in both snap and paging modes
  - Maintain backward compatibility with screen dimensions as defaults
  - Improve flexibility for different layout requirements

  Example:

  ```tsx
  <GestureViewer width={400} height={600} />
  ```

- a7b58a5: feat: add auto-play functionality to gesture viewer with configurable interval

  - add `autoPlay` and `autoPlayInterval` props
  - when `autoPlay` is enabled, the viewer will automatically play the next item after the specified interval
  - when `enableLoop` is enabled, the viewer will loop back to the first item after the last item
  - when `enableLoop` is disabled, the viewer will stop at the last item
  - when there is only one item, auto-play is disabled
  - interval must be a positive integer in milliseconds (values < 250ms are clamped to 250ms)
  - `autoPlayInterval` is optional and defaults to 3000ms
  - `autoPlay` is optional and defaults to `false`
  - when zoom or rotate gestures are detected, the auto-play will be paused

  ```tsx
  import { GestureViewer } from "react-native-gesture-image-viewer";

  function App() {
    return <GestureViewer autoPlay autoPlayInterval={3000} />;
  }
  ```

- adfb590: feat: implement trigger-based modal animation system

  - Add `GestureTrigger` component for registering trigger elements
  - Implement trigger position-based modal open/close animations
  - Add `GestureViewerRegistry` for managing trigger nodes
  - Support customizable animation config (duration, easing, callbacks)
  - Enable smooth transition from trigger element to full modal view

  Example:

  ```tsx
  import { GestureTrigger, GestureViewer } from 'react-native-gesture-image-viewer';

  // Wrap your thumbnail with GestureTrigger
  <GestureTrigger id="gallery" onPress={() => openModal(index)}>
    <Pressable style={styles.thumb}>
      <Image source={{ uri }} style={styles.thumbImage} />
    </Pressable>
  </GestureTrigger>

  // Configure GestureViewer with matching id
  <GestureViewer
    id="gallery"
    data={images}
    renderItem={renderImage}
    triggerAnimation={{
      duration: 300,
      easing: Easing.bezier(0.25, 0.1, 0.25, 1.0),
      onAnimationComplete: () => console.log('Animation finished!')
    }}
  />
  ```

### Patch Changes

- b81f5a3: feat!: add `useGestureViewerState` hook and refactor controller

  - Add `useGestureViewerState` hook to access `currentIndex` and `totalCount`
  - Refactor `useGestureViewerController` to return control methods only
  - Rename `GestureViewerControllerState` to `GestureViewerState`
  - Update exports and type definitions

  BREAKING CHANGE: `useGestureViewerController` no longer returns `currentIndex` and `totalCount`. Use `useGestureViewerState` instead.

  Example:

  ```diff
  import {
    GestureViewer,
  -  GestureViewerControllerState,
  +  GestureViewerState
    useGestureViewerController,
    useGestureViewerEvent,
  +  useGestureViewerState,
  } from 'react-native-gesture-image-viewer';

  const {
    goToIndex, goToPrevious, goToNext, zoomIn, zoomOut, resetZoom, rotate,
  -  currentIndex, totalCount
  } = useGestureViewerController();

  + const { currentIndex, totalCount } = useGestureViewerState();
  ```

- 91320d6: fix(useGestureViewerController): Prevent tearing and optimize rendering

  - Refactors `useGestureViewerController` to use [`useSyncExternalStore`](https://react.dev/reference/react/useSyncExternalStore).
  - This change resolves a potential tearing bug that can occur in concurrent mode by ensuring the hook's state is always synchronized with the external store.
  - Optimized the update logic to prevent unnecessary re-renders when currentIndex or totalCount remain unchanged, improving performance.

- 8856347: fix: disable the dismiss pan gesture when `dismiss.enabled` is false
- fae40a9: refactor!: remove `onIndexChange` prop in favor of state hook

  - Remove `onIndexChange` prop from `GestureViewerProps`
  - For current index: use `useGestureViewerState` hook
  - For index changes: use `useGestureViewerState` with `useEffect`
  - Update component implementation to remove prop handling

  Example:

  ```tsx
  // Before
  <GestureViewer onIndexChange={(index) => console.log(index)} />;

  // After
  const { currentIndex } = useGestureViewerState();

  useEffect(() => {
    console.log(currentIndex);
  }, [currentIndex]);
  ```

  **❗ BREAKING CHANGE: onIndexChange prop removed. Use useGestureViewerState for current index and useEffect for change detection.**

- 37087da: refactor!: improve props naming for better developer experience

  - Replace ambiguous gesture props with clearer names
  - Group dismiss-related options into single object
  - Standardize `enable\*` pattern for gesture controls

  **❗ BREAKING CHANGE:**

  - `enableDismissGesture` → `dismiss.enabled`
  - `dismissThreshold` → `dismiss.threshold`
  - `resistance` → `dismiss.resistance`
  - `animateBackdrop` → `dismiss.fadeBackdrop`
  - `useSnap` → `enableSnapMode`
  - `enableZoomPanGesture` → `enablePanWhenZoomed`
  - `enableZoomGesture` → `enablePinchZoom`
  - `enableSwipeGesture` → `enableHorizontalSwipe`

  Example:

  ```tsx
  <GestureViewer
    dismiss={{
      enabled: true,
      threshold: 80,
      resistance: 2,
      fadeBackdrop: true,
    }}
    enableSnapMode
    enablePanWhenZoomed
    enablePinchZoom
    enableHorizontalSwipe
  />
  ```

- e5f9744: fix: prevent multiple `onIndexChange` calls during initialization

  - Remove redundant currentIndex state to avoid duplicate callbacks
  - Use manager subscription as single source of truth for index changes
  - Implement ref pattern for `onIndexChange` to prevent stale closures
  - Ensure `onIndexChange` only fires on actual user interactions, not internal state changes

  Now `onIndexChange` correctly fires only once during initialization.

  Fixes #67

- d32950f: docs: add trigger-based modal animations documentation
- 9b006b7: fix: improve type inference for listProps with generic list components

  - Add InstantiateGeneric helper type for better generic component props inference
  - Change generic type parameter from T to ItemT for clarity
  - Fix type inference issues with FlashList, FlatList keyExtractor and renderItem props
  - Ensure all list component props receive correct ItemT type instead of unknown

  **Before:**

  ```tsx
  <GestureViewer
    data={images}
    renderItem={renderImage}
    ListComponent={FlashList}
    // keyExtractor's item parameter was unknown type
    listProps={{
      keyExtractor: (item, index) => item.id, // ❌ item is unknown
    }}
  />
  ```

  **After:**

  ```tsx
  <GestureViewer
    data={images}
    renderItem={renderImage}
    ListComponent={FlashList}
    // keyExtractor's item parameter is now properly typed
    listProps={{
      keyExtractor: (item, index) => item.id, // ✅ item has correct type
      // and other props...
    }}
  />
  ```

- 816ab00: docs: complete v2 documentation setup

  - Add v2 guide pages and API documentation
  - Create v2 home pages (en/ko) with feature highlights
  - Add migration guide from 1.x to 2.x with breaking changes
  - Add cross-version compatibility warnings for Reanimated v3/v4
  - Complete API documentation translation (props, hooks, events)
  - Set up v2 as default version in rspress config

- 0c57539: fix(GestureViewer): resolve item visibility in FlashList v2 due to estimatedItemSize removal

  - Explicitly set item height to screenHeight for FlashList v2 compatibility
  - Fixes issue where items were not visible without explicit height
  - [FlashList v2](https://shopify.github.io/flash-list/docs/v2-changes#deprecated) no longer supports `estimatedItemSize`, causing height: '100%' to not render correctly. Added explicit screen dimensions while maintaining v1 compatibility.
  - Fix conditional rendering of list optimization props

- 552516c: chore: upgrade dependencies to latest stable versions

  - Upgrade expo to v54 (example)
  - Upgrade react-native to 0.81.4 (example)
  - Upgrade react to v19.1.0

- 7632f33: docs(package.json): update project description for better clarity and add keywords
- 929579f: fix: remove key prop from list item children for better performance

  - Remove key prop from View children when using FlatList/FlashList
  - Keep key prop only for ScrollView children
  - Improves FlashList performance by allowing proper item reuse
  - Follows FlashList official performance guidelines

  Refs: https://shopify.github.io/flash-list/docs/fundamentals/performance#remove-key-prop

- 6d5cdc7: chore(docs): replace `@remark` with `@remarks` per TSDoc spec

  - TSDoc specifies the tag name as `@remarks` (not `@remark`).
  - This aligns our comments with the spec and improves tooling support.
  - No runtime behavior changes.
  - Ref: https://tsdoc.org/pages/tags/remarks/

- 9e3fcf1: fix(GestureTrigger): set `collapsable` prop to `false` for stable gesture handling

  - Explicitly sets `collapsable` to `false` to prevent the view from being removed from the native hierarchy, ensuring consistent gesture recognition and layout stability.

## 2.0.0-beta.8

### Minor Changes

- 193779d: feat: add customizable `width` and `height` props to `GestureViewer`

  - Add `height` prop to enable custom viewer height
  - Remove `useSnap` restriction for `width` customization
  - Allow custom `width` in both snap and paging modes
  - Maintain backward compatibility with screen dimensions as defaults
  - Improve flexibility for different layout requirements

  Example:

  ```tsx
  <GestureViewer width={400} height={600} />
  ```

- a7b58a5: feat: add auto-play functionality to gesture viewer with configurable interval

  - add `autoPlay` and `autoPlayInterval` props
  - when `autoPlay` is enabled, the viewer will automatically play the next item after the specified interval
  - when `enableLoop` is enabled, the viewer will loop back to the first item after the last item
  - when `enableLoop` is disabled, the viewer will stop at the last item
  - when there is only one item, auto-play is disabled
  - interval must be a positive integer in milliseconds (values < 250ms are clamped to 250ms)
  - `autoPlayInterval` is optional and defaults to 3000ms
  - `autoPlay` is optional and defaults to `false`
  - when zoom or rotate gestures are detected, the auto-play will be paused

  ```tsx
  import { GestureViewer } from "react-native-gesture-image-viewer";

  function App() {
    return <GestureViewer autoPlay autoPlayInterval={3000} />;
  }
  ```

### Patch Changes

- 9b006b7: fix: improve type inference for listProps with generic list components

  - Add InstantiateGeneric helper type for better generic component props inference
  - Change generic type parameter from T to ItemT for clarity
  - Fix type inference issues with FlashList, FlatList keyExtractor and renderItem props
  - Ensure all list component props receive correct ItemT type instead of unknown

  **Before:**

  ```tsx
  <GestureViewer
    data={images}
    renderItem={renderImage}
    ListComponent={FlashList}
    // keyExtractor's item parameter was unknown type
    listProps={{
      keyExtractor: (item, index) => item.id, // ❌ item is unknown
    }}
  />
  ```

  **After:**

  ```tsx
  <GestureViewer
    data={images}
    renderItem={renderImage}
    ListComponent={FlashList}
    // keyExtractor's item parameter is now properly typed
    listProps={{
      keyExtractor: (item, index) => item.id, // ✅ item has correct type
      // and other props...
    }}
  />
  ```

## 2.0.0-beta.7

### Patch Changes

- 0c57539: fix(GestureViewer): resolve item visibility in FlashList v2 due to estimatedItemSize removal

  - Explicitly set item height to screenHeight for FlashList v2 compatibility
  - Fixes issue where items were not visible without explicit height
  - [FlashList v2](https://shopify.github.io/flash-list/docs/v2-changes#deprecated) no longer supports `estimatedItemSize`, causing height: '100%' to not render correctly. Added explicit screen dimensions while maintaining v1 compatibility.
  - Fix conditional rendering of list optimization props

- 552516c: chore: upgrade dependencies to latest stable versions

  - Upgrade expo to v54 (example)
  - Upgrade react-native to 0.81.4 (example)
  - Upgrade react to v19.1.0

## 2.0.0-beta.6

### Patch Changes

- 7632f33: docs(package.json): update project description for better clarity and add keywords
- 6d5cdc7: chore(docs): replace `@remark` with `@remarks` per TSDoc spec

  - TSDoc specifies the tag name as `@remarks` (not `@remark`).
  - This aligns our comments with the spec and improves tooling support.
  - No runtime behavior changes.
  - Ref: https://tsdoc.org/pages/tags/remarks/

- 9e3fcf1: fix(GestureTrigger): set `collapsable` prop to `false` for stable gesture handling

  - Explicitly sets `collapsable` to `false` to prevent the view from being removed from the native hierarchy, ensuring consistent gesture recognition and layout stability.

## 2.0.0-beta.5

### Minor Changes

- adfb590: feat: implement trigger-based modal animation system

  - Add `GestureTrigger` component for registering trigger elements
  - Implement trigger position-based modal open/close animations
  - Add `GestureViewerRegistry` for managing trigger nodes
  - Support customizable animation config (duration, easing, callbacks)
  - Enable smooth transition from trigger element to full modal view

  Example:

  ```tsx
  import { GestureTrigger, GestureViewer } from 'react-native-gesture-image-viewer';

  // Wrap your thumbnail with GestureTrigger
  <GestureTrigger id="gallery" onPress={() => openModal(index)}>
    <Pressable style={styles.thumb}>
      <Image source={{ uri }} style={styles.thumbImage} />
    </Pressable>
  </GestureTrigger>

  // Configure GestureViewer with matching id
  <GestureViewer
    id="gallery"
    data={images}
    renderItem={renderImage}
    triggerAnimation={{
      duration: 300,
      easing: Easing.bezier(0.25, 0.1, 0.25, 1.0),
      onAnimationComplete: () => console.log('Animation finished!')
    }}
  />
  ```

### Patch Changes

- 8856347: fix: disable the dismiss pan gesture when `dismiss.enabled` is false
- d32950f: docs: add trigger-based modal animations documentation

## 2.0.0-beta.4

### Patch Changes

- b81f5a3: feat!: add `useGestureViewerState` hook and refactor controller

  - Add `useGestureViewerState` hook to access `currentIndex` and `totalCount`
  - Refactor `useGestureViewerController` to return control methods only
  - Rename `GestureViewerControllerState` to `GestureViewerState`
  - Update exports and type definitions

  BREAKING CHANGE: `useGestureViewerController` no longer returns `currentIndex` and `totalCount`. Use `useGestureViewerState` instead.

  Example:

  ```diff
  import {
    GestureViewer,
  -  GestureViewerControllerState,
  +  GestureViewerState
    useGestureViewerController,
    useGestureViewerEvent,
  +  useGestureViewerState,
  } from 'react-native-gesture-image-viewer';

  const {
    goToIndex, goToPrevious, goToNext, zoomIn, zoomOut, resetZoom, rotate,
  -  currentIndex, totalCount
  } = useGestureViewerController();

  + const { currentIndex, totalCount } = useGestureViewerState();
  ```

- fae40a9: refactor!: remove `onIndexChange` prop in favor of state hook

  - Remove `onIndexChange` prop from `GestureViewerProps`
  - For current index: use `useGestureViewerState` hook
  - For index changes: use `useGestureViewerState` with `useEffect`
  - Update component implementation to remove prop handling

  Example:

  ```tsx
  // Before
  <GestureViewer onIndexChange={(index) => console.log(index)} />;

  // After
  const { currentIndex } = useGestureViewerState();

  useEffect(() => {
    console.log(currentIndex);
  }, [currentIndex]);
  ```

  **❗ BREAKING CHANGE: onIndexChange prop removed. Use useGestureViewerState for current index and useEffect for change detection.**

- 37087da: refactor!: improve props naming for better developer experience

  - Replace ambiguous gesture props with clearer names
  - Group dismiss-related options into single object
  - Standardize `enable\*` pattern for gesture controls

  **❗ BREAKING CHANGE:**

  - `enableDismissGesture` → `dismiss.enabled`
  - `dismissThreshold` → `dismiss.threshold`
  - `resistance` → `dismiss.resistance`
  - `animateBackdrop` → `dismiss.fadeBackdrop`
  - `useSnap` → `enableSnapMode`
  - `enableZoomPanGesture` → `enablePanWhenZoomed`
  - `enableZoomGesture` → `enablePinchZoom`
  - `enableSwipeGesture` → `enableHorizontalSwipe`

  Example:

  ```tsx
  <GestureViewer
    dismiss={{
      enabled: true,
      threshold: 80,
      resistance: 2,
      fadeBackdrop: true,
    }}
    enableSnapMode
    enablePanWhenZoomed
    enablePinchZoom
    enableHorizontalSwipe
  />
  ```

- 816ab00: docs: complete v2 documentation setup

  - Add v2 guide pages and API documentation
  - Create v2 home pages (en/ko) with feature highlights
  - Add migration guide from 1.x to 2.x with breaking changes
  - Add cross-version compatibility warnings for Reanimated v3/v4
  - Complete API documentation translation (props, hooks, events)
  - Set up v2 as default version in rspress config

## 2.0.0-beta.3

### Patch Changes

- 91320d6: fix(useGestureViewerController): Prevent tearing and optimize rendering

  - Refactors `useGestureViewerController` to use [`useSyncExternalStore`](https://react.dev/reference/react/useSyncExternalStore).
  - This change resolves a potential tearing bug that can occur in concurrent mode by ensuring the hook's state is always synchronized with the external store.
  - Optimized the update logic to prevent unnecessary re-renders when currentIndex or totalCount remain unchanged, improving performance.

## 2.0.0-beta.2

### Patch Changes

- 929579f: fix: remove key prop from list item children for better performance

  - Remove key prop from View children when using FlatList/FlashList
  - Keep key prop only for ScrollView children
  - Improves FlashList performance by allowing proper item reuse
  - Follows FlashList official performance guidelines

  Refs: https://shopify.github.io/flash-list/docs/fundamentals/performance#remove-key-prop

## 2.0.0-beta.1

### Patch Changes

- e5f9744: fix: prevent multiple `onIndexChange` calls during initialization

  - Remove redundant currentIndex state to avoid duplicate callbacks
  - Use manager subscription as single source of truth for index changes
  - Implement ref pattern for `onIndexChange` to prevent stale closures
  - Ensure `onIndexChange` only fires on actual user interactions, not internal state changes

  Now `onIndexChange` correctly fires only once during initialization.

  Fixes #67

## 2.0.0-beta.0

### Major Changes

- db35df7: feat: upgraded react-native-reanimated v4

  - Upgraded react-native-reanimated to version 4.x.
  - Added react-native-worklets as a dependency.
  - Enhanced `withSpring` animation responsiveness and behavior.
  - https://docs.swmansion.com/react-native-reanimated/docs/guides/migration-from-3.x

  Reanimated Configure Migration Guide:

  ```bash
  npm install react-native-worklets
  ```

  ```diff
  // babel.config.js
  module.exports = (api) => {
    api.cache(true);

    return getConfig(
      {
        presets: ['babel-preset-expo'],
        plugins: [
          // for web
          '@babel/plugin-proposal-export-namespace-from',
          // react-native-worklets/plugin has to be listed last.
  -       'react-native-reanimated/plugin',
  +       'react-native-worklets/plugin',
        ],
      },
      { root, pkg },
    );
  };
  ```

  ```diff
  // metro.config.js
  const path = require('path');
  const { getDefaultConfig } = require('@expo/metro-config');
  const { withMetroConfig } = require('react-native-monorepo-config');
  - const { wrapWithReanimatedMetroConfig } = require('react-native-reanimated/metro-config');

  const root = path.resolve(__dirname, '..');

  /**
   * Metro configuration
   * https://facebook.github.io/metro/docs/configuration
   *
   * @type {import('metro-config').MetroConfig}
   */
  const config = withMetroConfig(getDefaultConfig(__dirname), {
    root,
    dirname: __dirname,
  });

  config.resolver.unstable_enablePackageExports = true;

  - module.exports = wrapWithReanimatedMetroConfig(config);
  + module.exports = config
  ```

## 1.6.2

### Patch Changes

- b8ec554: docs: migrate README content to docs site and update homepage
  - Move detailed documentation from README to dedicated docs site
  - Update package.json homepage field to point to new docs URL
  - Full documentation is available at: https://react-native-gesture-image-viewer.pages.dev

## 1.6.1

### Patch Changes

- 9e5a6bd: refactor(loop): replace timeout with event-driven loop animation

  - Remove hardcoded 300ms timeout dependency
  - Use onMomentumScrollEnd for accurate animation completion detection
  - Implement callback-based approach for better timing control
  - Handle user scroll interruption during loop transitions

## 1.6.0

### Minor Changes

- 5e92961: feat: add loop mode for GestureViewer

  - Add `enableLoop` prop for seamless boundary crossing
  - Implement `goToNext`/`goToPrevious` with loop animation
  - Support both FlatList, FlashList and ScrollView components

  Example usage:

  ```tsx
  // New prop
  <GestureViewer
    enableLoop={true} // Enable loop mode
    data={images}
    renderItem={renderItem}
  />;

  // Enhanced controller methods
  const { goToNext, goToPrevious } = useGestureViewerController();
  // Now supports loop transitions when enableLoop is true
  ```

## 1.5.1

### Patch Changes

- 4c49b1c: docs: update style customization section in kr md

## 1.5.0

### Minor Changes

- 4d6e935: feat: add event system with useGestureViewerEvent hook

  - Add zoomChange and rotationChange event support
  - Add comprehensive TypeScript support with proper event data typing
  - Update README with usage examples and API documentation

  Example usage:

  ```tsx
  import {
    GestureViewer,
    useGestureViewerEvent,
  } from "react-native-gesture-image-viewer";

  function App() {
    // Listen to zoom changes on the default instance (ID: 'default')
    useGestureViewerEvent("zoomChange", (data) => {
      console.log(`Zoom changed from ${data.previousScale} to ${data.scale}`);
    });

    // Listen to rotation changes on the default instance (ID: 'default')
    useGestureViewerEvent("rotationChange", (data) => {
      console.log(
        `Rotation changed from ${data.previousRotation}° to ${data.rotation}°`
      );
    });

    // Listen to events on a specific instance
    useGestureViewerEvent("gallery", "zoomChange", (data) => {
      console.log(`Gallery zoom: ${data.scale}x`);
    });

    return <GestureViewer data={images} renderItem={renderImage} />;
  }
  ```

## 1.4.1

### Patch Changes

- dc9270f: feat: add GestureViewerController types and enhance TSDoc documentation

  - Add GestureViewerController type definition
  - Mark state properties as readonly for immutability
  - Enhance TSDoc with comprehensive parameter descriptions and examples
  - Improve useGestureViewerController hook docs for destructuring usage

## 1.4.0

### Minor Changes

- 9baa0b7: feat: add programmatic rotation controls

  - Add `rotate(angle, clockwise)` method to GestureViewerManager
  - Support angle values: `0`, `90`, `180`, `270`, `360` degrees
  - Support clockwise/counter-clockwise rotation direction
  - Add `angle=0` for rotation reset functionality
  - Expose rotate method in useGestureViewerController hook
  - Add comprehensive JSDoc with usage examples
  - Update Korean and English documentation
  - Add rotation control examples with Feather icons

  Example usage:

  ```tsx
  const { rotate } = useGestureViewerController();
  <Button onPress={() => rotate(90)} /> // 90° clockwise
  <Button onPress={() => rotate(90, false)} /> // 90° counter-clockwise
  <Button onPress={() => rotate(0)} /> // reset rotation
  ```

## 1.3.0

### Minor Changes

- 0d7c364: feat: add programmatic zoom controls

  - Add `zoomIn(multiplier)`, `zoomOut(multiplier)`, `resetZoom(scale)` methods to `GestureViewerManager`
  - Expose zoom controls through `useGestureViewerController` hook
  - Support multiplier validation (0.01-1 range) with JSDoc comments
  - Add comprehensive usage examples and API reference

  ### Usage

  ```tsx
  const { zoomIn, zoomOut, resetZoom } = useGestureViewerController();

  <Button onPress={() => zoomIn(0.25)} />
  <Button onPress={() => zoomOut(0.25)} />
  <Button onPress={() => resetZoom()} />
  ```

## 1.2.3

### Patch Changes

- 2ddbf5b: docs(readme): fix typo `renderImage` to `renderItem` props
- c56b740: chore: include src folder in package.json files

  - Add src to files array for better debugging experience
  - Enables accurate source maps and stack traces for library users
  - Follows React Native library best practices

## 1.2.2

### Patch Changes

- 2f0eac2: feat: add grabbing cursor for web drag gestures

  - Apply grabbing cursor to `dismissGesture` and `zoomPanGesture`
  - Improve web UX with visual drag feedback

## 1.2.1

### Patch Changes

- 9eb8d46: fix: resolve zoom gesture conflicts and coordinate issues

  - Fix pinch zoom out moving to bottom-right and reset x,y coordinates to 0 when scale below 1
  - Fix pinch zoom in conflicts with zoomPanGesture preventing normal zoom operation
  - Fix vertical dismiss gesture conflicts with zoomPanGesture
  - Fix backdrop opacity not changing when moving down (negative y) when scale is 1 or below
  - Add constrainToBounds function to unify boundary constraint logic
  - Fix position jumping on pinch gesture end with smooth stabilization

## 1.2.0

### Minor Changes

- 4ca4f09: feat: improve zoom gestures with focal point and boundary constraints

  #### ✨ Features

  - **Gesture Viewer**: Enhanced zoom gestures with focal point support
    - Pinch zoom now centers on the focal point between two fingers
    - Double-tap zoom centers on the tapped location
    - Added boundary constraints to prevent images from moving outside screen bounds

  #### 🔧 Improvements

  - **Performance**: Removed unnecessary `worklet` declarations and optimized gesture handling

## 1.1.0

### Minor Changes

- 27f895c: feat: add useSnap mode with paging as default

  - Add useSnap boolean prop to toggle between paging and snap modes
  - Add itemSpacing prop for spacing control in snap mode
  - Set paging mode as default behavior (useSnap: false)
  - Add comprehensive TypeScript documentation

## 1.0.1

### Patch Changes

- 60c6e7f: docs: add comprehensive TSDoc comments to GestureViewerProps interface

  - Add detailed descriptions for all props with usage examples
  - Include default values and parameter information
  - Improve developer experience with better IDE autocompletion

## 1.0.0

### Major Changes

- 687ac58: refactor: rename GestureImageViewer to GestureViewer for broader use cases

  #### Changed

  - **BREAKING CHANGE**: Renamed `GestureImageViewer` to `GestureViewer` for broader use cases
  - **BREAKING CHANGE**: Renamed `useImageViewerController` hook to `useGestureViewerController`
  - **BREAKING CHANGE**: Renamed `renderImage` prop to `renderItem` in `GestureViewer`

  #### Migration Guide

  ```tsx
  // Before
  import {
    GestureImageViewer,
    useImageViewerController,
  } from "react-native-gesture-image-viewer";

  <GestureImageViewer renderImage={(item) => <Image source={item} />} />;

  // After
  import {
    GestureViewer,
    useGestureViewerController,
  } from "react-native-gesture-image-viewer";

  <GestureViewer renderItem={(item) => <Image source={item} />} />;
  ```

## 0.5.4

### Patch Changes

- be6a46f: docs(readme): add example.gif in example section

## 0.5.3

### Patch Changes

- 0c4126f: fix(web): resolve FlashList visibility issue due to missing height style

## 0.5.2

### Patch Changes

- c4934c6: chore: exclude src files from npm package

## 0.5.1

### Patch Changes

- 8eec052: feat: add TypeScript type inference for ListComponent props

  The `listProps` provides **type inference based on the selected list component**, ensuring accurate autocompletion and type safety in your IDE.

  ```tsx
  import { FlashList } from "@shopify/flash-list";

  function App() {
    return (
      <GestureImageViewer
        data={images}
        ListComponent={FlashList}
        listProps={
          {
            // ✅ FlashList props autocompletion
          }
        }
      />
    );
  }
  ```

## 0.5.0

### Minor Changes

- 603d0bd: feat: add support for using ScrollView as a list component

## 0.4.0

### Minor Changes

- b7d85b6: feat: replace pagingEnabled with snapToInterval and add itemSpacing prop

  - Replace pagingEnabled with snapToInterval for better control
  - Add itemSpacing prop to customize spacing between items
  - Improve paging flexibility and user experience

## 0.3.2

### Patch Changes

- 5f251a5: docs: initial documentation for React Native Gesture Image Viewer

## 0.3.1

### Patch Changes

- b71007c: fix: resolve state sync issue when modal reopens

  - Fix controller state not updating when modal reopens
  - Implement registry subscription pattern for manager lifecycle
  - Add proper cleanup for manager instances on modal close
  - Ensure external controller syncs with internal viewer state

  Fixes issue where useImageViewerController would lose state when modal closes and reopens due to manager instance deletion

## 0.3.0

### Minor Changes

- 7399cb9: feat(hook): add external controller hook for ImageViewer

  - Add useImageViewerController hook for external control
  - Implement ImageViewerManager with observer pattern
  - Add ImageViewerRegistry for multi-instance management
  - Support programmatic navigation (goToIndex, goToPrevious, goToNext)
  - Enable external state synchronization with internal gestures

## 0.2.0

### Minor Changes

- 5a75405: feat: implement image zoom gestures with pinch, pan, and double-tap

  - Add pinch gesture for zoom in/out with scale limits
  - Add pan gesture for moving zoomed images
  - Add double-tap gesture for zoom toggle
  - Include smooth animations with bezier easing
  - Support conditional gesture enabling

## 0.1.0

### Minor Changes

- e8cbf6c: feat: 🎉 Initial Release react-native-gesture-image-viewer v0.1.0
