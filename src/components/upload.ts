import { ASCII_MEMES, GIF_MIME } from "../lib/config.ts";
import { clicked, record } from "../lib/profile.ts";
import type { Option } from "../lib/rounds.ts";
import type { FlowCopy } from "../lib/translations.ts";
import { $, hide, notify, query } from "./flow-browser.ts";
import { createClipboard } from "./flow-clipboard.ts";
import { bindTools, openViewer, stopExport } from "./flow-media.ts";

const labels = JSON.parse($("flow").dataset.copy ?? "{}") as FlowCopy;
const clipboard = createClipboard(labels);
let url = "";

function show(file?: File) {
    if (!file) return;
    if (!/^(image|video)\//.test(file.type)) return notify(labels.retry, true);
    if (file.size > ASCII_MEMES.upload.megabytes * 1024 ** 2)
        return notify(query($("flow"), "p").textContent, true);
    const kind =
        file.type === GIF_MIME ? "gif" : file.type.startsWith("video/") ? "video" : "image";
    record({ what: "convert", kind });
    stopExport();
    hide();
    const viewer = $<HTMLDialogElement>("viewer");
    viewer.querySelector(".cell")?.remove();
    viewer.close();
    URL.revokeObjectURL(url);
    url = URL.createObjectURL(file);
    const cell = query($<HTMLTemplateElement>("tile").content, ".cell").cloneNode(
        true,
    ) as HTMLElement;
    const o: Option = {
        asset_id: "upload",
        url,
        alt: file.name,
        mime: file.type,
        caption: "",
        ascii: true,
    };
    cell.classList.add("own");
    cell.dataset.mark = "human";
    for (const img of cell.querySelectorAll("img")) img.alt = "";
    const img = query<HTMLImageElement>(cell, ".tile img");
    img.alt = file.name;
    img.onload = () =>
        cell.style.setProperty("--ratio", String(img.naturalHeight / img.naturalWidth));
    const tile = query<HTMLButtonElement>(cell, ".tile");
    tile.tabIndex = -1;
    tile.ondblclick = () => openViewer(cell);
    query(cell, ".watermark").hidden = true;
    query(cell, ".chips").remove();
    $("options").replaceChildren(cell);
    bindTools(cell, o, { labels, clipboard, ai: false, track: (bit) => clicked(bit, "ascii") });
}

const file = $<HTMLInputElement>("file");
file.onchange = (e) => show((e.target as HTMLInputElement).files?.[0]);
$("pick").onclick = () => file.click();
addEventListener("dragover", (e) => e.preventDefault());
addEventListener("drop", (e) => {
    e.preventDefault();
    show(e.dataTransfer?.files[0]);
});
addEventListener("paste", (e) => show(e.clipboardData?.files[0]));
