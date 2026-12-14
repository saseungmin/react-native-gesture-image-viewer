import { act, cleanup, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import type { GestureType } from 'react-native-gesture-handler';

import { GestureViewer } from '../GestureViewer';
import { PAGE_TRANSITION_CONFIG } from '../gestureViewerAnimation';
import { registry } from '../GestureViewerRegistry';
import type { GestureViewerProps } from '../types';

let pinchGesture: GestureType | null = null;
let zoomGesture: { toGestureArray: () => GestureType[] } | null = null;

jest.mock('../gestureViewerGestures', () => {
  const actual = jest.requireActual('../gestureViewerGestures');

  return {
    composeGestureViewerGestures: (gestures: {
      zoomGesture: { toGestureArray: () => GestureType[] };
      zoomPinchGesture: GestureType;
    }) => {
      pinchGesture = gestures.zoomPinchGesture;
      zoomGesture = gestures.zoomGesture;
      return actual.composeGestureViewerGestures(gestures);
    },
  };
});

const VIEWER_ID = 'slot-renders';
const data = ['first', 'second', 'third', 'fourth', 'fifth'];

type RenderItem = GestureViewerProps<string>['renderItem'];

async function nextFrame(ms = 16) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
}

async function renderViewer(renderItem: RenderItem) {
  registry.createManager(VIEWER_ID);

  const tree = (itemRenderer: RenderItem) => (
    <GestureViewer
      data={data}
      height={240}
      id={VIEWER_ID}
      initialIndex={2}
      renderItem={itemRenderer}
      width={320}
      windowSize={5}
    />
  );
  const rendered = await render(tree(renderItem));
  await nextFrame();

  return {
    rerender: async (itemRenderer: RenderItem) => {
      await act(async () => rendered.rerender(tree(itemRenderer)));
      await nextFrame();
    },
  };
}

/** Pinches from fitted to 2x and releases, as the gesture handler calls it. */
async function pinchToZoom() {
  if (!pinchGesture) throw new Error('Pinch gesture was not captured');

  const { handlers } = pinchGesture;

  await act(async () => handlers.onTouchesDown?.({ numberOfTouches: 2 } as never, {} as never));
  await nextFrame();
  await act(async () => {
    handlers.onStart?.({ focalX: 160, focalY: 120 } as never);
    for (let frame = 1; frame <= 10; frame++) {
      handlers.onUpdate?.({ focalX: 160, focalY: 120, scale: 1 + frame / 10 } as never);
    }
  });
  await nextFrame();
  await act(async () => {
    handlers.onEnd?.({} as never, true);
    handlers.onTouchesUp?.({} as never, {} as never);
    handlers.onFinalize?.({} as never, true);
  });
  await nextFrame(400);
}

/** Double-taps the center of the viewer, as the gesture handler calls it. */
async function doubleTapToZoom() {
  const doubleTap = zoomGesture
    ?.toGestureArray()
    .find((gesture) => gesture.config.numberOfTaps === 2);
  if (!doubleTap) throw new Error('Double-tap gesture was not captured');

  await act(async () => doubleTap.handlers.onEnd?.({ x: 160, y: 120 } as never, true));
  await nextFrame(400);
}

describe('render window slots', () => {
  beforeEach(() => {
    // The worklets mock runs scheduleOnRN callbacks in a microtask, so it must stay real for
    // the pinch and zoom state updates to reach React.
    jest.useFakeTimers({ doNotFake: ['queueMicrotask'] });
  });

  afterEach(async () => {
    await cleanup();
    registry.deleteManager(VIEWER_ID);
    pinchGesture = null;
    zoomGesture = null;
    jest.useRealTimers();
  });

  it('does not rerun renderItem for any slot while pinching to zoom', async () => {
    const renderItem = jest.fn<ReturnType<RenderItem>, Parameters<RenderItem>>((item) => (
      <Text>{item}</Text>
    ));
    await renderViewer(renderItem);
    renderItem.mockClear();

    await pinchToZoom();

    expect(renderItem).not.toHaveBeenCalled();
  });

  it('does not rerun renderItem for any slot when a double tap zooms in', async () => {
    const renderItem = jest.fn<ReturnType<RenderItem>, Parameters<RenderItem>>((item) => (
      <Text>{item}</Text>
    ));
    await renderViewer(renderItem);
    const scales: number[] = [];
    registry
      .getManager(VIEWER_ID)
      ?.addEventListener('zoomChange', ({ scale }) => scales.push(scale));
    renderItem.mockClear();

    await doubleTapToZoom();

    expect(scales.at(-1)).toBeGreaterThan(1);
    expect(renderItem).not.toHaveBeenCalled();
  });

  it('reruns only the slots whose isActive changes on a page turn', async () => {
    const renderItem = jest.fn<ReturnType<RenderItem>, Parameters<RenderItem>>(
      (item, index, { isActive }) => (
        <Text testID={`item-${index}`}>{isActive ? `${item} active` : item}</Text>
      ),
    );
    await renderViewer(renderItem);

    expect(screen.getByTestId('item-2')).toHaveTextContent('third active');

    renderItem.mockClear();
    await act(async () => registry.getManager(VIEWER_ID)?.goToNext());
    await nextFrame(PAGE_TRANSITION_CONFIG.duration + 50);

    expect(renderItem.mock.calls.map(([, index]) => index).sort()).toEqual([2, 3]);
    expect(screen.getByTestId('item-2')).toHaveTextContent('third');
    expect(screen.getByTestId('item-3')).toHaveTextContent('fourth active');
  });

  it('reruns every slot when renderItem changes', async () => {
    const viewer = await renderViewer((item) => <Text>{item}</Text>);

    await viewer.rerender((item, index) => <Text testID={`next-${index}`}>{`${item}!`}</Text>);

    expect(screen.getByTestId('next-0')).toHaveTextContent('first!');
    expect(screen.getByTestId('next-4')).toHaveTextContent('fifth!');
  });
});
