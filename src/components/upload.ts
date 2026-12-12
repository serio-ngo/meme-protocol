import type { Option } from "../lib/rounds.ts";
import type { FlowCopy } from "../lib/translations.ts";
import { $, notify, query } from "./flow-browser.ts";
import { createClipboard } from "./flow-clipboard.ts";
import { bindTools, stopExport } from "./flow-media.ts";

const labels = JSON.parse($("flow").dataset.copy ?? "{}") as FlowCopy;
const clipboard = createClipboard(labels);
const drop = $("drop");
let url = "";

function show(file?: File) {
    if (!file) return;
    if (!/^(image|video)\//.test(file.type)) return notify(labels.retry, true);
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

$<HTMLInputElement>("file").onchange = (e) => show((e.target as HTMLInputElement).files?.[0]);
drop.ondragover = (e) => {
    e.preventDefault();
    drop.classList.add("over");
};
drop.ondragleave = () => drop.classList.remove("over");
drop.ondrop = (e) => {
    e.preventDefault();
    drop.classList.remove("over");
    show(e.dataTransfer?.files[0]);
};
addEventListener("paste", (e) => show(e.clipboardData?.files[0]));
