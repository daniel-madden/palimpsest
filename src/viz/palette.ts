/**
 * PALIMPSEST — Contemporary Studio Scientific Palette
 *
 * Restrained dark neutral surfaces with muted sage green primary accent and
 * colorblind-conscious discrete signal/state tones.
 */

export const LAB_COLORS = {
  bgChassis: '#0e0f10',
  bgPanel: '#161719',
  bgWorkspace: '#1c1e20',
  bgRaised: '#232629',
  border: '#2b2e32',
  borderStrong: '#3a3f45',
  inkPrimary: '#eceee9',
  inkSecondary: '#9ca3a8',
  inkMuted: '#6d747a',
  sage: '#7da886',
  teal: '#67a99b',
  amber: '#cfa25a',
  vermilion: '#c96f63',
  slateBlue: '#6e94be',
  ochre: '#c48f56',
  chalk: '#cfd4d0',
} as const;

/** Discrete state / symbol palette for up to 8 states or symbols. */
export const DISCRETE_PALETTE: readonly string[] = [
  '#7da886', // 0: Muted Sage
  '#6e94be', // 1: Studio Slate Blue
  '#cfa25a', // 2: Warm Ochre
  '#c96f63', // 3: Muted Coral
  '#67a99b', // 4: Mineral Teal
  '#b584a8', // 5: Muted Plum
  '#b7ad69', // 6: Dry Olive
  '#94a6b0', // 7: Cool Pewter
] as const;

export const STATE_LABELS = ['S0', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7'] as const;
export const SYMBOL_GLYPHS = ['α', 'β', 'γ', 'δ', 'ε', 'ζ', 'η', 'θ'] as const;

export function getDiscreteColor(index: number): string {
  return DISCRETE_PALETTE[
    ((index % DISCRETE_PALETTE.length) + DISCRETE_PALETTE.length) % DISCRETE_PALETTE.length
  ]!;
}

export function getSymbolGlyph(index: number): string {
  return SYMBOL_GLYPHS[index] ?? `M${index}`;
}
