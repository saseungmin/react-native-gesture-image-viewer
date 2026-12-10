import { useCallback, useRef, useSyncExternalStore } from 'react';
import { type DerivedValue, useDerivedValue } from 'react-native-reanimated';

import type { GestureViewerPagePositionSource } from './GestureViewerManager';
import { registry } from './GestureViewerRegistry';
import { getLogicalPagePosition } from './renderWindow';

/**
 * Hook to follow the viewer's page position continuously, on the UI thread.
 *
 * Unlike `currentIndex` from `useGestureViewerState`, which only changes once a page
 * transition commits, this value moves with the finger during a swipe, an edge handoff
 * and the settle or page animation that follows.
 *
 * @param id - Viewer instance identifier (default: 'default')
 * @returns A read-only shared value holding the fractional index of the item in view:
 * `1.5` is halfway between the second and third items.
 *
 * @remarks
 * - With `enableLoop`, the value wraps into `[0, totalCount)`: between the last and the first
 *   item it runs from `totalCount - 1` towards `totalCount` and then restarts at `0`.
 * - Without `enableLoop` the value is not clamped. It can go slightly below `0` or above
 *   `totalCount - 1` while the edge resistance gives at the first or last item.
 * - It is `0` while no viewer with this `id` is mounted. A reader that mounts in the same
 *   render as the viewer, for example inside `renderContainer` or next to the viewer in the
 *   same modal, reads `0` for its first frame and the viewer's position from the next one.
 *   With a non-zero `initialIndex`, seed what it draws from `currentIndex` if that frame matters.
 * - The value is derived where it is read, so a viewer whose position nobody reads does no
 *   extra work.
 *
 * @example
 * ```tsx
 * function Dot({ index }: { index: number }) {
 *   const position = useGestureViewerPagePosition();
 *   const { totalCount } = useGestureViewerState();
 *   const style = useAnimatedStyle(() => {
 *     const distance = Math.abs(position.value - index);
 *     // With enableLoop the value wraps: in 5 items, 4.9 is 0.1 away from item 0.
 *     const loopDistance = Math.min(distance, totalCount - distance);
 *
 *     return { opacity: interpolate(loopDistance, [0, 1], [1, 0.4], 'clamp') };
 *   });
 *
 *   return <Animated.View style={[styles.dot, style]} />;
 * }
 * ```
 */
export const useGestureViewerPagePosition = (id = 'default'): DerivedValue<number> => {
  const sourceRef = useRef<GestureViewerPagePositionSource | null>(null);

  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      let unsubscribeFromManager: (() => void) | null = null;

      const unsubscribeFromRegistry = registry.subscribeToManager(id, (manager) => {
        unsubscribeFromManager?.();
        unsubscribeFromManager = null;

        const update = () => {
          const nextSource = manager?.getPagePositionSource() ?? null;

          if (sourceRef.current !== nextSource) {
            sourceRef.current = nextSource;
            onStoreChange();
          }
        };

        if (manager) {
          unsubscribeFromManager = manager.subscribeToPagePositionSource(update);
        }

        update();
      });

      return () => {
        unsubscribeFromRegistry();
        unsubscribeFromManager?.();
      };
    },
    [id],
  );

  const getSnapshot = useCallback(() => sourceRef.current, []);

  const source = useSyncExternalStore(subscribe, getSnapshot);

  return useDerivedValue(() => {
    if (!source) {
      return 0;
    }

    return getLogicalPagePosition(source.visualPage.get(), source.totalCount, source.enableLoop);
  }, [source]);
};
