import React, { useId, useMemo } from 'react';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';

/**
 * The month as one line, right to left like the page: spend so far solid with a soft
 * fill, then dashed to the shared month-end forecast.
 */
export function MonthSpendChart({
  values,
  days,
  projectedRial,
  color,
  forecastColor,
  width,
  height = 112,
}: {
  values: number[];
  days: number;
  projectedRial: number;
  color: string;
  forecastColor: string;
  width: number;
  height?: number;
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const geometry = useMemo(() => {
    const top = Math.max(1, projectedRial, ...values) * 1.15;
    const x = (day: number) => width - 8 - (day / Math.max(1, days - 1)) * (width - 16);
    const y = (rial: number) => height - 10 - (rial / top) * (height - 24);
    let line = `M ${x(0)},${y(0)}`;
    let prev = { x: x(0), y: y(0) };
    values.forEach((rial, day) => {
      const point = { x: x(day), y: y(rial) };
      const mid = (prev.x + point.x) / 2;
      line += ` C ${mid},${prev.y} ${mid},${point.y} ${point.x},${point.y}`;
      prev = point;
    });
    return {
      line,
      area: `${line} L ${prev.x},${height} L ${x(0)},${height} Z`,
      ahead: values.length < days ? `M ${prev.x},${prev.y} L ${x(days - 1)},${y(projectedRial)}` : null,
      last: prev,
    };
  }, [values, days, projectedRial, width, height]);
  if (width <= 0 || values.length === 0) {
    return null;
  }
  return (
    <Svg
      width={width}
      height={height}
      accessible={false}
      importantForAccessibility="no-hide-descendants">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={color} stopOpacity={0.16} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Path d={geometry.area} fill={`url(#${id})`} />
      {geometry.ahead ? (
        <Path
          d={geometry.ahead}
          stroke={forecastColor}
          strokeWidth={2}
          strokeDasharray="4 5"
          strokeLinecap="round"
          fill="none"
        />
      ) : null}
      <Path d={geometry.line} stroke={color} strokeWidth={2.6} strokeLinecap="round" fill="none" />
      <Circle cx={geometry.last.x} cy={geometry.last.y} r={9} fill={color} opacity={0.14} />
      <Circle
        cx={geometry.last.x}
        cy={geometry.last.y}
        r={5}
        fill={color}
        stroke="#FFFFFF"
        strokeWidth={2}
      />
    </Svg>
  );
}
