import { act, cleanup, renderHook } from '@testing-library/react-native';

import { PAGE_TRANSITION_CONFIG } from '../gestureViewerAnimation';
import { useGestureViewer } from '../useGestureViewer';

jest.mock('../useGestureViewerGestures', () =>
  jest.requireActual('../useGestureViewerGestures.web'),
);

jest.mock('../useWebClickHandler', () => jest.requireActual('../useWebClickHandler.web'));

const data = ['a', 'b', 'c'];

type Options = Partial<Parameters<typeof useGestureViewer<string>>[0]>;

async function viewer(options: Options = {}) {
  const onDismiss = jest.fn();
  const { result, rerender } = await renderHook(
    (props: Options) =>
      useGestureViewer({ data, width: 900, height: 800, onDismiss: () => onDismiss(), ...props }),
    { initialProps: options },
  );
  const handlers = () => {
    const pans = result.current.gesture
      .toGestureArray()
      .filter((g) => g.handlerName === 'PanGestureHandler');
    expect(pans).toHaveLength(1);
    return pans[0]!.handlers;
  };
  const point = (x: number, y: number) => ({
    absoluteX: x,
    absoluteY: y,
    velocityX: 0,
    velocityY: 0,
  });
  const start = async (x: number, y: number) =>
    act(() => {
      const begin = point(700, 200);
      handlers().onTouchesDown?.({ numberOfTouches: 1, allTouches: [begin] } as never, {} as never);
      handlers().onBegin?.(begin as never);
      handlers().onStart?.(point(x, y) as never);
      handlers().onUpdate?.(point(x, y) as never);
    });
  const finish = async (x: number, y: number, success = true) => {
    await act(() => {
      handlers().onEnd?.(point(x, y) as never, success);
      handlers().onFinalize?.(point(x, y) as never, success);
    });
    await act(() => jest.advanceTimersByTime(1000 + PAGE_TRANSITION_CONFIG.duration));
  };
  return {
    start,
    finish,
    onDismiss,
    result,
    rerender,
    move: (x: number, y: number) => act(() => handlers().onUpdate?.(point(x, y) as never)),
  };
}

describe('web single-pointer pan', () => {
  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['queueMicrotask'] });
  });
  afterEach(async () => {
    await cleanup();
    jest.useRealTimers();
  });

  it.each([11, 60, 260])(
    'includes the first %ipx even after resizing before release',
    async (first) => {
      const v = await viewer();
      await v.start(700 - first, 200);
      if (first !== 260) {
        await v.move(440, 200);
      }
      expect(v.result.current.visualPage.get()).toBeCloseTo(260 / 900);
      await v.rerender({ width: 901 });
      await v.finish(440, 200);
      expect(v.result.current.currentIndex).toBe(1);
    },
  );

  it('keeps a diagonal swipe horizontal even when it later moves further down', async () => {
    const v = await viewer();
    await v.start(640, 215);
    await v.move(400, 650);
    await v.finish(400, 650);
    expect(v.result.current.currentIndex).toBe(1);
    expect(v.onDismiss).not.toHaveBeenCalled();
  });

  it('waits for a clear axis, then keeps dismiss ownership across a rerender', async () => {
    const v = await viewer();
    await v.start(690, 200);
    await v.move(670, 230);
    await v.move(650, 420);
    await v.rerender({});
    await v.move(200, 420);
    await v.finish(200, 420);
    expect(v.onDismiss).toHaveBeenCalledTimes(1);
    expect(v.result.current.currentIndex).toBe(0);
  });

  it('does not redirect a disabled swipe to dismiss', async () => {
    const v = await viewer({ horizontalSwipe: { enabled: false } });
    await v.start(640, 215);
    await v.move(400, 650);
    await v.finish(400, 650);
    expect(v.onDismiss).not.toHaveBeenCalled();
    expect(v.result.current.currentIndex).toBe(0);
  });

  it('cancels an active swipe if paging is disabled before release', async () => {
    const v = await viewer();
    await v.start(300, 200);
    await v.rerender({ horizontalSwipe: { enabled: false } });
    await v.finish(300, 200);
    expect(v.result.current.currentIndex).toBe(0);
    expect(v.result.current.visualPage.get()).toBeCloseTo(0);
  });

  it('takes over a pending double-click zoom-out without waiting for React zoom state', async () => {
    const v = await viewer();
    const doubleClick = () =>
      v.result.current.onWebClick({
        detail: 2,
        clientX: 450,
        clientY: 400,
        currentTarget: { getBoundingClientRect: () => ({ left: 0, top: 0 }) },
      });
    await act(doubleClick);
    await act(() => jest.advanceTimersByTime(400));
    expect(v.result.current.isZoomed).toBe(true);
    await act(doubleClick);
    await act(() => jest.advanceTimersByTime(70));
    await v.start(400, 200);
    await v.finish(400, 200);
    expect(v.result.current.currentIndex).toBe(1);
    expect(v.result.current.isZoomed).toBe(false);
  });

  it('leaves zoomed drags with the image, including vertical drags', async () => {
    const v = await viewer();
    const pinch = v.result.current.zoomPinchGesture.handlers;
    const focal = { focalX: 450, focalY: 400 };
    await act(() => {
      pinch.onStart?.(focal as never);
      pinch.onUpdate?.({ ...focal, scale: 2 } as never);
      pinch.onFinalize?.({} as never, true);
    });
    await act(() => jest.advanceTimersByTime(32));
    expect(v.result.current.isZoomed).toBe(true);
    await v.start(680, 600);
    await v.finish(680, 600);
    expect(v.onDismiss).not.toHaveBeenCalled();
    expect(v.result.current.currentIndex).toBe(0);
  });

  it('cancels without committing and allows a new gesture', async () => {
    const v = await viewer();
    await v.start(300, 200);
    await v.rerender({ width: 901 });
    await v.finish(300, 200, false);
    expect(v.result.current.visualPage.get()).toBeCloseTo(0);
    await v.start(300, 200);
    await v.finish(300, 200);
    expect(v.result.current.currentIndex).toBe(1);
  });
});
