import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { useDerivedValue } from 'react-native-reanimated';

import { registry } from './GestureViewerRegistry';
import { getLogicalPagePosition } from './renderWindow';
import type { GestureViewerAnimatedState } from './types';

/**
 * Hook to read viewer values in Reanimated worklets, updated on the UI thread.
 *
 * @param id - Viewer instance identifier (default: 'default')
 * @returns `{ pagePosition }`, see {@link GestureViewerAnimatedState}.
 *
 * @remarks
 * Values are derived where they are read, so a viewer nobody reads does no extra work.
 *
 * @example
 * ```tsx
 * function Dot({ index, enableLoop }: { index: number; enableLoop: boolean }) {
 *   const { pagePosition } = useGestureViewerAnimatedState();
 *   const { totalCount } = useGestureViewerState();
 *   const style = useAnimatedStyle(() => {
 *     const distance = Math.abs(pagePosition.value - index);
 *     // With enableLoop the position wraps: in 5 items, 4.9 is 0.1 away from item 0.
 *     const dotDistance = enableLoop ? Math.min(distance, totalCount - distance) : distance;
 *
 *     return { opacity: interpolate(dotDistance, [0, 1], [1, 0.4], 'clamp') };
 *   });
 *
 *   return <Animated.View style={[styles.dot, style]} />;
 * }
 * ```
 */
export const useGestureViewerAnimatedState = (id = 'default'): GestureViewerAnimatedState => {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      let unsubscribeFromManager: (() => void) | null = null;

      const unsubscribeFromRegistry = registry.subscribeToManager(id, (manager) => {
        unsubscribeFromManager?.();
        unsubscribeFromManager = null;

        if (manager) {
          unsubscribeFromManager = manager.subscribeToPagePositionSource(onStoreChange);
        }

        onStoreChange();
      });

      return () => {
        unsubscribeFromRegistry();
        unsubscribeFromManager?.();
      };
    },
    [id],
  );

  const getSnapshot = useCallback(
    () => registry.getManager(id)?.getPagePositionSource() ?? null,
    [id],
  );

  const source = useSyncExternalStore(subscribe, getSnapshot);

  const pagePosition = useDerivedValue(
    () => {
      if (!source) {
        return 0;
      }

      return getLogicalPagePosition(source.visualPage.get(), source.totalCount, source.enableLoop);
    },
    Platform.OS === 'web' ? [source] : undefined,
  );

  return useMemo(() => ({ pagePosition }), [pagePosition]);
};
