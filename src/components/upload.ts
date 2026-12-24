import { ASCII_MEMES } from "../lib/config.ts";
import type { Option } from "../lib/rounds.ts";
import type { FlowCopy } from "../lib/translations.ts";
import { $, notify, query } from "./flow-browser.ts";
import { createClipboard } from "./flow-clipboard.ts";
import { bindTools, stopExport } from "./flow-media.ts";

const labels = JSON.parse($("flow").dataset.copy ?? "{}") as FlowCopy;
const clipboard = createClipboard(labels);
let url = "";

function show(file?: File) {
    if (!file) return;
    if (!/^(image|video)\//.test(file.type)) return notify(labels.retry, true);
    if (file.size > ASCII_MEMES.upload.gigabytes * 1024 ** 3)
        return notify(query($("flow"), "p").textContent, true);
    stopExport();
    URL.revokeObjectURL(url);
    url = URL.createObjectURL(file);
    const cell = query($<HTMLTemplateElement>("tile").content, ".cell").cloneNode(
        true,
    ) as HTMLElement;
    const o: Option = { asset_id: "upload", url, alt: file.name, mime: file.type, caption: "" };
    cell.classList.add("own");
    cell.dataset.mark = "human";
    for (const img of cell.querySelectorAll("img")) img.alt = "";
    query<HTMLImageElement>(cell, ".tile img").alt = file.name;
    query<HTMLButtonElement>(cell, ".tile").tabIndex = -1;
    query(cell, ".watermark").hidden = true;
    $("options").replaceChildren(cell);
    bindTools(cell, o, {
        labels,
        clipboard,
        receipt: () => "",
        asked: () => ({ text: "", emotion: null }),
        track: () => {},
        syncEdit: () => {},
    });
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
