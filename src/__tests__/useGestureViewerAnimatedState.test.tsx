import { act, cleanup, render } from '@testing-library/react-native';
import { View } from 'react-native';
import {
  GestureDetector,
  GestureHandlerRootView,
  type GestureType,
} from 'react-native-gesture-handler';
import {
  createGestureController,
  fireGestureHandler,
} from 'react-native-gesture-handler/jest-utils';
import type { DerivedValue } from 'react-native-reanimated';

import { PAGE_TRANSITION_CONFIG } from '../gestureViewerAnimation';
import { registry } from '../GestureViewerRegistry';
import { useGestureViewer } from '../useGestureViewer';
import { useGestureViewerAnimatedState } from '../useGestureViewerAnimatedState';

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
  onPosition(useGestureViewerAnimatedState(viewerId).pagePosition);

  return null;
}

const viewerIds = new Set<string>();

async function renderViewer(
  viewerId: string,
  options: {
    enableLoop?: boolean;
    initialIndex?: number;
    mountReader?: boolean;
    mountViewer?: boolean;
    skipFirstFrame?: boolean;
  } = {},
) {
  registry.createManager(viewerId);
  viewerIds.add(viewerId);

  let gesture: GestureType | null = null;
  let position: DerivedValue<number> | null = null;
  const tree = (mountViewer: boolean, mountReader: boolean) => (
    <GestureHandlerRootView>
      {mountReader ? (
        <Reader viewerId={viewerId} onPosition={(value) => (position = value)} />
      ) : null}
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

  const readerMountedFirst = options.mountReader ?? true;
  const rendered = await render(tree(options.mountViewer ?? true, readerMountedFirst));

  if (!options.skipFirstFrame) {
    await nextFrame();
  }

  return {
    /** Mounts the reader after the viewer, without advancing a frame. */
    mountReader: async () => {
      await act(async () => rendered.rerender(tree(true, true)));
    },
    mountViewer: async () => {
      await act(async () => rendered.rerender(tree(true, readerMountedFirst)));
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

/**
 * Drags and keeps the finger down. `fireGestureHandler` would append the missing END, which
 * starts the commit transition, so the next frame would already have moved the page past the
 * finger. A controller leaves the gesture active, so the position is exactly the drag.
 */
async function dragTo(gesture: GestureType, translationX: number) {
  const controller = createGestureController(gesture);

  await act(async () => {
    controller.begin({ translationX: 0, velocityX: 0 });
    controller.activate({ translationX: 0, velocityX: 0 });
    controller.update({ translationX, velocityX: 0 });
  });
  await nextFrame();

  return {
    release: async () => {
      await act(async () => {
        controller.end({ translationX, velocityX: 0 });
      });
      await act(async () => {
        jest.advanceTimersByTime(PAGE_TRANSITION_CONFIG.duration);
      });
    },
  };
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

describe('useGestureViewerAnimatedState pagePosition', () => {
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

    expect(viewer.position).toBeCloseTo(0.5, 5);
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

    const drag = await dragTo(forward.gesture, -WIDTH / 2);
    expect(forward.position).toBeCloseTo(3.5, 5);

    await drag.release();
    expect(forward.position).toBe(0);

    const backward = await renderViewer('position-loop-backward', { enableLoop: true });

    await dragTo(backward.gesture, WIDTH / 4);
    expect(backward.position).toBeCloseTo(3.75, 5);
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

  it('reads the current item on its first frame when it mounts after the viewer', async () => {
    const viewer = await renderViewer('position-late-reader', {
      initialIndex: 2,
      mountReader: false,
    });

    await viewer.mountReader();

    expect(viewer.position).toBe(2);
  });

  it('reads 0 for the first frame when it mounts in the same render as the viewer', async () => {
    const viewer = await renderViewer('position-same-render', {
      initialIndex: 2,
      skipFirstFrame: true,
    });

    expect(viewer.position).toBe(0);

    await nextFrame();

    expect(viewer.position).toBe(2);
  });
});
