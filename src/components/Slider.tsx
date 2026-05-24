import React, { useRef, useState } from 'react';
import {
  GestureResponderEvent,
  LayoutChangeEvent,
  PanResponder,
  PanResponderGestureState,
  StyleSheet,
  View,
} from 'react-native';

import { colors, radius } from '../theme';

type Props = {
  value: number;
  min?: number;
  max?: number;
  onChange: (v: number) => void;
  disabled?: boolean;
};

/** Lightweight PanResponder-backed slider — no native dep, mobile-only. */
export function Slider({ value, min = 0, max = 1, onChange, disabled }: Props) {
  const [width, setWidth] = useState(0);
  const widthRef = useRef(0);

  const onLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    setWidth(w);
    widthRef.current = w;
  };

  const update = (locationX: number) => {
    const w = widthRef.current;
    if (w <= 0) return;
    const ratio = Math.max(0, Math.min(1, locationX / w));
    const next = min + ratio * (max - min);
    onChange(next);
  };

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !disabled,
      onMoveShouldSetPanResponder: () => !disabled,
      onPanResponderGrant: (e: GestureResponderEvent) => {
        update(e.nativeEvent.locationX);
      },
      onPanResponderMove: (e: GestureResponderEvent, _g: PanResponderGestureState) => {
        update(e.nativeEvent.locationX);
      },
    }),
  ).current;

  const pct =
    max > min ? Math.max(0, Math.min(1, (value - min) / (max - min))) : 0;
  const knobLeft = Math.max(0, Math.min(width - 18, pct * width - 9));

  return (
    <View
      style={[styles.track, disabled && { opacity: 0.5 }]}
      onLayout={onLayout}
      {...responder.panHandlers}
    >
      <View style={[styles.fill, { width: `${pct * 100}%` }]} />
      <View style={[styles.knob, { left: knobLeft }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    height: 28,
    justifyContent: 'center',
  },
  fill: {
    position: 'absolute',
    left: 0,
    top: 12,
    height: 4,
    backgroundColor: colors.primary,
    borderRadius: radius.full,
  },
  knob: {
    position: 'absolute',
    top: 5,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.bg,
  },
});
