import type { Rgb } from "./index.ts";

export type Logo = { height: number; pad: number; radius: number; ink: Rgb; fill: Rgb; plate: Rgb };

export const logoHeight = (width: number, height: number, logo: Logo) =>
    Math.max(4, Math.round(Math.min(width, height) * logo.height));

export const logoStrip = (width: number, height: number, logo: Logo) =>
    logoHeight(width, height, logo) * (1 + 2 * logo.pad);
