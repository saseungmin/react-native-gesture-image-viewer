import { act, cleanup, renderHook } from '@testing-library/react-native';
import * as Reanimated from 'react-native-reanimated';

import { registry } from '../GestureViewerRegistry';
import { useGestureViewer } from '../useGestureViewer';

jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual('react-native-reanimated'),
  withTiming: jest.fn((target) => target),
}));

const data = ['first', 'second'];

async function setup(maxZoomScale = 4) {
  const hook = await renderHook(() =>
    useGestureViewer({
      data,
      id: 'settle',
      width: 393,
      height: 852,
      maxZoomScale,
      getItemDimensions: () => ({ width: 393, height: 852 }),
    }),
  );
  const pinch = () => hook.result.current.zoomPinchGesture;
  const readTransform = () => {
    const { transform } = (
      hook.result.current.animatedStyle as unknown as {
        initial: { updater: () => { transform: Array<Record<string, number>> } };
      }
    ).initial.updater();
    return {
      scale: transform[5]!.scale!,
      x: transform[4]!.translateX!,
      y: transform[3]!.translateY!,
    };
  };
  const pinchTo = async (scale: number, focalX = 100, focalY = 300) => {
    await act(async () => {
      pinch().handlers.onTouchesDown?.({ numberOfTouches: 2 } as never, {} as never);
      pinch().handlers.onStart?.({ focalX, focalY } as never);
      pinch().handlers.onUpdate?.({ scale, focalX, focalY } as never);
    });
  };
  const release = async () => {
    await act(async () => {
      pinch().handlers.onEnd?.({} as never, true);
      pinch().handlers.onFinalize?.({} as never, true);
    });
  };
  const canSwipe = () => hook.result.current.horizontalPagingGesture.config.enabled;
  return { canSwipe, hook, pinchTo, readTransform, release };
}

describe('pinch released just above the fitted scale', () => {
  beforeEach(() => {
    registry.createManager('settle');
    jest
      .mocked(Reanimated.withTiming)
      .mockReset()
      .mockImplementation((target) => target);
  });

  afterEach(async () => {
    await cleanup();
    registry.deleteManager('settle');
  });

  it.each([1.01, 1.03, 1.049])('settles %sx back to fitted and lets the pager swipe', async (s) => {
    const viewer = await setup();
    await viewer.pinchTo(s);
    await viewer.release();

    expect(viewer.readTransform()).toEqual({ scale: 1, x: 0, y: 0 });
    expect(viewer.hook.result.current.isZoomed).toBe(false);
    expect(viewer.canSwipe()).toBe(true);
  });

  it('keeps a deliberate zoom', async () => {
    const viewer = await setup();
    await viewer.pinchTo(1.2);
    await viewer.release();

    expect(viewer.readTransform().scale).toBeCloseTo(1.2);
    expect(viewer.hook.result.current.isZoomed).toBe(true);
    expect(viewer.canSwipe()).toBe(false);
  });

  it('does not settle while the fingers are still down', async () => {
    const viewer = await setup();
    await viewer.pinchTo(1.03);

    expect(viewer.readTransform().scale).toBeCloseTo(1.03);
  });

  it('keeps a near-fitted release when maxZoomScale is inside the snap band', async () => {
    const viewer = await setup(1.03);
    await viewer.pinchTo(1.02);
    await viewer.release();

    expect(viewer.readTransform().scale).toBeCloseTo(1.02);
    expect(viewer.hook.result.current.isZoomed).toBe(true);
  });

  it('settles a near-fitted release while rotated and keeps the rotation', async () => {
    const viewer = await setup();
    await act(async () => {
      registry.getManager('settle')!.rotate(90);
    });
    await viewer.pinchTo(1.03);
    await viewer.release();

    expect(viewer.readTransform()).toEqual({ scale: 1, x: 0, y: 0 });
    expect(viewer.hook.result.current.isZoomed).toBe(false);
    expect(viewer.hook.result.current.isRotated).toBe(true);
    // Paging stays off while rotated, as it already does for a fitted rotated item.
    expect(viewer.canSwipe()).toBe(false);
  });
});
