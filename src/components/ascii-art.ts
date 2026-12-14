import { ASCII_ART } from "../lib/config.ts";

const top = ASCII_ART.ramp.length - 1;

export const shade = (coverage: number) =>
    ASCII_ART.ramp.charAt(
        Math.min(top, Math.round(Math.max(0, coverage) ** ASCII_ART.gamma * top)),
    );
