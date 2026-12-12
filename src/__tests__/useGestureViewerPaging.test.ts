import { act, cleanup, render, renderHook, waitFor } from '@testing-library/react-native';
import React from 'react';
import { View } from 'react-native';
import { GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { fireGestureHandler } from 'react-native-gesture-handler/jest-utils';
import * as Reanimated from 'react-native-reanimated';
import * as Worklets from 'react-native-worklets';

import { PAGE_TRANSITION_CONFIG } from '../gestureViewerAnimation';
import { useGestureViewerPaging } from '../useGestureViewerPaging';

jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual<typeof Reanimated>('react-native-reanimated');
  return { ...actual, useSharedValue: jest.fn(actual.useSharedValue) };
});

const createPagingOptions = ({
  centerVirtualIndex = 0,
  clearPendingWebSingleTap = jest.fn(),
  commitVirtualIndexOnly = jest.fn(),
  currentIndex = 0,
  swipeDistanceThresholdRatio = 0.25,
  swipeEnabled = true,
  swipeVelocityThreshold = 800,
  initialPage = 0,
}: {
  centerVirtualIndex?: number;
  clearPendingWebSingleTap?: jest.Mock;
  commitVirtualIndexOnly?: jest.Mock;
  currentIndex?: number;
  swipeDistanceThresholdRatio?: number;
  swipeEnabled?: boolean;
  swipeVelocityThreshold?: number;
  initialPage?: number;
} = {}) => ({
  centerVirtualIndex,
  clearPendingWebSingleTap,
  commitVirtualIndexOnly,
  currentIndex,
  dataLength: 4,
  enableLoop: false,
  swipeDistanceThresholdRatio,
  swipeEnabled,
  swipeVelocityThreshold,
  initialPage,
  isPinching: false,
  isRotated: false,
  isTriggerOpening: false,
  isZoomed: false,
  pageStride: 320,
  resetTransformImmediately: jest.fn(),
  suppressNativeTap: {
    get: () => false,
    set: jest.fn(),
  } as never,
  pageExtent: 320,
  pagingDirection: 'horizontal' as 'horizontal' | 'vertical',
});

type PagingResult = ReturnType<typeof useGestureViewerPaging>;
type PagingOptions = ReturnType<typeof createPagingOptions>;

function touchDown(gesture: PagingResult['pagingGesture']) {
  gesture.handlers.onTouchesDown?.({ numberOfTouches: 1 } as never, { fail: jest.fn() } as never);
}

function PagingGestureHarness({
  onResult,
  options,
}: {
  onResult: (result: PagingResult) => void;
  options: PagingOptions;
}) {
  const result = useGestureViewerPaging(options);

  onResult(result);

  return React.createElement(
    GestureHandlerRootView,
    null,
    React.createElement(
      GestureDetector,
      { gesture: result.pagingGesture },
      React.createElement(View, { testID: 'paging-gesture-target' }),
    ),
  );
}

async function renderPagingGesture(options: PagingOptions) {
  const results: PagingResult[] = [];

  const rendered = await render(
    React.createElement(PagingGestureHarness, {
      onResult: (result) => results.push(result),
      options,
    }),
  );

  await waitFor(() => {
    expect(results.at(-1)).toBeDefined();
  });

  return {
    get result() {
      const result = results.at(-1);

      if (!result) {
        throw new Error('Paging hook result was not captured');
      }

      return result;
    },
    rendered,
  };
}

async function advancePageTransition() {
  await act(async () => {
    jest.advanceTimersByTime(PAGE_TRANSITION_CONFIG.duration);
  });
  await flushUIUpdates();
}

async function flushUIUpdates() {
  await act(async () => {
    jest.advanceTimersByTime(20);
  });
}

describe('useGestureViewerPaging commands', () => {
  afterEach(() => {
    cleanup();
    jest.useRealTimers();
  });

  it('snaps to a virtual page and clears transition state immediately', async () => {
    const clearPendingWebSingleTap = jest.fn();
    const commitVirtualIndexOnly = jest.fn();
    const { result } = await renderHook(() =>
      useGestureViewerPaging(
        createPagingOptions({
          clearPendingWebSingleTap,
          commitVirtualIndexOnly,
        }),
      ),
    );

    await act(async () => {
      result.current.snapToVirtualPage(2);
    });

    expect(result.current.visualPage.get()).toBe(2);
    expect(commitVirtualIndexOnly).toHaveBeenCalledWith(2);
    expect(result.current.isPageTransitioningRef.current).toBe(false);
    expect(result.current.pageTransitionLocked.get()).toBe(false);
    expect(clearPendingWebSingleTap).toHaveBeenCalledTimes(1);
  });

  it('animates to a virtual page and clears transition state on finish', async () => {
    jest.useFakeTimers();

    const commitVirtualIndexOnly = jest.fn();
    const { result } = await renderHook(() =>
      useGestureViewerPaging(
        createPagingOptions({
          commitVirtualIndexOnly,
        }),
      ),
    );

    await act(async () => {
      result.current.animateToVirtualPage(3);
    });

    expect(result.current.isPageTransitioningRef.current).toBe(true);
    expect(result.current.pageTransitionLocked.get()).toBe(true);

    await act(async () => {
      jest.advanceTimersByTime(PAGE_TRANSITION_CONFIG.duration);
    });
    await flushUIUpdates();

    expect(result.current.visualPage.get()).toBe(3);
    expect(commitVirtualIndexOnly).toHaveBeenCalledWith(3);
    expect(result.current.isPageTransitioningRef.current).toBe(false);
    expect(result.current.pageTransitionLocked.get()).toBe(false);
  });

  it('commits repeated command navigation and unlocks when reduced motion finishes immediately', async () => {
    jest.useFakeTimers();
    const commitVirtualIndexOnly = jest.fn();
    const { result } = await renderHook(
      () => useGestureViewerPaging(createPagingOptions({ commitVirtualIndexOnly })),
      {
        wrapper: ({ children }) =>
          React.createElement(
            React.Fragment,
            null,
            React.createElement(Reanimated.ReducedMotionConfig, {
              mode: Reanimated.ReduceMotion.Always,
            }),
            children,
          ),
      },
    );

    await act(() => result.current.animateToVirtualPage(1));
    expect(result.current.visualPage.get()).toBe(1);
    await advancePageTransition();

    expect(commitVirtualIndexOnly).toHaveBeenNthCalledWith(1, 1);
    expect(result.current.isPageTransitioningRef.current).toBe(false);
    expect(result.current.pageTransitionLocked.get()).toBe(false);

    await act(() => result.current.animateToVirtualPage(2));
    expect(result.current.visualPage.get()).toBe(2);
    await advancePageTransition();

    expect(commitVirtualIndexOnly).toHaveBeenNthCalledWith(2, 2);
    expect(commitVirtualIndexOnly).toHaveBeenCalledTimes(2);
    expect(result.current.isPageTransitioningRef.current).toBe(false);
    expect(result.current.pageTransitionLocked.get()).toBe(false);
  });

  it('cancels an active paging animation without committing a target', async () => {
    jest.useFakeTimers();

    const commitVirtualIndexOnly = jest.fn();
    const { result } = await renderHook(() =>
      useGestureViewerPaging(
        createPagingOptions({
          commitVirtualIndexOnly,
        }),
      ),
    );

    await act(async () => {
      result.current.animateToVirtualPage(3);
    });

    await act(async () => {
      result.current.cancelPagingInteraction();
    });

    expect(commitVirtualIndexOnly).not.toHaveBeenCalled();
    expect(result.current.isPageTransitioningRef.current).toBe(false);
    expect(result.current.pageTransitionLocked.get()).toBe(false);
  });

  it('cancels an unfinished navigation when direction changes and keeps the committed page', async () => {
    jest.useFakeTimers();
    const commitVirtualIndexOnly = jest.fn();
    const options = createPagingOptions({
      centerVirtualIndex: 1,
      currentIndex: 1,
      initialPage: 1,
      commitVirtualIndexOnly,
    });
    const { result, rerender } = await renderHook(
      ({ pagingDirection }: Pick<PagingOptions, 'pagingDirection'>) =>
        useGestureViewerPaging({ ...options, pagingDirection }),
      { initialProps: { pagingDirection: 'horizontal' as PagingOptions['pagingDirection'] } },
    );

    await act(async () => result.current.animateToVirtualPage(2));
    await rerender({ pagingDirection: 'vertical' });
    await advancePageTransition();

    expect(result.current.visualPage.get()).toBe(1);
    expect(result.current.pageTransitionLocked.get()).toBe(false);
    expect(result.current.isPageTransitioningRef.current).toBe(false);
    expect(commitVirtualIndexOnly).not.toHaveBeenCalled();
  });

  it('ignores the old axis recognizer after changing direction during a drag', async () => {
    const options = createPagingOptions();
    const { result, rerender } = await renderHook(
      ({ pagingDirection }: Pick<PagingOptions, 'pagingDirection'>) =>
        useGestureViewerPaging({ ...options, pagingDirection }),
      { initialProps: { pagingDirection: 'horizontal' as PagingOptions['pagingDirection'] } },
    );
    const oldGesture = result.current.pagingGesture;
    await act(async () => {
      touchDown(oldGesture);
      oldGesture.handlers.onStart?.({} as never);
      oldGesture.handlers.onUpdate?.({ translationX: -80 } as never);
    });
    await rerender({ pagingDirection: 'vertical' });
    await act(async () => {
      oldGesture.handlers.onStart?.({} as never);
      oldGesture.handlers.onUpdate?.({ translationX: -160 } as never);
      oldGesture.handlers.onEnd?.({ translationX: -160, velocityX: -1000 } as never, true);
    });
    expect(result.current.visualPage.get()).toBe(0);
    expect(result.current.pageTransitionLocked.get()).toBe(false);
  });

  it.each([false, true])(
    'cancels a held touch before activation across an axis change (round trip: %s)',
    async (roundTrip) => {
      jest.useFakeTimers();
      const commitVirtualIndexOnly = jest.fn();
      const options = createPagingOptions({
        centerVirtualIndex: 1,
        currentIndex: 1,
        initialPage: 1,
        commitVirtualIndexOnly,
      });
      const { result, rerender } = await renderHook(
        ({ pagingDirection }: Pick<PagingOptions, 'pagingDirection'>) =>
          useGestureViewerPaging({ ...options, pagingDirection }),
        { initialProps: { pagingDirection: 'horizontal' as PagingOptions['pagingDirection'] } },
      );

      await act(() => touchDown(result.current.pagingGesture));
      await rerender({ pagingDirection: 'vertical' });
      if (roundTrip) {
        await rerender({ pagingDirection: 'horizontal' });
      }

      const drag = {
        translationX: -240,
        translationY: -240,
        velocityX: 0,
        velocityY: 0,
      } as never;
      const continueDrag = () => {
        const gesture = result.current.pagingGesture;
        gesture.handlers.onStart?.(drag);
        gesture.handlers.onUpdate?.(drag);
        gesture.handlers.onEnd?.(drag, true);
        gesture.handlers.onFinalize?.(drag, true);
      };

      await act(continueDrag);
      await advancePageTransition();

      expect(result.current.visualPage.get()).toBe(1);
      expect(result.current.pageTransitionLocked.get()).toBe(false);
      expect(commitVirtualIndexOnly).not.toHaveBeenCalled();

      await act(() => {
        touchDown(result.current.pagingGesture);
        continueDrag();
      });
      await advancePageTransition();

      expect(result.current.visualPage.get()).toBe(2);
      expect(commitVirtualIndexOnly).toHaveBeenCalledTimes(1);
      expect(commitVirtualIndexOnly).toHaveBeenCalledWith(2);
    },
  );

  it('ignores a completed animation callback queued before the direction changes', async () => {
    jest.useFakeTimers();
    const commitVirtualIndexOnly = jest.fn();
    const options = createPagingOptions({ commitVirtualIndexOnly });
    const queuedCallbacks: (() => void)[] = [];
    const scheduler = jest
      .spyOn(Worklets, 'scheduleOnRN')
      .mockImplementation((callback, ...args) => {
        queuedCallbacks.push(() => (callback as (...values: unknown[]) => void)(...args));
      });

    try {
      const { result, rerender } = await renderHook(
        ({ pagingDirection }: Pick<PagingOptions, 'pagingDirection'>) =>
          useGestureViewerPaging({ ...options, pagingDirection }),
        { initialProps: { pagingDirection: 'horizontal' as PagingOptions['pagingDirection'] } },
      );
      await act(async () => result.current.animateToVirtualPage(1));
      await advancePageTransition();
      expect(queuedCallbacks).toHaveLength(1);
      await rerender({ pagingDirection: 'vertical' });
      await act(async () => queuedCallbacks.forEach((callback) => callback()));

      expect(result.current.visualPage.get()).toBe(0);
      expect(result.current.pageTransitionLocked.get()).toBe(false);
      expect(commitVirtualIndexOnly).not.toHaveBeenCalled();
    } finally {
      scheduler.mockRestore();
    }
  });

  it.each(['command', 'swipe', 'edge handoff'] as const)(
    'rejects a queued %s completion before the UI applies an axis cancellation',
    async (source) => {
      jest.useFakeTimers();
      const commitVirtualIndexOnly = jest.fn();
      const resetTransformImmediately = jest.fn();
      const queuedRNCallbacks: (() => void)[] = [];
      const queuedUIUpdates: (() => void)[] = [];
      const rnScheduler = jest
        .spyOn(Worklets, 'scheduleOnRN')
        .mockImplementation((callback, ...args) => {
          queuedRNCallbacks.push(() => (callback as (...values: unknown[]) => void)(...args));
        });
      const useSharedValue = jest.mocked(Reanimated.useSharedValue);
      const originalUseSharedValue = useSharedValue.getMockImplementation()!;
      type Token = { rn: number; ui: number };
      const wrappedTokens = new WeakMap<object, Reanimated.SharedValue<Token>>();
      let deferTokenWrites = false;
      useSharedValue.mockImplementation((initial) => {
        const shared = originalUseSharedValue(initial);
        if (
          typeof initial !== 'object' ||
          initial === null ||
          !('rn' in initial) ||
          !('ui' in initial)
        ) {
          return shared;
        }

        let wrapped = wrappedTokens.get(shared);
        if (!wrapped) {
          const token = shared as Reanimated.SharedValue<Token>;
          wrapped = {
            ...token,
            get: () => token.get(),
            set: (next) => {
              if (deferTokenWrites) {
                queuedUIUpdates.push(() => token.set(next));
              } else {
                token.set(next);
              }
            },
          };
          wrappedTokens.set(shared, wrapped);
        }
        return wrapped as typeof shared;
      });

      try {
        const options = {
          ...createPagingOptions({ commitVirtualIndexOnly }),
          resetTransformImmediately,
        };
        const { result, rerender } = await renderHook(
          ({ pagingDirection }: Pick<PagingOptions, 'pagingDirection'>) =>
            useGestureViewerPaging({ ...options, pagingDirection }),
          { initialProps: { pagingDirection: 'horizontal' as PagingOptions['pagingDirection'] } },
        );

        await act(() => {
          if (source === 'command') {
            result.current.animateToVirtualPage(1);
          } else if (source === 'edge handoff') {
            result.current.updateEdgeHandoff(-160, true);
            result.current.releaseEdgeHandoff(0, 0);
          } else {
            const gesture = result.current.pagingGesture;
            touchDown(gesture);
            gesture.handlers.onStart?.({} as never);
            gesture.handlers.onUpdate?.({ translationX: -160 } as never);
            gesture.handlers.onEnd?.({ translationX: -160, velocityX: 0 } as never, true);
            gesture.handlers.onFinalize?.({} as never, true);
          }
        });
        await advancePageTransition();
        expect(queuedRNCallbacks.length).toBeGreaterThan(0);

        deferTokenWrites = true;
        await rerender({ pagingDirection: 'vertical' });
        // Native SharedValue writes reach UI asynchronously, even though Jest writes synchronously.
        expect(queuedUIUpdates.length).toBeGreaterThan(0);
        await act(() => queuedRNCallbacks.splice(0).forEach((callback) => callback()));

        expect(commitVirtualIndexOnly).not.toHaveBeenCalled();
        expect(resetTransformImmediately).not.toHaveBeenCalled();
        expect(result.current.isPageTransitioningRef.current).toBe(false);
        expect(result.current.pageTransitionLocked.get()).toBe(false);

        await act(() => queuedUIUpdates.splice(0).forEach((callback) => callback()));
        deferTokenWrites = false;
        expect(result.current.visualPage.get()).toBe(0);

        await act(() => result.current.animateToVirtualPage(2));
        await advancePageTransition();
        await act(() => queuedRNCallbacks.splice(0).forEach((callback) => callback()));
        await flushUIUpdates();

        expect(commitVirtualIndexOnly).toHaveBeenCalledTimes(1);
        expect(commitVirtualIndexOnly).toHaveBeenCalledWith(2);
        expect(result.current.visualPage.get()).toBe(2);
        expect(result.current.isPageTransitioningRef.current).toBe(false);
        expect(result.current.pageTransitionLocked.get()).toBe(false);
      } finally {
        useSharedValue.mockImplementation(originalUseSharedValue);
        rnScheduler.mockRestore();
      }
    },
  );

  it.each([
    { name: 'short swipe', translationX: -40, cancelled: false },
    { name: 'blocked edge swipe', translationX: 120, cancelled: false },
    { name: 'cancelled drag', translationX: -40, cancelled: true },
  ])(
    'keeps the $name locked while its start callback waits behind the release',
    async ({ translationX, cancelled }) => {
      jest.useFakeTimers();
      const commitVirtualIndexOnly = jest.fn();
      const queuedCallbacks: (() => void)[] = [];
      const scheduler = jest
        .spyOn(Worklets, 'scheduleOnRN')
        .mockImplementation((callback, ...args) => {
          queuedCallbacks.push(() => (callback as (...values: unknown[]) => void)(...args));
        });

      try {
        const { result } = await renderHook(() =>
          useGestureViewerPaging(createPagingOptions({ commitVirtualIndexOnly })),
        );
        const gesture = result.current.pagingGesture;
        await act(async () => {
          touchDown(gesture);
          gesture.handlers.onStart?.({} as never);
          gesture.handlers.onUpdate?.({ translationX } as never);
          if (cancelled) {
            gesture.handlers.onFinalize?.({} as never, false);
          } else {
            gesture.handlers.onEnd?.({ translationX, velocityX: 0 } as never, true);
          }
        });

        expect(result.current.pageTransitionLocked.get()).toBe(true);
        expect(queuedCallbacks).toHaveLength(2);
        await act(async () => queuedCallbacks.splice(0).forEach((callback) => callback()));
        expect(result.current.isPageTransitioningRef.current).toBe(true);
        expect(result.current.pageTransitionLocked.get()).toBe(true);

        await act(async () => jest.advanceTimersByTime(2000));
        await act(async () => queuedCallbacks.splice(0).forEach((callback) => callback()));
        await flushUIUpdates();
        expect(result.current.isPageTransitioningRef.current).toBe(false);
        expect(result.current.pageTransitionLocked.get()).toBe(false);
        expect(commitVirtualIndexOnly).not.toHaveBeenCalled();
      } finally {
        scheduler.mockRestore();
      }
    },
  );
});

describe('useGestureViewerPaging vertical gestures', () => {
  afterEach(() => {
    cleanup();
    jest.useRealTimers();
  });

  it('uses the vertical recognizer and height threshold independently of page spacing', async () => {
    jest.useFakeTimers();
    const commitVirtualIndexOnly = jest.fn();
    const { result } = await renderPagingGesture({
      ...createPagingOptions({ commitVirtualIndexOnly, swipeVelocityThreshold: 100_000 }),
      pagingDirection: 'vertical',
      pageExtent: 800,
      pageStride: 820,
    });
    expect(result.pagingGesture.config.activeOffsetYStart).toBe(-10);
    expect(result.pagingGesture.config.failOffsetXEnd).toBe(10);
    await act(async () => {
      touchDown(result.pagingGesture);
      fireGestureHandler(result.pagingGesture, [{ translationY: -200, velocityY: 0 }]);
    });
    await advancePageTransition();
    expect(commitVirtualIndexOnly).not.toHaveBeenCalled();
    await act(async () => {
      touchDown(result.pagingGesture);
      fireGestureHandler(result.pagingGesture, [{ translationY: -201, velocityY: 0 }]);
    });
    await advancePageTransition();
    expect(commitVirtualIndexOnly).toHaveBeenCalledWith(1);
  });

  it('moves to the previous page on a downward velocity above the threshold', async () => {
    jest.useFakeTimers();
    const commitVirtualIndexOnly = jest.fn();
    const { result } = await renderPagingGesture({
      ...createPagingOptions({
        centerVirtualIndex: 1,
        currentIndex: 1,
        initialPage: 1,
        commitVirtualIndexOnly,
        swipeDistanceThresholdRatio: 10,
      }),
      pagingDirection: 'vertical',
      pageExtent: 800,
      pageStride: 800,
    });
    await act(async () => {
      touchDown(result.pagingGesture);
      fireGestureHandler(result.pagingGesture, [{ translationY: 10, velocityY: 800 }]);
    });
    await advancePageTransition();
    expect(commitVirtualIndexOnly).not.toHaveBeenCalled();
    await act(async () => {
      touchDown(result.pagingGesture);
      fireGestureHandler(result.pagingGesture, [{ translationY: 10, velocityY: 801 }]);
    });
    await advancePageTransition();
    expect(commitVirtualIndexOnly).toHaveBeenCalledWith(0);
  });

  it('returns the vertical velocity to the item when a handoff flick goes back inside', async () => {
    const { result } = await renderHook(() =>
      useGestureViewerPaging({
        ...createPagingOptions(),
        pagingDirection: 'vertical',
        pageExtent: 800,
        pageStride: 800,
      }),
    );
    await act(async () => {
      result.current.updateEdgeHandoff(-40, true);
      expect(result.current.releaseEdgeHandoff(20, 100)).toBe(100);
    });
  });

  it('ignores a mostly horizontal handoff velocity and commits a vertical flick', async () => {
    jest.useFakeTimers();
    const commitVirtualIndexOnly = jest.fn();
    const { result } = await renderHook(() =>
      useGestureViewerPaging({
        ...createPagingOptions({ commitVirtualIndexOnly }),
        pagingDirection: 'vertical',
        pageExtent: 800,
        pageStride: 800,
      }),
    );
    await act(async () => {
      result.current.updateEdgeHandoff(-40, true);
      expect(result.current.releaseEdgeHandoff(-1200, -900)).toBe(0);
    });
    await advancePageTransition();
    expect(commitVirtualIndexOnly).not.toHaveBeenCalled();
    await act(async () => {
      result.current.updateEdgeHandoff(-40, true);
      expect(result.current.releaseEdgeHandoff(0, -900)).toBe(0);
    });
    await advancePageTransition();
    expect(commitVirtualIndexOnly).toHaveBeenCalledWith(1);
  });
});

describe('useGestureViewerPaging horizontal gesture thresholds', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('settles at the custom distance boundary and commits beyond it', async () => {
    jest.useFakeTimers();

    const commitVirtualIndexOnly = jest.fn();
    const { result } = await renderPagingGesture(
      createPagingOptions({
        commitVirtualIndexOnly,
        swipeDistanceThresholdRatio: 0.5,
        swipeVelocityThreshold: 100_000,
      }),
    );

    await act(async () => {
      touchDown(result.pagingGesture);
      fireGestureHandler(result.pagingGesture, [{ translationX: -160, velocityX: 0 }]);
    });
    await advancePageTransition();

    expect(commitVirtualIndexOnly).not.toHaveBeenCalled();

    await act(async () => {
      touchDown(result.pagingGesture);
      fireGestureHandler(result.pagingGesture, [{ translationX: -161, velocityX: 0 }]);
    });
    await advancePageTransition();

    expect(commitVirtualIndexOnly).toHaveBeenCalledWith(1);
  });

  it('settles at the custom velocity boundary and commits beyond it', async () => {
    jest.useFakeTimers();

    const commitVirtualIndexOnly = jest.fn();
    const { result } = await renderPagingGesture(
      createPagingOptions({
        commitVirtualIndexOnly,
        swipeDistanceThresholdRatio: 10,
        swipeVelocityThreshold: 100,
      }),
    );

    await act(async () => {
      touchDown(result.pagingGesture);
      fireGestureHandler(result.pagingGesture, [{ translationX: -10, velocityX: -100 }]);
    });
    await advancePageTransition();

    expect(commitVirtualIndexOnly).not.toHaveBeenCalled();

    await act(async () => {
      touchDown(result.pagingGesture);
      fireGestureHandler(result.pagingGesture, [{ translationX: -10, velocityX: -101 }]);
    });
    await advancePageTransition();

    expect(commitVirtualIndexOnly).toHaveBeenCalledWith(1);
  });

  it('uses custom thresholds for previous-page movement', async () => {
    jest.useFakeTimers();

    const commitVirtualIndexOnly = jest.fn();
    const { result } = await renderPagingGesture(
      createPagingOptions({
        commitVirtualIndexOnly,
        currentIndex: 1,
        swipeDistanceThresholdRatio: 0.5,
        swipeVelocityThreshold: 100_000,
        initialPage: 0,
      }),
    );

    await act(async () => {
      touchDown(result.pagingGesture);
      fireGestureHandler(result.pagingGesture, [{ translationX: 161, velocityX: 0 }]);
    });
    await advancePageTransition();

    expect(commitVirtualIndexOnly).toHaveBeenCalledWith(-1);
  });

  it('releases active paging immediately when a pinch adds a second pointer', async () => {
    const { result } = await renderHook(() => useGestureViewerPaging(createPagingOptions()));
    const gesture = result.current.pagingGesture;

    await act(async () => {
      touchDown(gesture);
      gesture.handlers.onStart?.({} as never);
      gesture.handlers.onUpdate?.({ translationX: -64 } as never);
    });

    expect(result.current.pageTransitionLocked.get()).toBe(true);
    expect(result.current.visualPage.get()).toBe(0.2);

    const stateManager = { fail: jest.fn() };

    await act(async () => {
      gesture.handlers.onTouchesDown?.({ numberOfTouches: 2 } as never, stateManager as never);
    });

    expect(stateManager.fail).toHaveBeenCalledTimes(1);
    expect(result.current.pageTransitionLocked.get()).toBe(false);

    await act(async () => {
      gesture.handlers.onFinalize?.({} as never, false);
    });

    expect(result.current.pageTransitionLocked.get()).toBe(false);
  });

  it('snaps visual page to the committed page when pinch takes over active paging', async () => {
    const { result } = await renderHook(() =>
      useGestureViewerPaging(
        createPagingOptions({
          centerVirtualIndex: 1,
          currentIndex: 1,
          initialPage: 1,
        }),
      ),
    );
    const gesture = result.current.pagingGesture;

    await act(async () => {
      touchDown(gesture);
      gesture.handlers.onStart?.({} as never);
      gesture.handlers.onUpdate?.({ translationX: -80 } as never);
    });

    expect(result.current.visualPage.get()).toBe(1.25);

    const stateManager = { fail: jest.fn() };

    await act(async () => {
      gesture.handlers.onTouchesDown?.({ numberOfTouches: 2 } as never, stateManager as never);
    });

    expect(stateManager.fail).toHaveBeenCalledTimes(1);
    expect(result.current.visualPage.get()).toBe(1);
    expect(result.current.pageTransitionLocked.get()).toBe(false);
  });

  it('disables the pan gesture when horizontal swipe is disabled', async () => {
    const { result } = await renderHook(() =>
      useGestureViewerPaging(createPagingOptions({ swipeEnabled: false })),
    );
    const gestureConfig = result.current.pagingGesture.config;

    expect(gestureConfig.enabled).toBe(false);
  });

  it('resets the outgoing zoom before an edge handoff commits the next page', async () => {
    jest.useFakeTimers();
    const commitVirtualIndexOnly = jest.fn();
    const resetTransformImmediately = jest.fn();
    const { result } = await renderHook(() =>
      useGestureViewerPaging({
        ...createPagingOptions({ commitVirtualIndexOnly }),
        resetTransformImmediately,
      }),
    );

    await act(async () => {
      result.current.updateEdgeHandoff(-160, true);
    });
    expect(result.current.visualPage.get()).toBe(0.5);

    await act(async () => {
      expect(result.current.releaseEdgeHandoff(0, 0)).toBe(0);
    });
    expect(result.current.pageTransitionLocked.get()).toBe(true);
    await advancePageTransition();

    expect(commitVirtualIndexOnly).toHaveBeenCalledWith(1);
    expect(resetTransformImmediately).toHaveBeenCalledTimes(1);
    expect(resetTransformImmediately.mock.invocationCallOrder[0]).toBeLessThan(
      commitVirtualIndexOnly.mock.invocationCallOrder[0]!,
    );
    expect(result.current.pageTransitionLocked.get()).toBe(false);
  });
});
