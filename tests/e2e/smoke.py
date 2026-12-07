from pathlib import Path
from sys import argv
from tempfile import TemporaryDirectory
from time import perf_counter

from playwright.sync_api import expect, sync_playwright


root = Path(__file__).resolve().parents[2]
base = argv[1].rstrip("/")
assert base.startswith(("http://127.0.0.1:", "http://localhost:"))
png = (root / "extension/icon-16.png").read_bytes()
stats = dict(rounds=1, votes=0, different=None, groups={
    key: dict(rounds=0, same=0, different=0) for key in ("yes", "no", "unknown", "skipped")
})


def app(context):
    page = context.new_page()
    page.set_default_timeout(2500)
    expect.set_options(timeout=2500)
    page.add_init_script("""Object.defineProperty(navigator, 'clipboard', {value: undefined});
        sessionStorage.setItem('draft:intent', 'Old draft');
        window.seedAnswer = Storage.prototype.setItem.bind(localStorage, 'meme:local-answer', 'yes');
        Storage.prototype.removeItem = () => { throw Error('Storage disabled'); };
        Storage.prototype.setItem = () => { throw Error('Storage disabled'); };
        AbortSignal.timeout = () => (window.deadline = new AbortController()).signal;""")
    rounds, choices, pending, downloads, errors = [], [], {}, [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("download", lambda download: downloads.append(download))
    bad_media = False
    answer_status = 200

    def route(request):
        url = request.request.url
        if not url.startswith(base + "/"):
            return request.abort()
        if url.endswith("/api/rounds"):
            body = request.request.post_data_json
            rounds.append(body)
            if body.get("exclude"):
                pending["reroll"] = request
                return
            return request.fulfill(json={"token": "test", "options": [
                dict(asset_id=str(i), url=base + "/fixture.png", alt=str(i), mime="image/gif" if i == 1 else "image/png")
                for i in range(4)
            ]})
        if url.endswith("/api/choices"):
            choices.append(request.request.post_data_json)
            return request.fulfill(json=dict(human_pick="1", ai_pick="0", stats=stats, receipt="test"))
        if url.endswith("/api/answers"):
            return request.fulfill(status=answer_status, json=dict(stats=stats))
        if url.endswith("/api/captions"):
            pending["caption"] = request
            return
        if url.endswith("/fixture.png"):
            return request.fulfill(content_type="text/html" if bad_media else "image/png",
                                   body=b"Not an image" if bad_media else png)
        request.continue_()

    page.route("**/*", route)
    page.goto(base + "/en/intent", wait_until="domcontentloaded", timeout=10000)
    q = page.locator
    expect(q("#submit")).to_be_enabled()
    expect(q("#text")).to_have_value("")
    pad = q("#pad").bounding_box()
    q("#pad").tap(position={"x": pad["width"] * .8, "y": pad["height"] / 2})
    assert not rounds
    assert q("#pad").get_attribute("data-phase") == "set"
    q("#submit").click()
    expect(q("#choices")).to_be_visible()
    assert len(rounds) == 1 and rounds[0]["emotion"]["joy"] > 0
    q(".tile").first.press("Enter")
    expect(q("#atypical")).to_be_visible()
    expect(q(".cell").first).to_have_attribute("data-mark", "human")
    expect(q(".tile img").first).to_have_attribute("alt", "1")
    expect(q("#snackbar-button")).to_have_text("Copy link")
    q("[data-atypical=yes]").click()
    expect(q("[data-atypical=yes]")).to_have_attribute("aria-pressed", "true")

    page.evaluate("window.seedAnswer()")
    q("#forget-answer").click()
    expect(q("#forget-answer")).to_be_hidden()
    expect(q("#snackbar-alert")).to_contain_text("only in this tab")
    caption = q("[data-tool=caption]").first
    with page.expect_request("**/api/captions"):
        caption.click()
    expect(q("#edit")).to_be_disabled()
    with page.expect_event("requestfailed", predicate=lambda r: r.url.endswith("/api/captions")):
        page.evaluate("window.deadline.abort()")
    pending.pop("caption").abort()
    expect(q("#edit")).to_be_enabled()
    expect(q("#snackbar-alert")).not_to_have_text("")
    assert not q("#reroll").evaluate("(el) => el.inert")

    with page.expect_request("**/api/captions"):
        caption.click()
    pending.pop("caption").fulfill(json={"caption": "Good call"})
    expect(q(".caption").first).to_have_text("Good call")
    expect(q("#snackbar-alert")).to_have_text("")
    q("[data-tool=share]").first.click()
    expect(q("[data-preview-only]").first).to_be_visible()
    page.keyboard.press("Escape")

    def tool(name):
        q("[data-tool=share]").first.click()
        q(f"[data-tool={name}]").first.click()

    tool("link")
    expect(q("#snackbar-alert")).to_have_text("Copy failed")
    bad_media = True
    tool("download")
    expect(q("#snackbar-alert")).to_have_text("Could not download the file.")
    assert not downloads
    with page.expect_request("**/api/rounds"):
        q("[data-reroll=sadder]").click()
    q("#edit").focus()
    page.keyboard.press("Enter")
    expect(q("#form")).to_be_visible()
    pending["reroll"].abort()
    expect(q("#loader")).to_be_hidden()
    expect(q("#snackbar-alert")).to_have_text("")
    q("#text").fill("second round")
    q("#submit").click()
    q(".tile").first.press("Enter")
    expect(q("#atypical")).to_be_visible()
    assert len(choices) == 2 and "atypical" not in choices[-1], choices
    expect(q("[data-atypical=yes]")).to_have_attribute("aria-pressed", "false")
    answer_status = 410
    q("[data-atypical=yes]").click()
    expect(q("#snackbar-alert")).to_have_text("Round expired")
    page.goto(base + "/terms#research")
    q('header [data-language="en"]').click()
    expect(page).to_have_url(base + "/en/terms#research")
    assert not errors, errors
    page.close()


def setup(browser, profile):
    path = root / "extension"
    return browser.launch_persistent_context(profile, channel="chromium", has_touch=True,
                                             viewport={"width": 390, "height": 820}, args=[
        f"--disable-extensions-except={path}", f"--load-extension={path}",
        "--host-resolver-rules=MAP meme.serio.org.pl ~NOTFOUND,MAP fixture.invalid ~NOTFOUND",
    ])


def extension(context):
    worker = context.service_workers[0] if context.service_workers else context.wait_for_event("serviceworker")
    url = "/".join(worker.url.split("/")[:3]) + "/result.html"
    calls = []

    def response(route):
        calls.append(route.request.post_data_json["text"])
        if calls[-1] == "bad JSON":
            return route.fulfill(content_type="text/html", body="Unavailable")
        if len(calls[-1]) > 1000:
            return route.fulfill(status=400, json=dict(error="Too long"))
        route.fulfill(json=dict(top=dict(url="https://fixture.invalid/missing.png", alt="Test")))

    context.route("https://meme.serio.org.pl/**", response)
    context.route("https://fixture.invalid/**", lambda route: route.fulfill(status=404))
    page = context.pages[0]
    failed = worker.evaluate("chrome.i18n.getMessage('failed')")
    for value, notice in (("x" * 1001, "Too long"), ("bad JSON", failed), ("missing image", failed)):
        worker.evaluate("text => chrome.storage.session.set({ text })", value)
        page.goto(url)
        expect(page.locator("#status")).to_have_text(notice)
        expect(page.locator("#source")).to_be_hidden()
        expect(page.locator("#meme")).to_be_hidden()
    assert calls == ["x" * 1001, "bad JSON", "missing image"], calls


started = perf_counter()
with sync_playwright() as playwright, TemporaryDirectory(dir=root / ".wrangler") as profile:
    context = setup(playwright.chromium, profile)
    try:
        app(context)
        print("PASS app: draft, pad, answers, caption, media, reroll and language")
        extension(context)
        print("PASS extension: over limit, invalid response and unavailable image")
    finally:
        context.close()
print(f"{perf_counter() - started:.2f}s")

