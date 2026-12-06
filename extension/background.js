const menu = "meme-reply";
const limit = 1000;

globalThis.chrome.runtime.onInstalled.addListener(() => {
    globalThis.chrome.contextMenus.create({
        id: menu,
        title: globalThis.chrome.i18n.getMessage("reply"),
        contexts: ["selection"],
        documentUrlPatterns: ["http://*/*", "https://*/*"],
    });
});

globalThis.chrome.contextMenus.onClicked.addListener(({ menuItemId, selectionText }) => {
    if (menuItemId !== menu) return;
    const prefix = globalThis.chrome.i18n.getUILanguage().split("-")[0] === "pl" ? "" : "/en";
    const text = selectionText ?? "";
    const payload =
        text.length > limit
            ? "+"
            : text.trim() && text.isWellFormed()
              ? encodeURIComponent(text)
              : "";
    const fragment = payload ? `#${menu}=${payload}` : "";
    void globalThis.chrome.tabs.create({
        url: `https://meme.serio.org.pl${prefix}/reply${fragment}`,
    });
});
