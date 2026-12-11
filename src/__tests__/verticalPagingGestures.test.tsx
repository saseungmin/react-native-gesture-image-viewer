import { act, cleanup, renderHook } from '@testing-library/react-native';
import * as Worklets from 'react-native-worklets';

import { PAGE_TRANSITION_CONFIG } from '../gestureViewerAnimation';
import { registry } from '../GestureViewerRegistry';
import type { GestureViewerProps } from '../types';
import { useGestureViewer } from '../useGestureViewer';

const VIEWER_ID = 'vertical-gestures';

type RuntimeProps = Omit<GestureViewerProps<string>, 'renderItem'>;

function readAnimatedStyle<Style>(style: unknown): Style {
  return (style as { initial: { updater: () => Style } }).initial.updater();
}

function beginPan(gesture: ReturnType<typeof useGestureViewer>['dismissGesture']) {
  gesture.handlers.onTouchesDown?.({ numberOfTouches: 1 } as never, { fail: jest.fn() } as never);
  gesture.handlers.onStart?.({} as never);
}

describe('vertical paging interactions', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    registry.createManager(VIEWER_ID);
  });

  afterEach(async () => {
    await cleanup();
    registry.deleteManager(VIEWER_ID);
    jest.useRealTimers();
  });

  async function setup(overrides: Partial<RuntimeProps> = {}) {
    return renderHook(
      (props: Partial<RuntimeProps>) =>
        useGestureViewer({
          data: ['first', 'second', 'third'],
          height: 800,
          id: VIEWER_ID,
          initialIndex: 1,
          paging: { direction: 'vertical' },
          width: 400,
          ...props,
        }),
      { initialProps: overrides },
    );
  }

  async function finishAnimations() {
    await act(() => jest.advanceTimersByTime(PAGE_TRANSITION_CONFIG.duration + 1000));
  }

  async function setupZoomedHandoff() {
    const hook = await setup({ edgeHandoffPaging: true });
    await act(() => {
      const pinch = hook.result.current.zoomPinchGesture;
      pinch.handlers.onStart?.({ focalX: 200, focalY: 400 } as never);
      pinch.handlers.onUpdate?.({ scale: 2, focalX: 200, focalY: 400 } as never);
      pinch.handlers.onEnd?.({} as never, true);
      pinch.handlers.onFinalize?.({} as never, true);
    });
    await act(() => jest.advanceTimersByTime(500));
    const pan = () =>
      hook.result.current.zoomGesture
        .toGestureArray()
        .find((gesture) => gesture.handlerName === 'PanGestureHandler')!;
    const position = () =>
      readAnimatedStyle<{ transform: Array<Record<string, number>> }>(
        hook.result.current.animatedStyle,
      ).transform;
    async function move(translationX: number, translationY: number) {
      await act(() => {
        pan().handlers.onUpdate?.({ translationX, translationY } as never);
      });
    }
    async function drag(translationX: number, translationY: number) {
      await act(() => {
        pan().handlers.onTouchesDown?.(
          { numberOfTouches: 1 } as never,
          { fail: jest.fn() } as never,
        );
        pan().handlers.onBegin?.({} as never);
        pan().handlers.onStart?.({} as never);
      });
      await move(translationX, translationY);
    }
    async function release() {
      await act(() => {
        pan().handlers.onEnd?.({ velocityX: 0, velocityY: 0 } as never, true);
        pan().handlers.onFinalize?.({} as never, true);
      });
      await finishAnimations();
    }
    return { ...hook, drag, move, position, release };
  }

  it('preserves the horizontal image position while vertical handoff follows the finger', async () => {
    const { drag, move, position, release, result } = await setupZoomedHandoff();
    await drag(80, -100);
    expect(position()).toContainEqual({ translateX: 80 });
    await release();

    await drag(0, -360);
    expect(result.current.visualPage.get()).toBeCloseTo(1 + 60 / 800);
    expect(position()).toContainEqual({ translateX: 80 });
    await move(180, -380);
    expect(result.current.visualPage.get()).toBeCloseTo(1 + 80 / 800);
    expect(position()).toContainEqual({ translateX: 80 });
  });

  it('resumes horizontal panning without applying movement accumulated during vertical handoff', async () => {
    const { drag, move, position, release, result } = await setupZoomedHandoff();
    await drag(80, -100);
    await release();
    await drag(0, -360);
    await move(180, -380);

    await move(180, -150);
    expect(result.current.visualPage.get()).toBe(1);
    expect(position()).toContainEqual({ translateX: 80 });
    await move(200, -150);
    expect(position()).toContainEqual({ translateX: 100 });
  });

  it('runs the paging and dismiss callbacks on the UI thread', async () => {
    const { result } = await setup();

    for (const gesture of [result.current.pagingGesture, result.current.dismissGesture]) {
      expect(gesture.handlers.isWorklet).toContain(true);
      expect(gesture.handlers.isWorklet).not.toContain(false);
    }
  });

  it('settles interrupted drags even when they crossed the commit thresholds', async () => {
    const onDismiss = jest.fn();
    const { result } = await setup({ onDismiss });
    const { dismissGesture, pagingGesture } = result.current;
    const dismissDrag = { translationX: 160, translationY: 0 } as never;
    const pagingDrag = { translationX: 0, translationY: -360, velocityY: 0 } as never;

    await act(() => {
      beginPan(dismissGesture);
      dismissGesture.handlers.onUpdate?.(dismissDrag);
      dismissGesture.handlers.onEnd?.(dismissDrag, false);
      dismissGesture.handlers.onFinalize?.(dismissDrag, false);

      beginPan(pagingGesture);
      pagingGesture.handlers.onUpdate?.(pagingDrag);
      pagingGesture.handlers.onEnd?.(pagingDrag, false);
      pagingGesture.handlers.onFinalize?.(pagingDrag, false);
    });
    await finishAnimations();

    expect(onDismiss).not.toHaveBeenCalled();
    expect(result.current.currentIndex).toBe(1);
  });

  it.each([-160, 160])('dismisses after a horizontal drag of %ipt', async (translationX) => {
    const onDismiss = jest.fn();
    const onDismissStart = jest.fn();
    const { result } = await setup({ onDismiss, onDismissStart });

    await act(() => {
      beginPan(result.current.dismissGesture);
      result.current.dismissGesture.handlers.onUpdate?.({ translationX, translationY: 0 } as never);
      result.current.dismissGesture.handlers.onEnd?.(
        { translationX, translationY: 0 } as never,
        true,
      );
    });
    await finishAnimations();

    expect(onDismissStart).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(registry.getManager(VIEWER_ID)?.getState().currentIndex).toBe(1);
  });

  it.each(['released', 'cancelled'] as const)(
    'restores the horizontal position and background when a short dismiss is %s',
    async (completion) => {
      const onDismiss = jest.fn();
      const { result } = await setup({ onDismiss });

      await act(() => {
        beginPan(result.current.dismissGesture);
        result.current.dismissGesture.handlers.onUpdate?.({
          translationX: 60,
          translationY: 0,
        } as never);
      });

      const position = () =>
        readAnimatedStyle<{ transform: Array<Record<string, number>> }>(
          result.current.animatedStyle,
        ).transform;
      const opacity = () =>
        readAnimatedStyle<{ opacity: number }>(result.current.backdropStyle).opacity;

      expect(position()).toContainEqual({ translateX: 30 });
      expect(opacity()).toBeLessThan(1);

      await act(() => {
        if (completion === 'released') {
          result.current.dismissGesture.handlers.onEnd?.(
            { translationX: 60, translationY: 0 } as never,
            true,
          );
        }
        result.current.dismissGesture.handlers.onFinalize?.({} as never, completion === 'released');
      });
      await finishAnimations();

      expect(position()).toContainEqual({ translateX: 0 });
      expect(opacity()).toBe(1);
      expect(onDismiss).not.toHaveBeenCalled();
    },
  );

  it('keeps horizontal dismiss disabled when requested', async () => {
    const onDismiss = jest.fn();
    const { result } = await setup({ dismiss: { enabled: false }, onDismiss });

    expect(result.current.dismissGesture.config.enabled).toBe(false);
    await act(() => {
      beginPan(result.current.dismissGesture);
      result.current.dismissGesture.handlers.onEnd?.(
        { translationX: 160, translationY: 0 } as never,
        true,
      );
    });
    await finishAnimations();

    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('uses left and right dismiss when JavaScript supplies a legacy down direction', async () => {
    const onDismiss = jest.fn();
    const { result } = await setup({ dismiss: { direction: 'down' }, onDismiss });

    await act(() => {
      beginPan(result.current.dismissGesture);
      result.current.dismissGesture.handlers.onEnd?.(
        { translationX: -160, translationY: 0 } as never,
        true,
      );
    });
    await finishAnimations();

    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('uses new horizontal distance and legacy velocity settings independently', async () => {
    const { result } = await setup({
      horizontalSwipe: { distanceThresholdRatio: 0.9, velocityThreshold: 100_000 },
      paging: { direction: 'horizontal', swipe: { distanceThresholdRatio: 0.1 } },
    });

    await act(() => {
      beginPan(result.current.pagingGesture);
      result.current.pagingGesture.handlers.onUpdate?.({
        translationX: -41,
        translationY: 0,
      } as never);
      result.current.pagingGesture.handlers.onEnd?.(
        { translationX: -41, velocityX: 0, translationY: 0, velocityY: 0 } as never,
        true,
      );
    });
    await finishAnimations();

    expect(registry.getManager(VIEWER_ID)?.getState().currentIndex).toBe(2);
  });

  it('retains the legacy horizontal velocity when the new settings only change distance', async () => {
    const { result } = await setup({
      horizontalSwipe: { velocityThreshold: 100_000 },
      paging: { direction: 'horizontal', swipe: { distanceThresholdRatio: 0.9 } },
    });

    await act(() => {
      beginPan(result.current.pagingGesture);
      result.current.pagingGesture.handlers.onUpdate?.({
        translationX: -10,
        translationY: 0,
      } as never);
      result.current.pagingGesture.handlers.onEnd?.(
        { translationX: -10, velocityX: -1000, translationY: 0, velocityY: 0 } as never,
        true,
      );
    });
    await finishAnimations();

    expect(registry.getManager(VIEWER_ID)?.getState().currentIndex).toBe(1);
  });

  it('ignores the legacy horizontal swipe disabling option in vertical mode', async () => {
    const { result } = await setup({ horizontalSwipe: { enabled: false } });

    expect(result.current.pagingGesture.config.enabled).toBe(true);
    await act(() => {
      beginPan(result.current.pagingGesture);
      result.current.pagingGesture.handlers.onUpdate?.({
        translationX: 0,
        translationY: -201,
      } as never);
      result.current.pagingGesture.handlers.onEnd?.(
        { translationX: 0, velocityX: 0, translationY: -201, velocityY: 0 } as never,
        true,
      );
    });
    await finishAnimations();

    expect(registry.getManager(VIEWER_ID)?.getState().currentIndex).toBe(2);
  });

  it('restores an interrupted dismiss when the paging direction changes', async () => {
    const onDismiss = jest.fn();
    const { result, rerender } = await setup({ onDismiss });

    await act(() => {
      beginPan(result.current.dismissGesture);
      result.current.dismissGesture.handlers.onUpdate?.({
        translationX: 60,
        translationY: 0,
      } as never);
    });
    await rerender({ onDismiss, paging: { direction: 'horizontal' } });
    await finishAnimations();

    const transform = readAnimatedStyle<{ transform: Array<Record<string, number>> }>(
      result.current.animatedStyle,
    ).transform;
    expect(transform).toContainEqual({ translateX: 0 });
    expect(transform).toContainEqual({ translateY: 0 });
    expect(registry.getManager(VIEWER_ID)?.getState().currentIndex).toBe(1);
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('rejects a continuing dismiss on the new axis until a fresh touch begins', async () => {
    const onDismiss = jest.fn();
    const { result, rerender } = await setup({ onDismiss });
    const staleGesture = result.current.dismissGesture;

    await act(() => {
      beginPan(staleGesture);
      staleGesture.handlers.onUpdate?.({ translationX: 60, translationY: 0 } as never);
    });
    await rerender({ onDismiss, paging: { direction: 'horizontal' } });
    await act(() => {
      const currentGesture = result.current.dismissGesture;
      const continuation = { translationX: 60, translationY: 160 } as never;
      currentGesture.handlers.onUpdate?.(continuation);
      currentGesture.handlers.onEnd?.(continuation, true);
      currentGesture.handlers.onFinalize?.(continuation, true);
    });
    await finishAnimations();
    expect(onDismiss).not.toHaveBeenCalled();

    await act(() => {
      const currentGesture = result.current.dismissGesture;
      beginPan(currentGesture);
      currentGesture.handlers.onUpdate?.({ translationX: 0, translationY: 60 } as never);
      staleGesture.handlers.onFinalize?.({} as never, false);
    });
    const transform = readAnimatedStyle<{ transform: Array<Record<string, number>> }>(
      result.current.animatedStyle,
    ).transform;
    expect(transform).toContainEqual({ translateY: 30 });

    await act(() => {
      result.current.dismissGesture.handlers.onEnd?.(
        { translationX: 0, translationY: 160 } as never,
        true,
      );
    });
    await finishAnimations();
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('drops a queued dismiss after the direction changes away and back', async () => {
    const onDismiss = jest.fn();
    const onDismissStart = jest.fn();
    const scheduler = jest.spyOn(Worklets, 'scheduleOnRN');
    const callbacks: Array<() => void> = [];
    scheduler.mockImplementation((callback, ...args) => {
      callbacks.push(() => (callback as (...values: unknown[]) => void)(...args));
    });

    try {
      const { result, rerender } = await setup({ onDismiss, onDismissStart });
      callbacks.length = 0;
      await act(() => {
        beginPan(result.current.dismissGesture);
        result.current.dismissGesture.handlers.onEnd?.(
          { translationX: 160, translationY: 0 } as never,
          true,
        );
      });
      expect(callbacks.length).toBeGreaterThan(0);
      await rerender({ onDismiss, onDismissStart, paging: { direction: 'horizontal' } });
      await rerender({ onDismiss, onDismissStart, paging: { direction: 'vertical' } });
      await act(() => {
        for (let index = 0; index < callbacks.length; index += 1) {
          callbacks[index]!();
        }
      });
      expect(onDismissStart).not.toHaveBeenCalled();
      expect(onDismiss).not.toHaveBeenCalled();
    } finally {
      scheduler.mockRestore();
    }
  });

  it('cancels a zoomed pan across a direction change and accepts the next touch', async () => {
    const { result, rerender } = await setup({ edgeHandoffPaging: true, panInertia: true });
    await act(() => {
      const pinch = result.current.zoomPinchGesture;
      pinch.handlers.onStart?.({ focalX: 200, focalY: 400 } as never);
      pinch.handlers.onUpdate?.({ scale: 2, focalX: 200, focalY: 400 } as never);
      pinch.handlers.onEnd?.({} as never, true);
      pinch.handlers.onFinalize?.({} as never, true);
    });
    await act(() => jest.advanceTimersByTime(500));

    const currentPan = () =>
      result.current.zoomGesture
        .toGestureArray()
        .find((gesture) => gesture.handlerName === 'PanGestureHandler')!;
    const position = () =>
      readAnimatedStyle<{ transform: Array<Record<string, number>> }>(result.current.animatedStyle)
        .transform;
    await act(() => {
      const pan = currentPan();
      pan.handlers.onTouchesDown?.({ numberOfTouches: 1 } as never, { fail: jest.fn() } as never);
      pan.handlers.onBegin?.({} as never);
      pan.handlers.onStart?.({} as never);
      pan.handlers.onUpdate?.({ translationX: 0, translationY: -500 } as never);
    });
    await rerender({
      edgeHandoffPaging: true,
      panInertia: true,
      paging: { direction: 'horizontal' },
    });
    const afterDirectionChange = position();
    await act(() => {
      currentPan().handlers.onUpdate?.({ translationX: 100, translationY: -300 } as never);
      currentPan().handlers.onEnd?.({ velocityX: 600, velocityY: 600 } as never, true);
      currentPan().handlers.onFinalize?.({} as never, true);
    });
    await finishAnimations();
    expect(position()).toEqual(afterDirectionChange);
    expect(result.current.currentIndex).toBe(1);

    await act(() => {
      const pan = currentPan();
      pan.handlers.onTouchesDown?.({ numberOfTouches: 1 } as never, { fail: jest.fn() } as never);
      pan.handlers.onBegin?.({} as never);
      pan.handlers.onStart?.({} as never);
      pan.handlers.onUpdate?.({ translationX: 60, translationY: 0 } as never);
    });
    expect(position()).toContainEqual({ translateX: 60 });
  });

  it('hands off a zoomed upward pan only after reaching the bottom image boundary', async () => {
    const { result } = await setup({ edgeHandoffPaging: true });

    await act(() => {
      result.current.zoomPinchGesture.handlers.onStart?.({ focalX: 200, focalY: 400 } as never);
      result.current.zoomPinchGesture.handlers.onUpdate?.({
        scale: 2,
        focalX: 200,
        focalY: 400,
      } as never);
      result.current.zoomPinchGesture.handlers.onEnd?.({} as never, true);
      result.current.zoomPinchGesture.handlers.onFinalize?.({} as never, true);
    });
    await act(() => jest.advanceTimersByTime(500));

    const pan = result.current.zoomGesture
      .toGestureArray()
      .find((gesture) => gesture.handlerName === 'PanGestureHandler')!;
    await act(() => {
      pan.handlers.onTouchesDown?.({ numberOfTouches: 1 } as never, {} as never);
      pan.handlers.onBegin?.({} as never);
      pan.handlers.onStart?.({} as never);
      pan.handlers.onUpdate?.({ translationX: 0, translationY: -400 } as never);
    });
    expect(result.current.visualPage.get()).toBe(1);

    await act(() => {
      pan.handlers.onUpdate?.({ translationX: 0, translationY: -601 } as never);
    });
    expect(result.current.visualPage.get()).toBeGreaterThan(1);

    await act(() => {
      pan.handlers.onEnd?.({ velocityX: 0, velocityY: 0 } as never, true);
      pan.handlers.onFinalize?.({} as never, true);
    });
    await finishAnimations();

    expect(registry.getManager(VIEWER_ID)?.getState().currentIndex).toBe(2);
    const transform = readAnimatedStyle<{ transform: Array<Record<string, number>> }>(
      result.current.animatedStyle,
    ).transform;
    expect(transform).toContainEqual({ scale: 1 });
  });
});
