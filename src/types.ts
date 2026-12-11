import type React from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import type { WithDecayConfig, WithTimingConfig } from 'react-native-reanimated';

// Select individual fields across Reanimated's decay union without exposing
// velocity, clamp, reduceMotion, or future upstream options in our public API.
type DecayConfigField<Field extends string, Config = WithDecayConfig> = Config extends unknown
  ? Field extends keyof Config
    ? Config[Field]
    : never
  : never;

export type GestureViewerPanInertiaConfig = {
  /** Explicitly enables inertia when passing a configuration object. */
  enabled: boolean;
  /**
   * Velocity decay rate. Values closer to 1 glide longer.
   * @remarks Finite values strictly between 0 and 1; otherwise uses the default.
   * @defaultValue 0.9997
   */
  deceleration?: DecayConfigField<'deceleration'>;
  /**
   * Multiplier applied to the release velocity when calculating movement.
   * @remarks Must be finite and greater than zero; otherwise uses the default.
   * @defaultValue 0.5
   */
  velocityFactor?: DecayConfigField<'velocityFactor'>;
  /**
   * Allows a brief overshoot at the content bounds before returning to the edge.
   * @defaultValue true
   */
  rubberBandEffect?: DecayConfigField<'rubberBandEffect'>;
  /**
   * Strength of the return from an overshoot. Ignored when rubberBandEffect is false.
   * @remarks Must be finite and greater than zero; otherwise uses the default.
   * @defaultValue 1
   */
  rubberBandFactor?: DecayConfigField<'rubberBandFactor'>;
};

export type GestureViewerEdgeHandoffPagingConfig = {
  /** Explicitly enables edge-handoff paging when passing a configuration object. */
  enabled: boolean;
  /**
   * Drag distance in points past the zoomed item's edge before the page starts to follow the finger.
   * @remarks Must be finite and non-negative; otherwise uses the default.
   * @defaultValue 0
   */
  threshold?: number;
};

export type TriggerRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type GestureViewerSingleTapEvent<ItemT> = {
  x: number;
  y: number;
  index: number;
  item: ItemT;
};

export type GestureViewerItemDimensions = Readonly<{
  /**
   * Natural/source content width. Must be finite and greater than zero.
   */
  width: number;
  /**
   * Natural/source content height. Must be finite and greater than zero.
   */
  height: number;
}>;

export type GestureViewerItemDimensionsResolver<ItemT> = (
  item: ItemT,
  index: number,
) => GestureViewerItemDimensions | undefined;

export type GestureViewerItemKey = string | number;

export type GestureViewerItemKeyResolver<ItemT> = (
  item: ItemT,
  index: number,
) => GestureViewerItemKey;

export type GestureViewerRenderItemInfo = {
  /**
   * Whether the rendered item is currently active.
   * @remarks The current item remains active during a page transition. When the transition finishes on another item, that item becomes active.
   */
  readonly isActive: boolean;
  /**
   * Registers natural/source dimensions for the rendered item after they become available.
   * @remarks Call this from an image load or event callback, or from a passive `useEffect` after commit. Do not call it during render or from a descendant layout effect.
   */
  readonly setItemDimensions: (dimensions: GestureViewerItemDimensions) => void;
};

export type GestureViewerDismissDirection = 'down' | 'up' | 'both';

export type GestureViewerPagingDirection = 'horizontal' | 'vertical';

export interface GestureViewerSwipeConfig {
  /**
   * Enables user-driven page swipes. Controller navigation and autoplay stay available when false.
   * @defaultValue true
   */
  enabled?: boolean;
  /**
   * Distance threshold as a ratio of viewer width for horizontal paging or height for vertical paging.
   * @remarks A page commits when distance or velocity is strictly greater than its threshold. Zero and finite values greater than one are accepted. Negative and non-finite values use the default.
   * @defaultValue 0.25
   */
  distanceThresholdRatio?: number;
  /**
   * Release velocity threshold along the paging axis, in points per second.
   * @remarks A page commits when distance or velocity is strictly greater than its threshold. Zero is accepted. Negative and non-finite values use the default.
   * @defaultValue 800
   */
  velocityThreshold?: number;
}

export interface GestureViewerPagingConfig<
  Direction extends GestureViewerPagingDirection = GestureViewerPagingDirection,
> {
  /**
   * Axis used for page layout, swipes, controller navigation, and autoplay.
   * @defaultValue 'horizontal'
   */
  direction?: Direction;
  /**
   * Page swipe settings for the selected axis.
   * @remarks In horizontal mode, each specified field takes precedence over horizontalSwipe. Vertical mode uses these settings and defaults.
   */
  swipe?: GestureViewerSwipeConfig;
}

type DismissDirectionFor<Direction extends GestureViewerPagingDirection> =
  Direction extends 'vertical' ? never : GestureViewerDismissDirection;

export interface TriggerAnimationConfig extends WithTimingConfig {
  /**
   * Animation duration in milliseconds
   * @defaultValue 300
   */
  duration?: WithTimingConfig['duration'];
  /**
   * Animation easing function
   * @defaultValue Easing.bezier(0.25, 0.1, 0.25, 1.0)
   */
  easing?: WithTimingConfig['easing'];
  /**
   * Callback function called after animation completion
   */
  onAnimationComplete?: () => void;
}

export interface GestureViewerProps<
  ItemT,
  Direction extends GestureViewerPagingDirection = GestureViewerPagingDirection,
> {
  /**
   * When you want to efficiently manage multiple `GestureViewer` instances, you can use the `id` prop to use multiple `GestureViewer` components.
   * @remarks `GestureViewer` automatically removes instances from memory when components are unmounted, so no manual memory management is required.
   * @defaultValue 'default'
   */
  id?: string;
  /**
   * The data to display in the `GestureViewer`.
   */
  data: ItemT[];
  /**
   * The index of the item to display in the `GestureViewer` when the component is mounted.
   * @defaultValue 0
   */
  initialIndex?: number;
  /**
   * A callback function that is called when the `GestureViewer` is dismissed.
   */
  onDismiss?: () => void;
  /**
   * A callback function that is called when the dismiss interaction starts.
   * @remarks Useful to hide external UI (e.g., headers, buttons) while the dismiss gesture/animation is in progress.
   */
  onDismissStart?: () => void;
  /**
   * A callback function that is called to render the item.
   * @param item - The item to render.
   * @param index - The index of the item in `data`.
   * @param info - Render state for this mounted slot.
   */
  renderItem: (item: ItemT, index: number, info: GestureViewerRenderItemInfo) => React.ReactElement;
  /**
   * A callback function that is called when a single tap is confirmed on the viewer content.
   * @remarks
   * - The callback runs only after the tap is resolved as a single tap, so it may be slightly delayed when double-tap zoom is enabled.
   * - It is not called for swipe, pinch, dismiss, or double-tap zoom gestures.
   * - Prefer this callback over overlaying a pressable in `renderContainer` for fullscreen tap handling.
   */
  onSingleTap?: (event: GestureViewerSingleTapEvent<ItemT>) => void;
  /**
   * Returns natural/source dimensions for an item when they are already known.
   * @remarks Return `undefined` while dimensions are unavailable. Invalid dimensions fall back to the viewer cell size.
   */
  getItemDimensions?: GestureViewerItemDimensionsResolver<ItemT>;
  /**
   * Returns a stable logical key for an item when the same logical item may be recreated as a new object.
   * @remarks Use this when item identity is not object-stable across rerenders. The key must identify the same rendered content and change when the rendered source or natural dimensions change. Do not return the array index alone. When omitted, runtime dimensions are only reused for the exact same item object.
   */
  getItemKey?: GestureViewerItemKeyResolver<ItemT>;
  /**
   * A callback function that is called to render the container.
   * @remarks Useful for composing additional UI (e.g., close button, toolbars) around the viewer.
   * Prefer `onSingleTap` for fullscreen tap handling instead of overlaying a pressable over the viewer content.
   * The second argument provides control helpers such as `dismiss()` to close the viewer.
   *
   * @param children - The viewer content to be rendered inside your container.
   * @param helpers - Control helpers for the viewer. Currently includes `dismiss()`.
   * @returns A React element that wraps and renders the provided `children`.
   */
  renderContainer?: (
    children: React.ReactElement,
    helpers: { dismiss: () => void },
  ) => React.ReactElement;
  /**
   * The width of the `GestureViewer`.
   * @remarks If you don't set this prop, the width of the `GestureViewer` will be the same as the width of the screen.
   * @defaultValue screen width
   */
  width?: number;
  /**
   * The height of the `GestureViewer`.
   * @remarks If you don't set this prop, the height of the `GestureViewer` will be the same as the height of the screen.
   * @defaultValue screen height
   */
  height?: number;
  /**
   * The style of the backdrop.
   */
  backdropStyle?: StyleProp<ViewStyle>;
  /**
   * The style of the container.
   */
  containerStyle?: StyleProp<ViewStyle>;
  /**
   * Auto play mode.
   * @remarks
   * - When `true`, the viewer will automatically play the next item after the specified interval.
   * - When `enableLoop` is enabled, the viewer will loop back to the first item after the last item.
   * - When `enableLoop` is disabled, the viewer will stop at the last item.
   * - When there is only one item, auto-play is disabled.
   * - When zoom or rotate gestures are detected, the auto-play will be paused.
   * @defaultValue false
   */
  autoPlay?: boolean;
  /**
   * Auto play interval.
   * @remarks
   * - When `autoPlay` is enabled, the viewer advances to the next item after the specified interval (ms).
   * - Must be a positive integer. Values below 250ms are clamped to 250ms at runtime.
   * @defaultValue 3000
   */
  autoPlayInterval?: number;
  /**
   * Paging axis and page swipe settings.
   * @remarks Vertical paging advances upward and dismisses with a left or right swipe. Horizontal paging preserves the existing vertical dismiss directions.
   */
  paging?: GestureViewerPagingConfig<Direction>;
  /**
   * Dismiss gesture options.
   * @remarks Horizontal paging uses vertical dismiss gestures. Vertical paging dismisses in either horizontal direction.
   */
  dismiss?: {
    /**
     * When `false`, dismiss gesture is disabled.
     * @defaultValue true
     */
    enabled?: boolean;
    /**
     * Controls which vertical swipe direction can trigger `onDismiss`.
     * @remarks Applies to horizontal paging only. Vertical paging dismisses left or right and ignores this field at runtime. Use `down` for downward dismiss, `up` for upward dismiss, or `both` for either vertical direction.
     * @defaultValue 'down'
     */
    direction?: DismissDirectionFor<Direction>;
    /**
     * Drag distance in points along the dismiss axis required to call `onDismiss`.
     * @defaultValue 80
     */
    threshold?: number;
    /**
     * Resistance applied to movement along the dismiss axis.
     * @defaultValue 2
     */
    resistance?: number;
    /**
     * By default, the background `opacity` gradually decreases as you drag in the configured dismiss direction.
     * @remarks When `false`, this animation is disabled.
     * @defaultValue true
     */
    fadeBackdrop?: boolean;
  };
  /**
   * Horizontal swipe gesture options.
   * @remarks Controls user-driven left/right page swipe gestures. Controller navigation and autoplay remain available when disabled.
   * @deprecated Use paging.swipe. Each specified paging.swipe field takes precedence in horizontal mode. Vertical mode ignores horizontalSwipe.
   */
  horizontalSwipe?: {
    /**
     * When `false`, user-driven horizontal page swipe gestures are disabled.
     * @defaultValue true
     */
    enabled?: boolean;
    /**
     * Distance threshold as a ratio of viewer width.
     * @remarks A page commits when absolute horizontal translation is strictly greater than `width * distanceThresholdRatio`, or when velocity passes `velocityThreshold`. Zero and finite values greater than `1` are accepted; negative and non-finite values fall back to the default.
     * @defaultValue 0.25
     */
    distanceThresholdRatio?: number;
    /**
     * Horizontal velocity threshold in points per second.
     * @remarks A page commits when absolute horizontal velocity is strictly greater than `velocityThreshold`, or when distance passes `distanceThresholdRatio`. Zero and every finite non-negative value are accepted; negative and non-finite values fall back to the default.
     * @defaultValue 800
     */
    velocityThreshold?: number;
  };
  /**
   * Only works when zoom is active, allows moving item position when zoomed.
   * @remarks When `false`, gesture movement is disabled during zoom.
   * @defaultValue true
   */
  enablePanWhenZoomed?: boolean;
  /**
   * Momentum after releasing a zoomed pan. Requires enablePanWhenZoomed.
   * Pass true for defaults, or an object with enabled: true to customize.
   * Respects the system reduced-motion setting. Settles within the content bounds.
   * @defaultValue false
   */
  panInertia?: boolean | GestureViewerPanInertiaConfig;
  /**
   * Continues a zoomed pan into paging once the item reaches its edge along the paging axis.
   * Requires enablePanWhenZoomed and enabled page swipes.
   * Pass true for defaults, or an object with enabled: true to customize.
   * The drag past the edge moves the page, page swipe thresholds decide the release,
   * and the incoming item arrives at its fitted scale.
   * @defaultValue false
   */
  edgeHandoffPaging?: boolean | GestureViewerEdgeHandoffPagingConfig;
  /**
   * Controls two-finger pinch gestures.
   * @remarks When `false`, two-finger zoom gestures are disabled.
   * @defaultValue true
   */
  enablePinchZoom?: boolean;
  /**
   * Controls double-tap zoom gestures.
   * @remarks When `false`, double-tap zoom gestures are disabled.
   * @defaultValue true
   */
  enableDoubleTapZoom?: boolean;
  /**
   * Enables infinite loop navigation.
   * @defaultValue false
   */
  enableLoop?: boolean;
  /**
   * Number of mounted render-window slots including the current item.
   * @remarks Values are normalized to an odd number of at least 3. For example, `4` becomes `5`.
   * @defaultValue 3
   */
  windowSize?: number;
  /**
   * Visual space between pages along the paging axis.
   * @remarks Page stride is viewer width plus spacing for horizontal paging or viewer height plus spacing for vertical paging. Zoom bounds use both viewer dimensions.
   * @defaultValue 0
   */
  pageSpacing?: number;
  /**
   * The maximum zoom scale.
   * @defaultValue 2
   */
  maxZoomScale?: number;
  /**
   * Trigger-based animation settings
   * @remarks You can customize animation duration, easing, and system reduce-motion behavior.
   *
   * @example
   * ```tsx
   * <GestureViewer
   *   triggerAnimation={{
   *     duration: 250,
   *     easing: Easing.out(Easing.cubic),
   *     reduceMotion: 'system',
   *     onAnimationComplete: () => {
   *       console.log('Animation complete');
   *     },
   *   }}
   * />
   * ```
   */
  triggerAnimation?: TriggerAnimationConfig;
}

/**
 * Supported rotation angles in degrees.
 */
export type RotationAngle = 0 | 90 | 180 | 270 | 360;

/**
 * Controller for managing gesture-based image/content viewer interactions.
 * Provides navigation, zoom, and rotation capabilities with state management.
 */
export type GestureViewerController = {
  /**
   * Navigates to the specified index in the viewer.
   * Updates the currentIndex in the controller state.
   *
   * @param index - The target index (must be between 0 and totalCount - 1)
   * Out-of-range indexes are ignored.
   *
   * @example
   * ```typescript
   * const { totalCount } = useGestureViewerState();
   *
   * controller.goToIndex(0); // Go to first item
   * controller.goToIndex(totalCount - 1); // Go to last item
   * ```
   */
  goToIndex: (index: number, options?: { animated?: boolean }) => void;

  /**
   * Navigates to the previous item in the sequence.
   * If already at the first item, behavior depends on implementation (may wrap or do nothing).
   * Updates currentIndex in the controller state.
   */
  goToPrevious: () => void;

  /**
   * Navigates to the next item in the sequence.
   * If already at the last item, behavior depends on implementation (may wrap or do nothing).
   * Updates currentIndex in the controller state.
   */
  goToNext: () => void;

  /**
   * Zooms in by the specified multiplier.
   *
   * @param multiplier - The zoom multiplier (0.01 - 1.0). Higher values zoom in more.
   * @defaultValue 0.25
   *
   * @example
   * ```typescript
   * controller.zoomIn(); // Zoom in by 25%
   * controller.zoomIn(0.5); // Zoom in by 50%
   * ```
   */
  zoomIn: (multiplier?: number) => void;

  /**
   * Zooms out by the specified multiplier.
   *
   * @param multiplier - The zoom multiplier (0.01 - 1.0). Higher values zoom out more.
   * @defaultValue 0.25
   *
   * @example
   * ```typescript
   * controller.zoomOut(); // Zoom out by 25%
   * controller.zoomOut(0.1); // Zoom out by 10%
   * ```
   */
  zoomOut: (multiplier?: number) => void;

  /**
   * Resets the zoom level to the specified scale.
   *
   * @param scale - The scale to reset to (1.0 = original size)
   * @defaultValue 1.0
   *
   * @example
   * ```typescript
   * controller.resetZoom(); // Reset to original size
   * controller.resetZoom(0.5); // Reset to 50% of original size
   * ```
   */
  resetZoom: (scale?: number) => void;

  /**
   * Rotates the content by the specified angle.
   *
   * @param angle - Rotation angle in degrees. Must be one of: 0, 90, 180, 270, 360
   * @param clockwise - Direction of rotation when angle is not 0 or 360
   * @defaultValue angle: `90`, clockwise: `true`
   *
   * @remarks
   * - Angle 0 or 360 resets rotation regardless of clockwise parameter
   * - The clockwise parameter only affects rotation when angle is 90, 180, or 270
   * - Rotation is cumulative and affects the current orientation
   *
   * @example
   * ```typescript
   * controller.rotate(); // Rotate 90 degrees clockwise
   * controller.rotate(0); // Reset rotation
   * controller.rotate(90, false); // Rotate 90 degrees counter-clockwise
   * controller.rotate(180); // Rotate 180 degrees (clockwise by default)
   * controller.rotate(270, false); // Rotate 270 degrees counter-clockwise
   * controller.rotate(360); // Reset rotation (same as 0)
   * ```
   */
  rotate: (angle?: RotationAngle, clockwise?: boolean) => void;
};

/**
 * State information for the gesture viewer controller.
 * Contains read-only properties that reflect the current state.
 */
export type GestureViewerState = {
  /**
   * The current index of the active item in the viewer.
   *
   * @remarks
   * This value is automatically updated when navigation methods are called.
   *
   * @example
   * ```typescript
   * console.log(`Currently viewing item ${currentIndex + 1} of ${totalCount}`);
   * ```
   */
  readonly currentIndex: number;

  /**
   * The total number of items available in the viewer.
   *
   * @remarks
   * This value determines the valid range for currentIndex (0 to totalCount - 1).
   *
   * @example
   * ```typescript
   * const hasNext = currentIndex < totalCount - 1;
   * const hasPrevious = currentIndex > 0;
   * ```
   */
  readonly totalCount: number;
};

export type GestureViewerEventType = 'zoomChange' | 'rotationChange' | 'tap';

export type SingleTapEventData = { kind: 'single'; x: number; y: number; index: number };

export type GestureViewerEventData = {
  zoomChange: { scale: number; previousScale: number | null };
  rotationChange: { rotation: number; previousRotation: number | null };
  tap: SingleTapEventData;
};

export type GestureViewerEventCallback<T extends GestureViewerEventType> = (
  data: GestureViewerEventData[T],
) => void;
