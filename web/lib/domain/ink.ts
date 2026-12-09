export const DARK_INK = "#17367d";
export const LIGHT_INK = "#ffffff";

export interface Ink {
  tone: "dark" | "light";
  /** Set when part of the surface is so close to the ink that the line would vanish there. */
  outline: boolean;
}

/** Share of the lighter colour in a finished wood surface: latewood lines cover the rest. */
const DOMINANT_LIGHT = 0.75;
const VANISHING_CONTRAST = 1.5;

export function relativeLuminance(hex: string): number {
  const channel = (offset: number) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/**
 * Picks the ink for lines and labels drawn over a surface that ranges from `colorLight` to
 * `colorDark`. The predominant colour decides between the dark and the light ink; the
 * outline is kept for surfaces where one end of that range swallows the chosen ink.
 */
export function inkFor(colorLight: string, colorDark: string): Ink {
  const light = relativeLuminance(colorLight);
  const dark = relativeLuminance(colorDark);
  const dominant = light * DOMINANT_LIGHT + dark * (1 - DOMINANT_LIGHT);
  const darkInk = relativeLuminance(DARK_INK);
  const lightInk = relativeLuminance(LIGHT_INK);
  const tone = contrast(dominant, darkInk) >= contrast(dominant, lightInk) ? "dark" : "light";
  const ink = tone === "dark" ? darkInk : lightInk;
  return { tone, outline: Math.min(contrast(light, ink), contrast(dark, ink)) < VANISHING_CONTRAST };
}
