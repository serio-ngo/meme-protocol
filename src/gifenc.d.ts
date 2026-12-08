declare module "gifenc" {
    type Rgba = Uint8Array | Uint8ClampedArray;
    export function GIFEncoder(): {
        writeFrame(
            index: Uint8Array,
            width: number,
            height: number,
            options?: {
                palette?: number[][];
                delay?: number;
                repeat?: number;
                transparent?: boolean;
                transparentIndex?: number;
                dispose?: number;
            },
        ): void;
        finish(): void;
        bytes(): Uint8Array;
        bytesView(): Uint8Array;
    };
    export function quantize(
        rgba: Rgba,
        max: number,
        options?: { format?: string; oneBitAlpha?: boolean | number },
    ): number[][];
    export function applyPalette(rgba: Rgba, palette: number[][], format?: string): Uint8Array;
}
