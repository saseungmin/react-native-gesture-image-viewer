import { getTranslationBounds } from './translationBounds';

export const resolveGeometrySyncTranslationMode = (
  previousIndex: number | null,
  nextIndex: number,
  scale: number,
): 'constrain' | 'none' | 'reset' => {
  if (previousIndex !== null && previousIndex !== nextIndex) {
    return 'reset';
  }

  return scale > 1 ? 'constrain' : 'none';
};

const clampTranslation = (value: number, max: number, overflow = 0, start = 0): number => {
  'worklet';
  if (max <= 0 && start === 0) {
    return 0;
  }
  // Keep the pan allowance and, on an interrupted return, include the captured position.
  const min = Math.min(max > 0 ? -max + Math.min(0, overflow) : 0, start);
  const upper = Math.max(max > 0 ? max + Math.max(0, overflow) : 0, start);
  const result = Math.max(min, Math.min(upper, value));
  return result === 0 ? 0 : result;
};

export const clampTranslationToBounds = ({
  width,
  height,
  contentWidth,
  contentHeight,
  scale,
  translateX,
  translateY,
  overflowX = 0,
  overflowY = 0,
  startingOffset,
}: {
  width: number;
  height: number;
  contentWidth?: number;
  contentHeight?: number;
  translateX: number;
  translateY: number;
  scale: number;
  overflowX?: number;
  overflowY?: number;
  startingOffset?: { translateX: number; translateY: number };
}) => {
  'worklet';

  if (scale <= 1 && !startingOffset) {
    return {
      translateX,
      translateY,
    };
  }

  const { maxTranslateX, maxTranslateY } = getTranslationBounds({
    width,
    height,
    contentWidth,
    contentHeight,
    scale,
  });

  return {
    translateX: clampTranslation(translateX, maxTranslateX, overflowX, startingOffset?.translateX),
    translateY: clampTranslation(translateY, maxTranslateY, overflowY, startingOffset?.translateY),
  };
};
