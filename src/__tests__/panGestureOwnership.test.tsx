import { act, cleanup, renderHook } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { PAGE_TRANSITION_CONFIG } from '../gestureViewerAnimation';
import { composeGestureViewerGestures } from '../gestureViewerGestures';
import { useGestureViewer } from '../useGestureViewer';

describe('pan gesture ownership', () => {
  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['queueMicrotask'] });
  });

  afterEach(async () => {
    await cleanup();
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it.each([
    ['near the edge', 5, -12, -450, 0, 1],
    ['large first move', 700, -60, -260, 11, 1],
    ['small first move', 700, -11, -260, 0, 1],
    ['single move', 700, -300, -300, 15, 1],
    ['below the page threshold', 700, -60, -220, 0, 0],
  ] as const)('uses the full web drag distance (%s)', async (_, x, first, total, dy, expected) => {
    jest.replaceProperty(Platform, 'OS', 'web');
    const { result } = await renderHook(() =>
      useGestureViewer({ data: ['a', 'b'], width: 900, height: 800 }),
    );
    const { horizontalPagingGesture: pan } = result.current;
    expect(pan.config.manualActivation).not.toBe(true);
    const move = (dx: number) => ({
      absoluteX: x + dx,
      absoluteY: 200 + dy,
      translationX: dx - first,
      translationY: 0,
      velocityX: 0,
    });
    await act(() => {
      pan.handlers.onBegin?.({ absoluteX: x, absoluteY: 200 } as never);
      pan.handlers.onStart?.(move(first) as never);
      pan.handlers.onUpdate?.(move(first) as never);
      if (total !== first) pan.handlers.onUpdate?.(move(total) as never);
    });
    expect(result.current.visualPage.get()).toBeCloseTo(-total / 900);
    await act(() => {
      pan.handlers.onEnd?.(move(total) as never, true);
      pan.handlers.onFinalize?.(move(total) as never, true);
    });
    await act(() => jest.advanceTimersByTime(PAGE_TRANSITION_CONFIG.duration + 500));
    expect(result.current.currentIndex).toBe(expected);
  });

  it.each([
    ['horizontal', -60, 15, 1, 0],
    ['vertical', -15, 60, 0, 1],
    ['tied', -20, 20, 0, 0],
    ['at threshold', -10, 0, 0, 0],
  ] as const)(
    'locks a web drag to its first clear axis (%s)',
    async (_, dx, dy, index, dismissals) => {
      jest.replaceProperty(Platform, 'OS', 'web');
      const onDismiss = jest.fn();
      const { result } = await renderHook(() =>
        useGestureViewer({ data: ['a', 'b'], width: 900, height: 800, onDismiss }),
      );
      const { horizontalPagingGesture, dismissGesture } = result.current;
      composeGestureViewerGestures(result.current).prepare();
      expect(horizontalPagingGesture.config.simultaneousWith).toContain(dismissGesture);
      const start = { absoluteX: 500, absoluteY: 200 };
      const first = { absoluteX: 500 + dx, absoluteY: 200 + dy, translationX: 0, translationY: 0 };
      // Reverse the dominant axis after the initial sample. Only the original owner may commit.
      const last =
        index || dismissals
          ? {
              translationX: (index ? -300 : -450) - dx,
              translationY: (index ? 450 : 300) - dy,
              velocityX: 0,
            }
          : first;
      await act(() => {
        const pans = [horizontalPagingGesture.handlers, dismissGesture.handlers];
        for (const handlers of pans) handlers.onBegin?.(start as never);
        for (const handlers of pans) handlers.onStart?.(first as never);
        for (const handlers of pans) handlers.onUpdate?.(first as never);
        for (const handlers of pans) handlers.onUpdate?.(last as never);
        for (const handlers of pans) handlers.onEnd?.(last as never, true);
        for (const handlers of pans) handlers.onFinalize?.(last as never, true);
      });
      await act(() => jest.advanceTimersByTime(PAGE_TRANSITION_CONFIG.duration + 100));
      expect(result.current.currentIndex).toBe(index);
      expect(onDismiss).toHaveBeenCalledTimes(dismissals);
    },
  );

  it('finishes a web page swipe after resizing without another pointer move', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    const { result, rerender } = await renderHook(
      (width: number) => useGestureViewer({ data: ['a', 'b'], width, height: 800 }),
      { initialProps: 900 },
    );
    const before = result.current.horizontalPagingGesture;
    const first = { absoluteX: 640, absoluteY: 200, translationX: 0, translationY: 0 };
    const last = { translationX: -200, translationY: 0, velocityX: 0 };
    await act(() => {
      before.handlers.onBegin?.({ absoluteX: 700, absoluteY: 200 } as never);
      before.handlers.onStart?.(first as never);
      before.handlers.onUpdate?.(last as never);
    });
    await rerender(901);
    const after = result.current.horizontalPagingGesture;
    expect(after).not.toBe(before);
    await act(() => {
      after.handlers.onEnd?.(last as never, true);
      after.handlers.onFinalize?.(last as never, true);
    });
    await act(() => jest.advanceTimersByTime(PAGE_TRANSITION_CONFIG.duration + 100));
    expect(result.current.currentIndex).toBe(1);
  });

  it.each([false, true])(
    'keeps the web dismiss axis across callback changes (move again: %s)',
    async (moveAgain) => {
      jest.replaceProperty(Platform, 'OS', 'web');
      const original = jest.fn();
      const latest = jest.fn();
      const { result, rerender } = await renderHook(
        ({ onDismiss }: { onDismiss: () => void }) =>
          useGestureViewer({ data: ['a', 'b'], width: 900, height: 800, onDismiss }),
        { initialProps: { onDismiss: original } },
      );
      const before = result.current.dismissGesture;
      const first = { absoluteX: 500, absoluteY: 400, translationX: 0, translationY: 0 };
      const last = moveAgain ? { translationX: 300, translationY: 20 } : first;
      await act(() => {
        before.handlers.onBegin?.({ absoluteX: 500, absoluteY: 200 } as never);
        before.handlers.onStart?.(first as never);
        before.handlers.onUpdate?.(first as never);
      });
      await rerender({ onDismiss: latest });
      const after = result.current.dismissGesture;
      expect(after).not.toBe(before);
      await act(() => {
        if (moveAgain) after.handlers.onUpdate?.(last as never);
        after.handlers.onEnd?.(last as never, true);
        after.handlers.onFinalize?.(last as never, true);
      });
      await act(() => jest.advanceTimersByTime(32));
      expect(original).not.toHaveBeenCalled();
      expect(latest).toHaveBeenCalledTimes(1);
    },
  );

  it('cancels a web drag after a rerender and accepts the next swipe', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    const { result, rerender } = await renderHook(
      (width: number) => useGestureViewer({ data: ['a', 'b'], width, height: 800 }),
      { initialProps: 900 },
    );
    const swipe = async () => {
      const { handlers } = result.current.horizontalPagingGesture;
      const first = {
        absoluteX: 400,
        absoluteY: 100,
        translationX: 0,
        translationY: 0,
        velocityX: 0,
      };
      await act(() => {
        handlers.onBegin?.({ absoluteX: 700, absoluteY: 100 } as never);
        handlers.onStart?.(first as never);
        handlers.onUpdate?.(first as never);
      });
      return first;
    };
    const cancelled = await swipe();
    await rerender(901);
    const { handlers } = result.current.horizontalPagingGesture;
    await act(() => {
      handlers.onEnd?.(cancelled as never, false);
      handlers.onFinalize?.(cancelled as never, false);
    });
    await act(() => jest.advanceTimersByTime(1000));
    expect(result.current.currentIndex).toBe(0);
    expect(result.current.visualPage.get()).toBeCloseTo(0);

    const next = await swipe();
    await act(() => {
      result.current.horizontalPagingGesture.handlers.onEnd?.(next as never, true);
      result.current.horizontalPagingGesture.handlers.onFinalize?.(next as never, true);
    });
    await act(() => jest.advanceTimersByTime(PAGE_TRANSITION_CONFIG.duration + 100));
    expect(result.current.currentIndex).toBe(1);
  });

  it.each(['web', 'ios', 'android'] as const)(
    'rejects only the wrong pan at touch-down on %s',
    async (os) => {
      jest.replaceProperty(Platform, 'OS', os);
      const { result } = await renderHook(() =>
        useGestureViewer({ data: ['a', 'b'], width: 400, height: 800 }),
      );
      const { zoomGesture, horizontalPagingGesture, dismissGesture, zoomPinchGesture } =
        result.current;
      const pan = zoomGesture.toGestureArray().find((g) => g.handlerName === 'PanGestureHandler')!;
      expect(pan.config.enabled).toBe(true);
      if (os !== 'web') {
        expect(horizontalPagingGesture.config.minDist).toBe(10);
        expect(dismissGesture.config.minDist).toBe(10);
        expect(horizontalPagingGesture.config.failOffsetYEnd).toBe(10);
        expect(dismissGesture.config.failOffsetXEnd).toBe(10);
      }

      // RNGH web ignores fail() until the handler has entered BEGAN.
      const rejected = os === 'web' ? ['begin', 'fail'] : ['fail'];
      const touchDown = (gesture: typeof pan) => {
        const calls: string[] = [];
        const manager = { begin: () => calls.push('begin'), fail: () => calls.push('fail') };
        gesture.handlers.onTouchesDown?.({ numberOfTouches: 1 } as never, manager as never);
        return calls;
      };

      expect(touchDown(pan)).toEqual(rejected);
      expect(touchDown(dismissGesture)).toEqual([]);

      const focal = { focalX: 200, focalY: 400 };
      await act(() => {
        zoomPinchGesture.handlers.onStart?.(focal as never);
        zoomPinchGesture.handlers.onUpdate?.({ ...focal, scale: 2 } as never);
      });
      await act(() => jest.advanceTimersByTime(32));

      expect(touchDown(pan)).toEqual([]);
      expect(touchDown(dismissGesture)).toEqual(rejected);
    },
  );
});
