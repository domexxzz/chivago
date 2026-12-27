/** The air of the hours ahead as one line, coloured by how warm each hour is. */
import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';

import { colourAt } from './weather-colours.ts';

interface Room { column: number; height: number }
export interface CurvePoint { x: number; y: number }

/** Clear of the top and bottom, so a dot and its ring are never cut. */
const EDGE = 7;
/** A night that moves by one degree is drawn as nearly level, not as a cliff. */
const LEAST_SPAN_C = 5;
const HOUR_MS = 3_600_000;

/** Where each hour's figure stands: the middle of its column, warmer higher. */
export function curvePoints(temps: readonly number[], { column, height }: Room): CurvePoint[] {
  const [low, high] = [Math.min(...temps), Math.max(...temps)];
  const span = Math.max(LEAST_SPAN_C, high - low);
  const top = (low + high + span) / 2;
  return temps.map((c, i) => ({
    x: column * (i + 0.5),
    y: Math.round((EDGE + ((top - c) / span) * (height - EDGE * 2)) * 100) / 100,
  }));
}

/**
 * A smooth line through every point that never leaves the two it runs between:
 * level where the air turns, so it cannot show a warmth no hour has.
 */
export function curvePath(points: readonly CurvePoint[]): string {
  const rise = points.slice(1).map((p, i) => p.y - points[i]!.y);
  const slope = points.map((_, i) => {
    const [before, after] = [rise[i - 1], rise[i]];
    if (before === undefined || after === undefined || before * after <= 0) return 0;
    return (2 * before * after) / (before + after);
  });
  const n = (value: number) => Math.round(value * 100) / 100;
  return points.map((p, i) => {
    if (i === 0) return `M${p.x},${p.y}`;
    const from = points[i - 1]!;
    const third = (p.x - from.x) / 3;
    return `C${n(from.x + third)},${n(from.y + slope[i - 1]! / 3)} ${n(p.x - third)},${n(p.y - slope[i]! / 3)} ${p.x},${p.y}`;
  }).join(' ');
}

/** Hours that follow one another. The line does not cross an hour nobody gave. */
function runsOf<T extends { at: string }>(hours: readonly T[]): T[][] {
  return hours.reduce<T[][]>((runs, hour) => {
    const last = runs[runs.length - 1];
    const follows = last !== undefined && Date.parse(hour.at) - Date.parse(last[last.length - 1]!.at) === HOUR_MS;
    return follows ? [...runs.slice(0, -1), [...last, hour]] : [...runs, [hour]];
  }, []);
}

export function WeatherTempCurve({ hours, room, top }: { hours: readonly { at: string; tempC: number }[]; room: Room; top: number }) {
  const id = `air${React.useId().replace(/[^a-z0-9]/gi, '')}`;
  const width = hours.length * room.column;
  const dots = curvePoints(hours.map((hour) => hour.tempC), room)
    .map((point, i) => ({ ...point, at: hours[i]!.at, colour: colourAt('temp', Math.round(hours[i]!.tempC)) }));
  const lines = runsOf(dots).filter((run) => run.length > 1);
  return (
    // The figures are read out by each hour's column; this is only their shape.
    <View aria-hidden style={{ position: 'absolute', left: 0, top, width, height: room.height, pointerEvents: 'none' }}>
      <Svg width={width} height={room.height}>
        <Defs>
          <LinearGradient id={id} gradientUnits="userSpaceOnUse" x1={0} y1={0} x2={width} y2={0}>
            {dots.map((dot) => <Stop key={dot.at} offset={dot.x / width} stopColor={dot.colour} />)}
          </LinearGradient>
        </Defs>
        {lines.map((run) => {
          const line = curvePath(run);
          return (
            <React.Fragment key={run[0]!.at}>
              <Path d={`${line} L${run[run.length - 1]!.x},${room.height} L${run[0]!.x},${room.height} Z`} fill={`url(#${id})`} fillOpacity={0.2} />
              <Path d={line} fill="none" stroke={`url(#${id})`} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
            </React.Fragment>
          );
        })}
        {dots.map((dot) => <Circle key={dot.at} cx={dot.x} cy={dot.y} r={5} fill={dot.colour} stroke="#FFFFFF" strokeWidth={2} />)}
      </Svg>
    </View>
  );
}
