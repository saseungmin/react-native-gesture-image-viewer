import { act, cleanup, renderHook } from '@testing-library/react-native';

import { registry } from '../GestureViewerRegistry';
import type { GestureViewerProps } from '../types';
import { useGestureViewer } from '../useGestureViewer';

async function setup(props: Partial<GestureViewerProps<string>> = {}) {
  const hook = await renderHook(() =>
    useGestureViewer({
      data: ['one', 'two'],
      width: 400,
      height: 800,
      maxZoomScale: 4,
      resetOnPinchEnd: true,
      ...props,
    }),
  );
  const pinch = () => hook.result.current.zoomPinchGesture;
  const read = () => {
    const transform = (
      hook.result.current.animatedStyle as unknown as {
        initial: { updater: () => { transform: Record<string, number>[] } };
      }
    ).initial.updater().transform;
    return {
      scale: transform[5]!.scale!,
      x: transform[4]!.translateX!,
      y: transform[3]!.translateY!,
      rotation: transform[6]!.rotate,
    };
  };
  const start = () => {
    pinch().handlers.onTouchesDown?.({ numberOfTouches: 2 } as never, {} as never);
    pinch().handlers.onStart?.({ focalX: 100, focalY: 300 } as never);
  };
  const update = (scale: number, focalX = 100, focalY = 300) =>
    pinch().handlers.onUpdate?.({ scale, focalX, focalY } as never);
  const release = () => {
    pinch().handlers.onEnd?.({} as never, true);
    pinch().handlers.onTouchesUp?.({ numberOfTouches: 0 } as never, {} as never);
    pinch().handlers.onFinalize?.({} as never, true);
  };
  const doubleTap = () => {
    const taps = hook.result.current.zoomGesture.toGestureArray();
    taps
      .find((gesture) => gesture.config.numberOfTaps === 1)!
      .handlers.onTouchesDown?.({ numberOfTouches: 1 } as never, {} as never);
    taps
      .find((gesture) => gesture.config.numberOfTaps === 2)!
      .handlers.onEnd?.({ x: 200, y: 400 } as never, true);
  };
  const advance = async (duration = 500) => act(() => jest.advanceTimersByTime(duration));
  return { ...hook, pinch, read, start, update, release, doubleTap, advance };
}

describe('resetOnPinchEnd', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(async () => {
    await cleanup();
    registry.deleteManager('reset-pinch-test');
    jest.useRealTimers();
  });

  it.each([2, 6])('returns a %sx pinch to fitted scale and center', async (scale) => {
    const viewer = await setup();
    await act(() => {
      viewer.start();
      viewer.update(scale);
    });
    expect(viewer.read().scale).toBe(scale);
    expect(viewer.read().x).not.toBe(0);
    await act(viewer.release);
    await viewer.advance();
    expect(viewer.read()).toEqual({ scale: 1, x: 0, y: 0, rotation: '0deg' });
    expect(viewer.result.current.isZoomed).toBe(false);
  });

  it.each([undefined, false])('retains the zoom when the prop is %p', async (option) => {
    const viewer = await setup({ resetOnPinchEnd: option });
    await act(() => {
      viewer.start();
      viewer.update(2);
      viewer.release();
    });
    await viewer.advance();
    expect(viewer.read().scale).toBe(2);
    expect(viewer.result.current.isZoomed).toBe(true);
  });

  it('keeps the pinch recognizer disabled when enablePinchZoom is false', async () => {
    const viewer = await setup({ enablePinchZoom: false });
    expect(viewer.pinch().config.enabled).toBe(false);
  });

  it('returns to fitted scale when an active pinch is cancelled', async () => {
    const viewer = await setup();
    await act(() => {
      viewer.start();
      viewer.update(2);
      viewer.pinch().handlers.onEnd?.({} as never, false);
      viewer.pinch().handlers.onFinalize?.({} as never, false);
    });
    await viewer.advance();
    expect(viewer.read()).toEqual({ scale: 1, x: 0, y: 0, rotation: '0deg' });
  });

  it('preserves an existing zoom when pinch recognition fails before activation', async () => {
    const viewer = await setup();
    await act(viewer.doubleTap);
    await viewer.advance();
    const before = viewer.read();
    expect(before.scale).toBe(4);
    await act(() => {
      viewer.pinch().handlers.onTouchesDown?.({ numberOfTouches: 2 } as never, {} as never);
      viewer.pinch().handlers.onFinalize?.({} as never, false);
    });
    await viewer.advance();
    expect(viewer.read()).toEqual(before);
  });

  it('holds the visible transform when a new pinch starts before its first update', async () => {
    const viewer = await setup();
    await act(() => {
      viewer.start();
      viewer.update(3);
      viewer.release();
    });
    await viewer.advance(100);
    const during = viewer.read();
    expect(during.scale).toBeGreaterThan(1);
    expect(during.scale).toBeLessThan(3);
    await act(viewer.start);
    await viewer.advance(400);
    expect(viewer.read()).toEqual(during);
    await act(() => viewer.update(1));
    expect(viewer.read()).toEqual(during);
    await act(viewer.release);
    await viewer.advance();
    expect(viewer.read().scale).toBe(1);
  });

  it('zooms in on double tap while a pinch return is still running', async () => {
    const viewer = await setup();
    await act(() => {
      viewer.start();
      viewer.update(3);
      viewer.release();
    });
    await viewer.advance(100);
    expect(viewer.read().scale).toBeGreaterThan(1);
    await act(viewer.doubleTap);
    await viewer.advance();
    expect(viewer.read().scale).toBe(4);
    await viewer.advance();
    expect(viewer.read().scale).toBe(4);
  });

  it('allows a fresh swipe to take over a return, but not a pinch contact', async () => {
    const viewer = await setup();
    const page = () => viewer.result.current.horizontalPagingGesture.handlers;
    const stateManager = { fail: jest.fn() };
    await act(() => {
      viewer.start();
      viewer.update(3);
      page().onTouchesDown?.({ numberOfTouches: 2 } as never, stateManager as never);
      viewer.release();
    });
    expect(stateManager.fail).toHaveBeenCalledTimes(1);

    await act(() => page().onStart?.({} as never));
    expect(viewer.read().scale).toBeGreaterThan(1);

    stateManager.fail.mockClear();
    await act(() => {
      page().onTouchesDown?.({ numberOfTouches: 1 } as never, stateManager as never);
      page().onStart?.({} as never);
      page().onUpdate?.({ translationX: -160 } as never);
      page().onEnd?.({ translationX: -160, velocityX: 0 } as never, true);
    });
    expect(stateManager.fail).not.toHaveBeenCalled();
    await viewer.advance();
    expect(viewer.result.current.currentIndex).toBe(1);
    expect(viewer.read()).toEqual({ scale: 1, x: 0, y: 0, rotation: '0deg' });
  });

  it('preserves rotation and ignores a stale pinch after controller navigation', async () => {
    const manager = registry.createManager('reset-pinch-test')!;
    const viewer = await setup({ id: 'reset-pinch-test' });
    await act(() => manager.rotate(90));
    await viewer.advance();
    await act(() => {
      viewer.start();
      viewer.update(3);
      viewer.release();
    });
    await viewer.advance();
    expect(viewer.read()).toEqual({ scale: 1, x: 0, y: 0, rotation: '90deg' });

    await act(() => {
      viewer.start();
      viewer.update(3);
      manager.goToNext();
    });
    await viewer.advance();
    expect(viewer.result.current.currentIndex).toBe(1);
    await act(() => manager.zoomIn(1));
    await viewer.advance();
    const before = viewer.read();
    expect(before.scale).toBe(2);
    await act(viewer.release);
    await viewer.advance();
    expect(viewer.read()).toEqual(before);
  });

  it('centers the image when a late size update arrives during return', async () => {
    const viewer = await setup();
    await act(() => {
      viewer.start();
      viewer.update(3);
      viewer.release();
    });
    await viewer.advance(80);
    expect(viewer.read().scale).toBeGreaterThan(1);
    expect(viewer.read().x).toBeGreaterThan(0);

    await act(() =>
      viewer.result.current.setItemDimensions(0, 'one', { width: 1200, height: 600 }),
    );
    await viewer.advance();
    expect(viewer.read()).toEqual({ scale: 1, x: 0, y: 0, rotation: '0deg' });
  });

  it.each([0.8, 1])(
    'retains the current position when re-pinching during a %sx return',
    async (scale) => {
      const viewer = await setup();
      await act(() => {
        viewer.start();
        viewer.update(3);
        viewer.update(scale);
        viewer.release();
      });
      await viewer.advance(48);
      const before = viewer.read();
      expect(before.scale).toBeLessThanOrEqual(1);
      expect(before.x).toBeGreaterThan(0);

      await act(viewer.start);
      expect(viewer.read()).toEqual(before);

      await act(() => viewer.update(1));
      await viewer.advance(350);
      expect(viewer.read()).toEqual(before);

      await act(() => viewer.update(1, 112, 306));
      expect(viewer.read()).toEqual(before);

      await act(() => viewer.update(1, 88, 294));
      expect(viewer.read()).toEqual({ ...before, x: before.x - 12, y: before.y - 6 });

      await act(viewer.release);
      await viewer.advance();
      expect(viewer.read()).toEqual({ scale: 1, x: 0, y: 0, rotation: '0deg' });
    },
  );

  it('keeps the captured offset on a small expansion through fitted scale', async () => {
    const viewer = await setup();
    await act(() => {
      viewer.start();
      viewer.update(3);
      viewer.update(1);
      viewer.release();
    });
    await viewer.advance(48);
    const before = viewer.read();
    expect(before.scale).toBe(1);
    expect(before.x).toBeGreaterThan(10);

    await act(() => {
      viewer.start();
      viewer.update(1.01);
    });
    expect(viewer.read()).toEqual({ ...before, scale: 1.01 });

    await act(viewer.release);
    await viewer.advance();
    expect(viewer.read()).toEqual({ scale: 1, x: 0, y: 0, rotation: '0deg' });
  });

  it('keeps the captured offset on an axis that fits while already zoomed', async () => {
    const viewer = await setup();
    await act(() => viewer.result.current.setItemDimensions(0, 'one', { width: 400, height: 400 }));
    await act(() => {
      viewer.start();
      viewer.update(3);
      viewer.release();
    });
    await viewer.advance(120);
    const before = viewer.read();
    expect(before.scale).toBeGreaterThan(1);
    expect(before.scale).toBeLessThan(2);
    expect(before.y).toBeGreaterThan(0);

    await act(() => {
      viewer.start();
      viewer.update(1);
    });
    expect(viewer.read()).toEqual(before);

    await act(() => viewer.result.current.setItemDimensions(0, 'one', { width: 400, height: 300 }));
    await viewer.advance();
    expect(viewer.read()).toEqual(before);

    await act(() => viewer.update(1, 100, 306));
    expect(viewer.read()).toEqual(before);
    await act(() => viewer.update(1, 100, 294));
    expect(viewer.read()).toEqual({ ...before, y: before.y - 6 });

    await act(viewer.release);
    await viewer.advance();
    expect(viewer.read()).toEqual({ scale: 1, x: 0, y: 0, rotation: '0deg' });
  });

  it('still centers an ordinary below-fit pinch before release', async () => {
    const viewer = await setup();
    await act(() => {
      viewer.start();
      viewer.update(3);
      viewer.update(0.8);
    });
    await viewer.advance();
    expect(viewer.read()).toEqual({ scale: 0.8, x: 0, y: 0, rotation: '0deg' });
  });
});
