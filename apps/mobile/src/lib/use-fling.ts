import { useMemo, useRef } from 'react';
import { PanResponder, type GestureResponderHandlers } from 'react-native';

/** Horizontal distance (pt) and dominance needed before a sideways swipe counts. */
const MIN_DX = 48;

/**
 * A sideways swipe ("turn the page") with React Native's own PanResponder: left = onLeft,
 * right = onRight. Vertical scrolling is left alone – the responder only claims a gesture
 * that is clearly horizontal. (Replaces react-native-gesture-handler's fling, which together
 * with react-native-worklets crashed the app at launch in TestFlight build 7.)
 */
export function useFling(onLeft: () => void, onRight: () => void): GestureResponderHandlers {
  const handlers = useRef({ onLeft, onRight });
  handlers.current = { onLeft, onRight };
  return useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) =>
          Math.abs(g.dx) > 16 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
        onPanResponderRelease: (_e, g) => {
          if (Math.abs(g.dx) < MIN_DX || Math.abs(g.dx) < Math.abs(g.dy) * 2) return;
          if (g.dx < 0) handlers.current.onLeft();
          else handlers.current.onRight();
        },
        onPanResponderTerminationRequest: () => true,
      }).panHandlers,
    [],
  );
}
