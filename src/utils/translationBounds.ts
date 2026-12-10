export function getTranslationBounds({
  width,
  height,
  contentWidth,
  contentHeight,
  rotation = 0,
  scale,
}: {
  width: number;
  height: number;
  contentWidth?: number;
  contentHeight?: number;
  rotation?: number;
  scale: number;
}) {
  'worklet';
  const baseWidth =
    contentWidth !== undefined && Number.isFinite(contentWidth) && contentWidth > 0
      ? contentWidth
      : width;
  const baseHeight =
    contentHeight !== undefined && Number.isFinite(contentHeight) && contentHeight > 0
      ? contentHeight
      : height;
  const angle = ((rotation % 180) + 180) % 180;
  const radians = (angle * Math.PI) / 180;
  const cosine = angle === 90 ? 0 : Math.abs(Math.cos(radians));
  const sine = angle === 90 ? 1 : Math.abs(Math.sin(radians));
  const effectiveWidth = baseWidth * cosine + baseHeight * sine;
  const effectiveHeight = baseWidth * sine + baseHeight * cosine;
  return {
    maxTranslateX: Math.max(0, (effectiveWidth * scale - width) / 2),
    maxTranslateY: Math.max(0, (effectiveHeight * scale - height) / 2),
  };
}
