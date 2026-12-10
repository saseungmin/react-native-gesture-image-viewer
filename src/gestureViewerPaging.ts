export type HorizontalSwipeDirection = -1 | 0 | 1;

export type HorizontalPagingTarget =
  | {
      kind: 'move';
      targetVirtualIndex: number;
    }
  | {
      kind: 'settle';
    };

/**
 * Maps the viewer's virtual page to a fractional item index, wrapping across the loop seam.
 * Without a loop the value is not clamped, so it follows the edge resistance past the ends.
 */
export function getLogicalPagePosition(
  virtualPage: number,
  dataLength: number,
  enableLoop: boolean,
): number {
  'worklet';

  if (dataLength <= 0) {
    return 0;
  }

  if (!enableLoop) {
    return virtualPage;
  }

  return ((virtualPage % dataLength) + dataLength) % dataLength;
}

export function normalizeHorizontalSwipeThreshold(
  value: number | undefined,
  fallback: number,
): number {
  if (value === undefined) {
    return fallback;
  }

  if (Number.isFinite(value) && value >= 0) {
    return value;
  }

  return fallback;
}

export function resolveHorizontalSwipeDirection(
  translationX: number,
  velocityX: number,
  width: number,
  thresholdRatio: number,
  velocityThreshold: number,
): HorizontalSwipeDirection {
  'worklet';

  const translationThreshold = width * thresholdRatio;

  if (-translationX > translationThreshold || velocityX < -velocityThreshold) {
    return 1;
  }

  if (translationX > translationThreshold || velocityX > velocityThreshold) {
    return -1;
  }

  return 0;
}

/** Whether a signed page offset points beyond the available pages. */
export function isOutsideHorizontalPageRange(
  pageOffset: number,
  currentIndex: number,
  dataLength: number,
  enableLoop: boolean,
): boolean {
  'worklet';

  return (
    !enableLoop &&
    ((currentIndex <= 0 && pageOffset < 0) || (currentIndex >= dataLength - 1 && pageOffset > 0))
  );
}

export function applyHorizontalEdgeResistance(
  nextPage: number,
  currentIndex: number,
  dataLength: number,
  centerVirtualIndex: number,
  enableLoop: boolean,
  resistance: number,
): number {
  'worklet';

  if (dataLength <= 1) {
    return centerVirtualIndex;
  }

  const pageOffset = nextPage - centerVirtualIndex;
  if (isOutsideHorizontalPageRange(pageOffset, currentIndex, dataLength, enableLoop)) {
    return centerVirtualIndex + pageOffset * resistance;
  }

  return nextPage;
}

export function canMoveHorizontalPage(
  currentIndex: number,
  dataLength: number,
  direction: HorizontalSwipeDirection,
  enableLoop: boolean,
): boolean {
  'worklet';

  if (direction === 0 || dataLength <= 1) {
    return false;
  }

  if (enableLoop) {
    return true;
  }

  const nextIndex = currentIndex + direction;

  return nextIndex >= 0 && nextIndex < dataLength;
}

export function resolveHorizontalPagingTarget(
  centerVirtualIndex: number,
  currentIndex: number,
  dataLength: number,
  direction: HorizontalSwipeDirection,
  enableLoop: boolean,
): HorizontalPagingTarget {
  'worklet';

  if (!canMoveHorizontalPage(currentIndex, dataLength, direction, enableLoop)) {
    return { kind: 'settle' };
  }

  return {
    kind: 'move',
    targetVirtualIndex: centerVirtualIndex + direction,
  };
}
