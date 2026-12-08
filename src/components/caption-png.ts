import { drawCaption } from "./caption-draw.ts";

export const toPng = async (blob: Blob, caption = ""): Promise<Blob> => {
    const bmp = await createImageBitmap(blob);
    if (blob.type === "image/png" && !caption) {
        bmp.close();
        return blob;
    }
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    try {
        if (!context) throw new Error("canvas");
        canvas.width = bmp.width;
        canvas.height = bmp.height;
        context.drawImage(bmp, 0, 0);
    } finally {
        bmp.close();
    }
    if (caption)
        drawCaption(context, caption, canvas.width, canvas.height, document.documentElement.lang);
    return new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error("png")))));
};
