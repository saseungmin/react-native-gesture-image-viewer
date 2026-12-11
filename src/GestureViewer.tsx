import { useEffect, useMemo } from 'react';
import { StyleSheet, useWindowDimensions, View, type ViewStyle } from 'react-native';
import { GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  type AnimatedStyle,
  type SharedValue,
  useAnimatedStyle,
} from 'react-native-reanimated';

import { composeGestureViewerGestures } from './gestureViewerGestures';
import { registry } from './GestureViewerRegistry';
import { getWebContentProps } from './getWebContentProps';
import type { RenderWindowSlot } from './renderWindow';
import type {
  GestureViewerItemDimensions,
  GestureViewerPagingDirection,
  GestureViewerProps,
  GestureViewerRenderItemInfo,
} from './types';
import { useGestureViewer } from './useGestureViewer';

type RenderWindowSlotViewProps<ItemT> = {
  animatedStyle: AnimatedStyle<ViewStyle>;
  height: number;
  isActive: boolean;
  pageStride: number;
  pagingDirection: GestureViewerPagingDirection;
  renderItem: GestureViewerProps<ItemT>['renderItem'];
  setItemDimensions: (index: number, item: ItemT, dimensions: GestureViewerItemDimensions) => void;
  slot: RenderWindowSlot<ItemT>;
  visualPage: SharedValue<number>;
  width: number;
};

function RenderWindowSlotView<ItemT>({
  animatedStyle,
  height,
  isActive,
  pageStride,
  pagingDirection,
  renderItem,
  setItemDimensions,
  slot,
  visualPage,
  width,
}: RenderWindowSlotViewProps<ItemT>) {
  const registerItemDimensions = (dimensions: GestureViewerItemDimensions) => {
    setItemDimensions(slot.logicalIndex, slot.item, dimensions);
  };
  const slotAnimatedStyle = useAnimatedStyle(() => ({
    transform:
      pagingDirection === 'vertical'
        ? [{ translateY: (slot.virtualIndex - visualPage.get()) * pageStride }]
        : [{ translateX: (slot.virtualIndex - visualPage.get()) * pageStride }],
  }));

  return (
    <Animated.View
      style={[
        styles.slot,
        {
          height,
          width,
        },
        slotAnimatedStyle,
      ]}
    >
      <Animated.View style={[styles.page, isActive && animatedStyle]}>
        <View style={[styles.item, { height, width }]}>
          {renderItem(slot.item, slot.logicalIndex, {
            isActive,
            setItemDimensions: registerItemDimensions,
          } satisfies GestureViewerRenderItemInfo)}
        </View>
      </Animated.View>
    </Animated.View>
  );
}

export function GestureViewer<
  ItemT,
  Direction extends GestureViewerPagingDirection = GestureViewerPagingDirection,
>({
  id = 'default',
  data,
  renderItem,
  renderContainer,
  width: customWidth,
  height: customHeight,
  backdropStyle: backdropStyleProps,
  containerStyle,
  initialIndex = 0,
  pageSpacing = 0,
  windowSize = 3,
  enableLoop = false,
  ...props
}: GestureViewerProps<ItemT, Direction>) {
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();

  const width = customWidth || screenWidth;
  const height = customHeight || screenHeight;

  const {
    animatedStyle,
    backdropStyle,
    centerVirtualIndex,
    dismissGesture,
    handleDismiss,
    pagingDirection,
    pagingGesture,
    onWebClick,
    pageStride,
    renderWindowSlots,
    visualPage,
    setItemDimensions,
    zoomGesture,
    zoomPinchGesture,
  } = useGestureViewer({
    id,
    data,
    width,
    height,
    initialIndex,
    pageSpacing,
    windowSize,
    enableLoop,
    ...props,
  });

  const gesture = useMemo(() => {
    return composeGestureViewerGestures({
      dismissGesture,
      pagingGesture,
      zoomGesture,
      zoomPinchGesture,
    });
  }, [dismissGesture, pagingGesture, zoomGesture, zoomPinchGesture]);

  useEffect(() => {
    registry.createManager(id);

    return () => registry.deleteManager(id);
  }, [id]);

  const control = useMemo(() => ({ dismiss: handleDismiss }), [handleDismiss]);
  const webContentProps = getWebContentProps(onWebClick);

  const viewer = (
    <GestureHandlerRootView>
      <GestureDetector gesture={gesture}>
        <View style={[styles.container, { height, width }, containerStyle]}>
          <Animated.View
            style={[StyleSheet.absoluteFill, styles.background, backdropStyleProps, backdropStyle]}
          />
          <Animated.View style={[StyleSheet.absoluteFill, styles.content]} {...webContentProps}>
            {renderWindowSlots.map((slot) => (
              <RenderWindowSlotView
                animatedStyle={animatedStyle}
                height={height}
                isActive={slot.virtualIndex === centerVirtualIndex}
                key={slot.slotKey}
                pageStride={pageStride}
                pagingDirection={pagingDirection}
                renderItem={renderItem}
                setItemDimensions={setItemDimensions}
                slot={slot}
                visualPage={visualPage}
                width={width}
              />
            ))}
          </Animated.View>
        </View>
      </GestureDetector>
    </GestureHandlerRootView>
  );

  return renderContainer ? renderContainer(viewer, control) : viewer;
}

const styles = StyleSheet.create({
  background: {
    backgroundColor: '#000',
  },
  container: {
    overflow: 'hidden',
  },
  content: {
    overflow: 'hidden',
  },
  item: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  page: {
    flex: 1,
  },
  slot: {
    left: 0,
    overflow: 'hidden',
    position: 'absolute',
    top: 0,
  },
});
