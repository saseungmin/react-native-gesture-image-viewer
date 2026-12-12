import type React from 'react';

import {
  GestureViewer,
  type GestureViewerPagingDirection,
  type GestureViewerProps,
} from '../index';

const renderItem = (_item: string) => ({}) as React.ReactElement;
const data = ['image'];

interface LegacyWrapperProps extends GestureViewerProps<string> {
  title: string;
}

interface InferredWrapperProps extends React.ComponentProps<typeof GestureViewer> {
  title: string;
}

const legacyProps: LegacyWrapperProps = {
  data,
  renderItem,
  title: 'Gallery',
  horizontalSwipe: { enabled: false },
  dismiss: { direction: 'both' },
};

const inferredProps: InferredWrapperProps = {
  data,
  renderItem: () => ({}) as React.ReactElement,
  title: 'Gallery',
  dismiss: { direction: 'down' },
};

const verticalProps = {
  data,
  renderItem,
  paging: { direction: 'vertical', swipe: { distanceThresholdRatio: 0.15 } },
  dismiss: { enabled: false, threshold: 100, resistance: 2, fadeBackdrop: false },
} satisfies GestureViewerProps<string, 'vertical'>;

const invalidVerticalProps = {
  data,
  renderItem,
  paging: { direction: 'vertical' as const },
  dismiss: { direction: 'down' as const },
};

function acceptPagingTypes(direction: GestureViewerPagingDirection) {
  const valid = [
    <GestureViewer key="legacy" {...legacyProps} />,
    <GestureViewer key="inferred" {...inferredProps} />,
    <GestureViewer key="vertical" {...verticalProps} />,
    <GestureViewer<string> key="explicit-item" data={data} renderItem={renderItem} />,
    <GestureViewer<string> key="explicit-vertical" {...verticalProps} />,
    <GestureViewer<string, 'vertical'> key="explicit-direction" {...verticalProps} />,
    <GestureViewer
      key="horizontal"
      data={data}
      renderItem={renderItem}
      paging={{ direction: 'horizontal', swipe: { enabled: false, velocityThreshold: 650 } }}
      dismiss={{ direction: 'up' }}
    />,
    <GestureViewer
      key="dynamic"
      data={data}
      renderItem={renderItem}
      paging={{ direction }}
      dismiss={{ direction: 'both' }}
    />,
  ];

  const invalidLiteral = (
    <GestureViewer
      data={data}
      renderItem={renderItem}
      paging={{ direction: 'vertical' }}
      // @ts-expect-error Known vertical paging uses horizontal dismiss gestures.
      dismiss={{ direction: 'down' }}
    />
  );
  // @ts-expect-error A spread with known vertical paging also rejects vertical dismiss directions.
  const invalidSpread = <GestureViewer {...invalidVerticalProps} />;
  const invalidTypedDirection: GestureViewerProps<string, 'vertical'>['dismiss'] = {
    // @ts-expect-error The explicit vertical props interface rejects dismiss.direction.
    direction: 'up',
  };

  return { valid, invalidLiteral, invalidSpread, invalidTypedDirection };
}

void acceptPagingTypes;

describe('paging public types', () => {
  it('keeps legacy wrapper props and constrains known vertical calls at compile time', () => {
    expect(verticalProps.paging.direction).toBe('vertical');
  });
});
