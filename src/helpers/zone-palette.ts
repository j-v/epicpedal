// Shared Z1–Z7 palettes: the dashboard zone charts and the trends stacked
// chart use the same colors so a given zone reads the same everywhere.
//
// Light: glossy Frutiger-era hues. Dark: the cool-to-warm ramp from the
// night palette, desaturated toward neutral so green doesn't dominate.
// These are the mid-tones of the .z1–.z7 gradients in globals.css; pick
// with usePrefersDark() for SVG fills, which cannot consume CSS variables.

export const LIGHT_ZONE_COLORS = [
  '#97aabb', // Z1
  '#2b9fd8', // Z2
  '#3fa14e', // Z3
  '#e8b32e', // Z4
  '#ef7d22', // Z5
  '#dd4038', // Z6
  '#7e2a28', // Z7
];

export const DARK_ZONE_COLORS = [
  '#4b544e', // Z1 — gray-green
  '#5b8378', // Z2 — muted teal
  '#66977a', // Z3 — soft phosphor
  '#889473', // Z4 — muted olive
  '#a29770', // Z5 — muted amber
  '#a67f68', // Z6 — terracotta
  '#d0c8b8', // Z7 — pale warm
];
