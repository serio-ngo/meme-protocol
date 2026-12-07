const menu = "meme-reply";

globalThis.chrome.runtime.onInstalled.addListener(() => {
    globalThis.chrome.contextMenus.create({
        id: menu,
        title: globalThis.chrome.i18n.getMessage("reply"),
        contexts: ["selection"],
    });
});

globalThis.chrome.contextMenus.onClicked.addListener(async ({ menuItemId, selectionText }) => {
    if (menuItemId !== menu || !selectionText?.trim()) return;
    await globalThis.chrome.storage.session.set({ text: selectionText });
    await globalThis.chrome.tabs.create({ url: "result.html" });
});
