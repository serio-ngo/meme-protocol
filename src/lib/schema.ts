import * as v from "valibot";
import {
    ACTIVITY,
    CLICKS,
    CONFIG,
    EMOTIONS,
    HISTORY_MAX,
    MEDIA_FILTERS,
    SERVER,
    SETS,
    SIGN,
} from "./config.ts";

const text = v.pipe(v.string(), v.nonEmpty());

const mediaUrl = (u: string) => {
    const url = URL.parse(u);
    return (
        url?.href === u &&
        !url.username &&
        (SERVER.MEDIA_ORIGINS as readonly string[]).includes(url.origin)
    );
};

export const Asset = v.strictObject({
    asset_id: v.pipe(v.string(), v.regex(/^[a-z0-9-]+$/), v.notValues(["none", "random"])),
    url: v.pipe(v.string(), v.check(mediaUrl)),
    keywords: v.pipe(v.array(text), v.nonEmpty()),
    meaning: text,
    alt: text,
    emotion: v.picklist(EMOTIONS),
    mime: v.picklist(SERVER.MEDIA_TYPES),
});

export const Catalogue = v.pipe(
    v.array(Asset),
    v.check((records) => {
        const seen = new Set(records.flatMap((r) => [r.asset_id, r.url]));
        return seen.size === records.length * 2;
    }, "duplicate asset_id or url"),
);

const whole = (min: number, max: number) =>
    v.pipe(v.number(), v.integer(), v.minValue(min), v.maxValue(max));
const level = whole(0, CONFIG.EMOTION_MAX);
export const Emotion = v.strictObject({
    joy: level,
    sadness: level,
    surprise: level,
    calm: level,
});

const Graded = v.pipe(v.string(), v.minLength(1), v.maxLength(SERVER.GRADE.maxChars));
export const EvalBody = v.variant("kind", [
    v.object({ kind: v.literal("grade"), rubric: Graded, output: Graded }),
    v.object({ kind: v.literal("pick"), set: v.picklist(SETS) }),
]);

export const RoundBody = v.object({
    text: v.nullish(v.string()),
    example_id: v.optional(v.unknown()),
    emotion: v.nullish(Emotion),
    media: v.nullish(v.picklist(MEDIA_FILTERS)),
    from: v.optional(whole(0, SETS.length - 1)),
    single: v.optional(v.unknown()),
    exclude: v.nullish(
        v.pipe(v.array(v.string()), v.maxLength(CONFIG.OPTIONS * (SETS.length - 1))),
    ),
});

export const Atypical = v.nullish(v.picklist(CONFIG.ATYPICAL));

const mask = whole(0, 2 ** Object.keys(ACTIVITY).length - 1);
export const Masks = v.strictTuple([mask, mask, mask, mask]);

export const ChoiceBody = v.object({
    asset_id: v.string(),
    from: v.optional(whole(...SIGN.years)),
    atypical: Atypical,
});
export const AnswerBody = v.object({ atypical: Atypical });
export const LifeBody = v.object({ token: v.optional(v.string()), atypical: Atypical });
export const ActivityBody = v.object({ masks: Masks });

export const Answer = v.object({
    status: v.string(),
    memes: v.record(v.string(), v.object({ meme: v.string(), caption: v.string() })),
});

export const pickIds = (known: Set<string>, count: number) =>
    v.pipe(
        v.array(v.string()),
        v.length(count),
        v.check((ids) => ids.every((id) => known.has(id)) && new Set(ids).size === ids.length),
    );

const id = v.pipe(v.number(), v.safeInteger());
const choice = whole(0, CONFIG.OPTIONS - 1);
const start = whole(...SIGN.years);
const name = v.pipe(
    v.string(),
    v.maxLength(SERVER.SIGN.name.max),
    v.regex(new RegExp(SERVER.SIGN.name.pattern)),
);

const drawable = (svg: string) =>
    /\sxmlns=(["'])http:\/\/www\.w3\.org\/2000\/svg\1/.test(/<svg[^>]*/.exec(svg)?.[0] ?? "") &&
    (svg.match(/<\/?[^\s/>]*/g) ?? []).every((tag) =>
        (SERVER.SIGN.elements as readonly string[]).includes(tag.replace(/^<\/?/, "")),
    );

export const PlayBody = v.object({
    user: v.pipe(
        v.string(),
        v.trim(),
        v.minLength(1),
        v.maxLength(SERVER.SIGN.user.max),
        v.regex(new RegExp(`^(?:${SERVER.SIGN.user.pattern})$`, "u")),
    ),
});

export const LikeBody = v.object({
    sign: id,
    token: v.optional(v.string()),
    ai: v.optional(v.object({ pick: choice, from: start })),
});

export const SignBody = v.object({
    picture: v.pipe(
        v.string(),
        v.maxLength(SERVER.SIGN.pictureMax),
        v.regex(/^[ -~\n]*$/),
        v.regex(/\S/),
    ),
    names: v.strictTuple([name, name, name, name]),
    width: whole(1, SIGN.years[1] - SIGN.years[0] + 1),
    year: whole(...SIGN.made),
    played: v.pipe(v.array(name), v.maxLength(SIGN.played)),
});

export const MadeSign = v.pipe(
    v.object({
        id,
        from: whole(...SIGN.made),
        to: whole(...SIGN.made),
        text: v.pipe(
            v.strictTuple([
                name,
                name,
                name,
                name,
                v.pipe(v.string(), v.nonEmpty(), v.maxLength(SERVER.SIGN.noteMax)),
            ]),
            v.check((t) => new Set(t.slice(0, CONFIG.OPTIONS)).size === CONFIG.OPTIONS),
        ),
        svg: v.pipe(v.string(), v.maxLength(SERVER.SIGN.svgMax), v.check(drawable)),
    }),
    v.check((s) => s.from <= s.to),
);

export const SignAnswer = v.pipe(
    v.string(),
    v.parseJson(),
    v.object({
        guess: v.object({ name: choice, from: start }),
        next: v.object({
            name: v.string(),
            wrong1: v.string(),
            wrong2: v.string(),
            wrong3: v.string(),
            from: v.number(),
            to: v.number(),
            note: v.string(),
            svg: v.string(),
        }),
    }),
);

const at = v.pipe(v.number(), v.safeInteger(), v.minValue(0));
const media = v.picklist(MEDIA_FILTERS);
const label = v.pipe(v.string(), v.maxLength(SERVER.SIGN.name.max));
const Logged = v.variant("what", [
    v.object({
        at,
        what: v.literal("search"),
        media,
        from: v.picklist(["text", "mood", "example"]),
    }),
    v.object({
        at,
        what: v.literal("pick"),
        media,
        set: v.picklist(SETS),
        same: v.nullable(v.boolean()),
    }),
    v.object({ at, what: v.picklist(CLICKS), media }),
    v.object({
        at,
        what: v.literal("game"),
        name: label,
        from: id,
        to: id,
        hit: v.boolean(),
        off: id,
    }),
    v.object({ at, what: v.literal("like"), name: label }),
    v.object({ at, what: v.literal("convert"), kind: v.picklist(["image", "gif", "video"]) }),
    v.object({ at, what: v.literal("life"), name: label, day: id }),
]);

export const Profile = v.object({
    user: v.union([v.literal(""), PlayBody.entries.user]),
    answer: v.nullable(v.picklist(CONFIG.ATYPICAL)),
    changed: at,
    answered: v.optional(at),
    log: v.pipe(v.array(Logged), v.maxLength(HISTORY_MAX)),
});

export const AccountBody = v.union([
    v.strictObject({
        token: v.pipe(v.string(), v.maxLength(SERVER.BODY_MAX)),
        nonce: v.pipe(v.string(), v.maxLength(100)),
        profile: Profile,
    }),
    v.strictObject({ profile: Profile, leave: v.optional(v.literal(true)) }),
    v.strictObject({ remove: v.literal(true) }),
]);
