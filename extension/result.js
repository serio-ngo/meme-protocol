const site = "https://meme.serio.org.pl";
const textMax = 1_000;
const { i18n, storage } = globalThis.chrome;
const notice = document.getElementById("status");
const meme = document.getElementById("meme");
const source = document.getElementById("source");
document.documentElement.lang = i18n.getUILanguage();
notice.textContent = i18n.getMessage("loading");
const { text: raw } = await storage.session.get("text");
await storage.session.remove("text");
try {
    const text = typeof raw === "string" ? raw.trim() : "";
    if (!text || text.length > textMax) throw new Error();
    const response = await fetch(`${site}/api/rounds`, {
        signal: AbortSignal.timeout(10_000),
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mode: "reply", text, media: "image", single: true }),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(typeof data?.error === "string" ? data.error : "");
    const top = data?.top;
    if (typeof top?.url !== "string" || typeof top.alt !== "string") throw new Error();
    const url = URL.parse(top.url);
    if (url?.protocol !== "https:") throw new Error();
    meme.src = url.href;
    await meme.decode().catch(() => {
        throw new Error();
    });
    meme.alt = top.alt;
    meme.hidden = false;
    source.href = url.href;
    source.textContent = url.hostname;
    source.hidden = false;
    notice.textContent = data.random ? i18n.getMessage("random") : "";
} catch (error) {
    notice.textContent =
        error instanceof Error && error.name === "Error" && error.message
            ? error.message
            : i18n.getMessage("failed");
}
