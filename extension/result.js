const site = "https://meme.serio.org.pl";
const { i18n, storage } = globalThis.chrome;
const notice = document.getElementById("status");
const meme = document.getElementById("meme");
const source = document.getElementById("source");
document.documentElement.lang = i18n.getUILanguage();
notice.textContent = i18n.getMessage("loading");
const { text } = await storage.session.get("text");
await storage.session.remove("text");
try {
    if (!text) throw new Error(i18n.getMessage("failed"));
    const response = await fetch(`${site}/api/rounds`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mode: "reply", text, media: "image", single: true }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? i18n.getMessage("failed"));
    meme.src = data.top.url;
    meme.alt = data.top.alt;
    meme.hidden = false;
    source.href = data.top.url;
    source.textContent = new URL(data.top.url).hostname;
    source.hidden = false;
    notice.textContent = data.random ? i18n.getMessage("random") : "";
} catch (error) {
    notice.textContent = error instanceof Error ? error.message : i18n.getMessage("failed");
}
