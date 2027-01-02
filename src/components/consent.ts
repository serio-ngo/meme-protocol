import { CONSENT, PREF, SITE } from "../lib/config.ts";
import { remember, restore } from "../lib/preferences.ts";

const bar = document.getElementById("consent") as HTMLElement;
const opener = document.getElementById("consent-open") as HTMLElement;
const disable = `ga-disable-${CONSENT.analytics}`;
const flags = window as unknown as Record<string, unknown>;
let gtag: ((...args: unknown[]) => void) | undefined;
let fromOpener = false;

function tag() {
    const layer = ((flags.dataLayer as unknown[]) ??= []);
    const push = function () {
        layer.push(arguments.valueOf());
    } as (...args: unknown[]) => void;
    const page = new URL(location.href);
    page.hash = "";
    for (const key of [...page.searchParams.keys()])
        if (!new RegExp(CONSENT.keep).test(key)) page.searchParams.delete(key);
    push("consent", "default", {
        ad_storage: "granted",
        ad_user_data: "granted",
        analytics_storage: "granted",
        ad_personalization: "denied",
    });
    push("set", {
        page_location: page.href,
        page_referrer: document.referrer ? new URL(document.referrer).origin : "",
        allow_google_signals: false,
        allow_ad_personalization_signals: false,
    });
    push("js", new Date());
    push("config", CONSENT.analytics);
    push("config", CONSENT.ads);
    const script = document.createElement("script");
    script.async = true;
    script.src = CONSENT.script + CONSENT.analytics;
    document.head.appendChild(script);
    return push;
}

function allow() {
    if (location.origin !== SITE || document.querySelector('meta[content="noindex"]')) return;
    flags[disable] = false;
    const send = (gtag ??= tag());
    window.measure = ({ what, ...fields }) =>
        send("event", what, { ...fields, send_to: CONSENT.analytics });
}

function withdraw() {
    flags[disable] = true;
    delete window.measure;
    for (const cookie of document.cookie.split("; ")) {
        const [name] = cookie.split("=");
        if (new RegExp(CONSENT.cookies).test(name as string))
            for (const domain of ["", location.hostname, CONSENT.domain])
                document.cookie = `${name}=; max-age=0; path=/${domain && `; domain=${domain}`}`;
    }
}

function apply(yes: boolean | undefined) {
    if (yes) allow();
    bar.hidden = yes !== undefined;
}

function stored() {
    const { yes, until = 0 } = restore<{ yes?: boolean; until?: number }>(PREF.consent, {});
    const now = Date.now();
    return now < until && until <= now + CONSENT.ms ? yes === true : undefined;
}

new ResizeObserver(() =>
    document.documentElement.style.setProperty("--consent", `${bar.offsetHeight}px`),
).observe(bar);

bar.onclick = (event) => {
    const choice = (event.target as Element).closest<HTMLElement>("[data-consent]");
    if (!choice) return;
    const yes = choice.dataset.consent === "yes";
    const before = gtag || restore(PREF.consent, { yes: false }).yes;
    const inside = bar.contains(document.activeElement);
    remember(PREF.consent, JSON.stringify({ yes, until: Date.now() + CONSENT.ms }));
    if (!yes && before) withdraw();
    if (!yes && gtag) return location.reload();
    apply(yes);
    if (fromOpener) opener.focus();
    else if (inside) document.getElementById("main")?.focus({ preventScroll: true });
    fromOpener = false;
};

opener.onclick = () => {
    fromOpener = true;
    bar.hidden = false;
    bar.querySelector("button")?.focus();
};

function follow() {
    if (!stored() && window.measure) withdraw();
    apply(stored());
}

addEventListener("storage", ({ key }) => (key === PREF.consent || key === null) && follow());
addEventListener("pageshow", (event) => event.persisted && follow());
follow();
