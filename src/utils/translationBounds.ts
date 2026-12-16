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
  // Quarter turns exchange axes exactly, including negative and accumulated angles.
  const angle = Math.abs(rotation % 180);
  if (angle === 0 || !Number.isFinite(angle)) {
    return {
      maxTranslateX: Math.max(0, (baseWidth * scale - width) / 2),
      maxTranslateY: Math.max(0, (baseHeight * scale - height) / 2),
    };
  }

  const radians = (angle * Math.PI) / 180;
  const cosine = angle === 90 ? 0 : Math.abs(Math.cos(radians));
  const sine = angle === 90 ? 1 : Math.abs(Math.sin(radians));
  return {
    maxTranslateX: Math.max(0, ((baseWidth * cosine + baseHeight * sine) * scale - width) / 2),
    maxTranslateY: Math.max(0, ((baseWidth * sine + baseHeight * cosine) * scale - height) / 2),
  };
}
