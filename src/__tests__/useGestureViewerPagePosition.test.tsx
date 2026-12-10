import { act, cleanup, render } from '@testing-library/react-native';
import { View } from 'react-native';
import {
  GestureDetector,
  GestureHandlerRootView,
  type GestureType,
  State,
} from 'react-native-gesture-handler';
import { fireGestureHandler } from 'react-native-gesture-handler/jest-utils';
import type { DerivedValue } from 'react-native-reanimated';

import { PAGE_TRANSITION_CONFIG } from '../gestureViewerAnimation';
import { registry } from '../GestureViewerRegistry';
import { useGestureViewer } from '../useGestureViewer';
import { useGestureViewerPagePosition } from '../useGestureViewerPagePosition';

const WIDTH = 320;
const DATA = ['first', 'second', 'third', 'fourth'];

type ViewerProps = {
  enableLoop?: boolean;
  initialIndex?: number;
  onGesture: (gesture: GestureType) => void;
  viewerId: string;
};

function Viewer({ enableLoop, initialIndex = 0, onGesture, viewerId }: ViewerProps) {
  const { horizontalPagingGesture } = useGestureViewer({
    data: DATA,
    enableLoop,
    height: 240,
    id: viewerId,
    initialIndex,
    width: WIDTH,
  });

  onGesture(horizontalPagingGesture);

  return (
    <GestureDetector gesture={horizontalPagingGesture}>
      <View />
    </GestureDetector>
  );
}

function Reader({
  onPosition,
  viewerId,
}: {
  onPosition: (position: DerivedValue<number>) => void;
  viewerId: string;
}) {
  onPosition(useGestureViewerPagePosition(viewerId));

  return null;
}

const viewerIds = new Set<string>();

async function renderViewer(
  viewerId: string,
  options: { enableLoop?: boolean; initialIndex?: number; mountViewer?: boolean } = {},
) {
  registry.createManager(viewerId);
  viewerIds.add(viewerId);

  let gesture: GestureType | null = null;
  let position: DerivedValue<number> | null = null;
  const tree = (mountViewer: boolean) => (
    <GestureHandlerRootView>
      <Reader viewerId={viewerId} onPosition={(value) => (position = value)} />
      {mountViewer ? (
        <Viewer
          enableLoop={options.enableLoop}
          initialIndex={options.initialIndex}
          onGesture={(value) => (gesture = value)}
          viewerId={viewerId}
        />
      ) : null}
    </GestureHandlerRootView>
  );

  const rendered = await render(tree(options.mountViewer ?? true));
  await nextFrame();

  return {
    mountViewer: async () => {
      await act(async () => rendered.rerender(tree(true)));
      await nextFrame();
    },
    get gesture() {
      if (!gesture) throw new Error('Paging gesture was not captured');
      return gesture;
    },
    get position() {
      if (!position) throw new Error('Page position was not captured');
      return position.value;
    },
  };
}

/** Drags without releasing, so the page stays where the finger left it. */
async function dragTo(gesture: GestureType, translationX: number) {
  await act(async () => {
    fireGestureHandler(gesture, [
      { state: State.BEGAN, translationX: 0, velocityX: 0 },
      { state: State.ACTIVE, translationX: 0, velocityX: 0 },
      { state: State.ACTIVE, translationX, velocityX: 0 },
    ]);
  });
  await nextFrame();
}

/** Derived values update on the next animation frame. */
async function nextFrame() {
  await act(async () => {
    jest.advanceTimersByTime(16);
  });
}

async function swipe(gesture: GestureType, translationX: number) {
  await act(async () => {
    fireGestureHandler(gesture, [{ translationX, velocityX: 0 }]);
  });
  await act(async () => {
    jest.advanceTimersByTime(PAGE_TRANSITION_CONFIG.duration);
  });
}

describe('useGestureViewerPagePosition', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    viewerIds.forEach((viewerId) => registry.deleteManager(viewerId));
    viewerIds.clear();
    jest.useRealTimers();
  });

  it('follows the finger between items before the page commits', async () => {
    const viewer = await renderViewer('position-drag');

    expect(viewer.position).toBe(0);

    await dragTo(viewer.gesture, -WIDTH / 2);

    expect(viewer.position).toBeCloseTo(0.5, 1);
  });

  it('settles on the committed item after a swipe', async () => {
    const viewer = await renderViewer('position-commit');

    await swipe(viewer.gesture, -WIDTH);

    expect(viewer.position).toBe(1);
  });

  it('wraps across the loop seam instead of counting past the last item', async () => {
    const forward = await renderViewer('position-loop-forward', {
      enableLoop: true,
      initialIndex: 3,
    });

    await dragTo(forward.gesture, -WIDTH / 2);
    expect(forward.position).toBeCloseTo(3.5, 1);

    await swipe(forward.gesture, -WIDTH);
    expect(forward.position).toBe(0);

    const backward = await renderViewer('position-loop-backward', { enableLoop: true });

    await dragTo(backward.gesture, WIDTH / 4);
    expect(backward.position).toBeCloseTo(3.75, 1);
  });

  it('is 0 until the viewer mounts, then starts on the initial item', async () => {
    const viewer = await renderViewer('position-late-mount', {
      initialIndex: 2,
      mountViewer: false,
    });

    expect(viewer.position).toBe(0);

    await viewer.mountViewer();

    expect(viewer.position).toBe(2);
  });
});
