import { useCallback, useRef, useSyncExternalStore } from 'react';
import { type DerivedValue, useDerivedValue } from 'react-native-reanimated';

import type { GestureViewerPagePositionSource } from './GestureViewerManager';
import { getLogicalPagePosition } from './gestureViewerPaging';
import { registry } from './GestureViewerRegistry';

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
 * - It is `0` while no viewer with this `id` is mounted.
 * - The value is derived where it is read, so a viewer whose position nobody reads does no
 *   extra work.
 *
 * @example
 * ```tsx
 * function Dot({ index }: { index: number }) {
 *   const position = useGestureViewerPagePosition();
 *   const style = useAnimatedStyle(() => ({
 *     opacity: interpolate(Math.abs(position.value - index), [0, 1], [1, 0.4], 'clamp'),
 *   }));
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
