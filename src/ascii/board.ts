export const pickOf = (text: string) => text[Math.floor(Math.random() * text.length)] ?? " ";

export const starts = (count: number, span: number, spread: number, late: (i: number) => boolean) =>
    Array.from(
        { length: count },
        (_, i) => span * (Math.random() * (1 - spread) + (late(i) ? spread : 0)),
    );

export const cellText = (final: string, k: number, noise: string, leaving = false) =>
    k < 0 ? (leaving ? final : " ") : k < 1 ? pickOf(noise) : leaving ? " " : final;
