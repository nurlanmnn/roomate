import React from 'react';
import Svg, { Path } from 'react-native-svg';

/** A full circle as a path, so every glyph is a plain list of strokes. */
const ring = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0`;

/**
 * Roomate's own glyphs on a 24pt grid: one round 1.8pt line, open corners, no fills.
 * The first path is the body; `filled` washes it for the selected tab.
 */
const GLYPHS = {
  // Tabs
  home: ['M4 10.6 12 4l8 6.6V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z', 'M9.5 15.5h5'],
  money: [ring(9, 9.5, 5.5), 'M16.4 9.2a5.5 5.5 0 1 1-7.3 7.6'],
  bag: ['M5.6 8.5h12.8l1 9.3a2 2 0 0 1-2 2.2H6.6a2 2 0 0 1-2-2.2z', 'M8.5 11V7.5a3.5 3.5 0 0 1 7 0V11'],
  calendar: ['M6 5.5h12a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7.5a2 2 0 0 1 2-2z', 'M4 10.5h16', 'M8.5 3.5v3.5', 'M15.5 3.5v3.5'],

  today: ['M6 5.5h12a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7.5a2 2 0 0 1 2-2z', 'M4 10.5h16', 'M8.5 3.5v3.5', 'M15.5 3.5v3.5', ring(12, 15.2, 1.2)],

  // Actions
  plus: ['M12 5v14', 'M5 12h14'],
  check: ['M5 12.8 9.7 17.5 19 7.5'],
  close: ['M6.5 6.5l11 11', 'M17.5 6.5l-11 11'],
  trash: ['M6.5 7.5 7.4 18a2 2 0 0 0 2 1.8h5.2a2 2 0 0 0 2-1.8l.9-10.5', 'M4.5 7.5h15', 'M9.5 7.5V6a1.8 1.8 0 0 1 1.8-1.8h1.4A1.8 1.8 0 0 1 14.5 6v1.5'],
  pencil: ['M5 19l.8-3.9L15.6 5.3a2 2 0 0 1 2.8 0l.3.3a2 2 0 0 1 0 2.8L8.9 18.2z', 'M13.7 7.2l3.1 3.1'],
  copy: ['M10.5 8.5h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z', 'M5.5 15.3a1.5 1.5 0 0 1-1-1.4V6.5a2 2 0 0 1 2-2h7.4a1.5 1.5 0 0 1 1.4 1'],
  share: ['M7 11H6a1.5 1.5 0 0 0-1.5 1.5V18A2 2 0 0 0 6.5 20h11a2 2 0 0 0 2-2v-5.5A1.5 1.5 0 0 0 18 11h-1', 'M12 14.5V4', 'M8.5 7.3 12 3.8l3.5 3.5'],
  search: [ring(11, 11, 6), 'M15.5 15.5 20 20'],
  sliders: ['M4 8h8.5', 'M17.5 8H20', 'M4 16h2.5', 'M11.5 16H20', ring(15, 8, 2.5), ring(9, 16, 2.5)],
  sort: ['M8 5v14', 'M4.5 8.5 8 5l3.5 3.5', 'M16 19V5', 'M12.5 15.5 16 19l3.5-3.5'],
  swap: ['M5 8.5h13.5', 'M15 5l3.5 3.5L15 12', 'M19 15.5H5.5', 'M9 12l-3.5 3.5L9 19'],
  repeat: ['M4.5 11.5V10a3 3 0 0 1 3-3H19', 'M16 4l3 3-3 3', 'M19.5 12.5V14a3 3 0 0 1-3 3H5', 'M8 20l-3-3 3-3'],
  more: [ring(5.5, 12, 0.6), ring(12, 12, 0.6), ring(18.5, 12, 0.6)],
  enter: ['M13 4.5h4a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-4', 'M4.5 12H14', 'M10.5 8.5 14 12l-3.5 3.5'],
  exit: ['M11 4.5H7a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h4', 'M10 12h9.5', 'M16 8.5l3.5 3.5-3.5 3.5'],

  // Direction
  'chevron-right': ['M9.5 6l6 6-6 6'],
  'chevron-left': ['M14.5 6l-6 6 6 6'],
  'chevron-down': ['M6 9.5l6 6 6-6'],
  'chevron-up': ['M6 14.5l6-6 6 6'],
  'arrow-up': ['M12 19V5', 'M6.5 10.5 12 5l5.5 5.5'],

  // States
  circle: [ring(12, 12, 8)],
  'check-circle': [ring(12, 12, 8), 'M8.5 12.3l2.5 2.5 4.6-5'],
  'close-circle': [ring(12, 12, 8), 'M9.5 9.5l5 5', 'M14.5 9.5l-5 5'],
  alert: [ring(12, 12, 8), 'M12 8v4.5', 'M12 15.8v.01'],
  info: [ring(12, 12, 8), 'M12 16v-4.5', 'M12 8.2v.01'],
  offline: ['M8 18.5h8.5a3.5 3.5 0 0 0 1.7-6.5', 'M15.8 9.3A5 5 0 0 0 9 7.2', 'M6.7 10.3A4.2 4.2 0 0 0 5.3 17.3', 'M4.5 4.5l15 15'],
  eye: ['M3.5 12S6.5 6.5 12 6.5s8.5 5.5 8.5 5.5-3 5.5-8.5 5.5S3.5 12 3.5 12z', ring(12, 12, 2.5)],
  'eye-off': ['M9.5 6.9A8.6 8.6 0 0 1 12 6.5c5.5 0 8.5 5.5 8.5 5.5a14 14 0 0 1-2 2.6', 'M6.3 8.2A14 14 0 0 0 3.5 12S6.5 17.5 12 17.5a8.6 8.6 0 0 0 3.7-.8', 'M4.5 4.5l15 15'],
  lock: ['M7 10.5h10a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-5.5a2 2 0 0 1 2-2z', 'M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5'],

  // People and settings
  person: [ring(12, 8.5, 3.7), 'M5 19.5a7 7 0 0 1 14 0'],
  people: [ring(9.5, 9, 3.2), 'M3.5 19a6 6 0 0 1 12 0', 'M15.5 6a3.2 3.2 0 0 1 0 6', 'M17.5 14.3A6 6 0 0 1 20.5 19'],
  'person-remove': [ring(10, 8.5, 3.5), 'M3.5 19.5a6.5 6.5 0 0 1 13 0', 'M16 11h5'],
  bell: ['M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1h-15z', 'M10.3 20.3h3.4'],
  'bell-off': ['M8 6.5A6 6 0 0 1 18 11v3.5', 'M6 10v6.5l-1.5 1H17', 'M10.3 20.3h3.4', 'M4.5 4.5l15 15'],
  globe: [ring(12, 12, 8), 'M4 12h16', 'M12 4c2.3 2.4 3.3 5 3.3 8s-1 5.6-3.3 8c-2.3-2.4-3.3-5-3.3-8s1-5.6 3.3-8z'],
  moon: ['M19.5 14.2A8 8 0 1 1 9.8 4.5a6.3 6.3 0 0 0 9.7 9.7z'],
  sun: [ring(12, 12, 3.7), 'M12 3.5v1.7', 'M12 18.8v1.7', 'M3.5 12h1.7', 'M18.8 12h1.7', 'M6 6l1.2 1.2', 'M16.8 16.8 18 18', 'M6 18l1.2-1.2', 'M16.8 7.2 18 6'],
  pin: ['M12 20.5s-6.5-5.3-6.5-10.5a6.5 6.5 0 0 1 13 0c0 5.2-6.5 10.5-6.5 10.5z', ring(12, 10, 2.2)],

  // Things
  receipt: ['M6 4.5h12v15.3l-2.4-1.5-1.8 1.5-1.8-1.5-1.8 1.5-1.8-1.5L6 19.8z', 'M9.5 9h5', 'M9.5 12.8h5'],
  document: ['M7.5 4h6L18.5 9v9a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', 'M13.5 4v5h5', 'M9 14h6'],
  list: ['M9.5 7H20', 'M9.5 12H20', 'M9.5 17H20', 'M5 7v.01', 'M5 12v.01', 'M5 17v.01'],
  chart: ['M5.5 19.5v-6', 'M12 19.5v-15', 'M18.5 19.5v-10'],
  clock: [ring(12, 12, 8), 'M12 7.5V12l3 2'],
  camera: ['M4 9.5a2 2 0 0 1 2-2h1.8L9.3 5h5.4l1.5 2.5H18a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z', ring(12, 13, 3)],
  image: ['M6 4.5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2z', 'M4.5 16.5 9 12l3.5 3.5 2.5-2.5 4.5 4.5', 'M15.5 8.5v.01'],
  basket: ['M4 10.5h16l-1.6 7.9a2 2 0 0 1-2 1.6H7.6a2 2 0 0 1-2-1.6z', 'M8 10.5 10.5 5', 'M16 10.5 13.5 5'],
  bolt: ['M13 3.5 5.5 13.5H11l-.8 7L18 10.5h-5.5z'],
  fork: ['M8 4v16', 'M5 4v4.5a3 3 0 0 0 6 0V4', 'M17 13.5V20', 'M17 13.5c-1.5-.5-2.2-2.2-2.2-4.5S15.5 4.5 17 4z'],
  car: ['M4 12.5h16V17H4z', 'M5.5 12.5 7.2 8a2 2 0 0 1 1.9-1.3h5.8A2 2 0 0 1 16.8 8l1.7 4.5', 'M6.5 17v2', 'M17.5 17v2'],
  film: ['M6 5h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z', 'M10.5 9.2v5.6l4.5-2.8z'],
  gift: ['M5.5 12.5V18a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-5.5', 'M4 8.5h16v4H4z', 'M12 8.5V20', 'M12 8.5S11.3 4 8.8 4a2.2 2.2 0 0 0 0 4.5z', 'M12 8.5S12.7 4 15.2 4a2.2 2.2 0 0 1 0 4.5z'],
  hammer: ['M6 6.5 9.5 4l6.5 5-3 3.5z', 'M11.5 10.5 5 18a1.6 1.6 0 0 0 2.3 2.3l6.7-7.3', 'M16 9l3.5 2.8'],
  health: ['M12 19.5S4.5 15.2 4.5 9.8A3.9 3.9 0 0 1 12 8.3a3.9 3.9 0 0 1 7.5 1.5c0 5.4-7.5 9.7-7.5 9.7z'],
  book: ['M5 5.5h4.5A2.5 2.5 0 0 1 12 8v11.5a2 2 0 0 0-2-1.5H5z', 'M19 5.5h-4.5A2.5 2.5 0 0 0 12 8v11.5a2 2 0 0 1 2-1.5h5z'],
  card: ['M5.5 6h13a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z', 'M3.5 10.5h17'],
  sparkle: ['M11 5l1.6 4.4L17 11l-4.4 1.6L11 17l-1.6-4.4L5 11l4.4-1.6z', 'M18 16v4', 'M16 18h4'],
} satisfies Record<string, string[]>;

export type IconName = keyof typeof GLYPHS;
export const ICON_NAMES = Object.keys(GLYPHS) as IconName[];

type IconProps = { name: IconName; size?: number; color: string; filled?: boolean };

/** Decorative on its own: the row or button around it carries the words. */
export const Icon: React.FC<IconProps> = ({ name, size = 22, color, filled = false }) => (
  // Small sizes get a slightly heavier line so chevrons and ticks stay crisp.
  <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
    {GLYPHS[name].map((d, i) => (
      <Path
        key={i}
        d={d}
        fill={filled && i === 0 ? color : 'none'}
        fillOpacity={0.3}
        stroke={color}
        strokeWidth={size < 20 ? 2.2 : 1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    ))}
  </Svg>
);
