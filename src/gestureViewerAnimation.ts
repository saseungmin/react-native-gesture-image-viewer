import { Easing } from 'react-native-reanimated';

export const PAGE_TRANSITION_CONFIG = {
  duration: 240,
  easing: Easing.bezier(0.25, 0.1, 0.25, 1),
};

export const PAGE_SPRING_CONFIG = {
  damping: 35,
  energyThreshold: 6e-9,
  mass: 1,
  overshootClamping: false,
  stiffness: 360,
};

export const SWIPE_THRESHOLD_RATIO = 0.25;
export const SWIPE_VELOCITY_THRESHOLD = 800;
export const EDGE_RESISTANCE = 0.35;

/**
 * A pinch released within this much above the fitted scale settles back to fitted.
 * At that size the item looks fitted, but any scale above 1 counts as zoomed and turns
 * paging off, so leaving it there would strand the viewer on the current item. Applies only
 * when `maxZoomScale` is above the band, so a narrow zoom range stays usable.
 */
export const FITTED_SCALE_SNAP_TOLERANCE = 0.05;
