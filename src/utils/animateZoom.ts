import { type SharedValue, type WithTimingConfig, withTiming } from 'react-native-reanimated';

import { clampTranslationToBounds } from '.';

// Keep translation and scale timing together, then reconcile against geometry that
// may have changed during the animation (for example, a concurrent rotation).
export const animateZoom = ({
  width,
  height,
  viewportSize,
  contentWidth,
  contentHeight,
  rotation,
  scale,
  translateX,
  translateY,
  target,
  config,
  onComplete,
}: {
  width: number;
  height: number;
  viewportSize?: SharedValue<{ width: number; height: number }> | null;
  contentWidth?: SharedValue<number> | null;
  contentHeight?: SharedValue<number> | null;
  rotation?: SharedValue<number> | null;
  scale: SharedValue<number>;
  translateX: SharedValue<number>;
  translateY: SharedValue<number>;
  target: { scale: number; translateX: number; translateY: number };
  config?: WithTimingConfig;
  onComplete?: () => void;
}) => {
  'worklet';

  const constrained = clampTranslationToBounds({
    width,
    height,
    contentWidth: contentWidth?.get(),
    contentHeight: contentHeight?.get(),
    rotation: rotation?.get(),
    ...target,
  });
  const sameScale = target.scale === scale.get();
  const reconcile = () => {
    'worklet';
    return clampTranslationToBounds({
      ...(viewportSize?.get() ?? { width, height }),
      contentWidth: contentWidth?.get(),
      contentHeight: contentHeight?.get(),
      rotation: rotation?.get(),
      scale: scale.get(),
      translateX: translateX.get(),
      translateY: translateY.get(),
    });
  };
  translateX.set(
    withTiming(target.scale <= 1 ? 0 : constrained.translateX, config, (finished) => {
      if (sameScale && finished && scale.get() === target.scale && target.scale > 1) {
        const final = reconcile();
        if (final.translateX !== translateX.get()) translateX.set(final.translateX);
      }
    }),
  );
  translateY.set(
    withTiming(target.scale <= 1 ? 0 : constrained.translateY, config, (finished) => {
      if (sameScale && finished && scale.get() === target.scale && target.scale > 1) {
        const final = reconcile();
        if (final.translateY !== translateY.get()) translateY.set(final.translateY);
      }
    }),
  );
  scale.set(
    withTiming(target.scale, config, (finished) => {
      onComplete?.();
      if (!finished || sameScale || scale.get() <= 1) return;
      const final = reconcile();
      if (final.translateX !== translateX.get()) translateX.set(final.translateX);
      if (final.translateY !== translateY.get()) translateY.set(final.translateY);
    }),
  );
};
