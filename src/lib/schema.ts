import * as v from "valibot";
import { ACTIVITY, CONFIG, EMOTIONS, MEDIA_FILTERS, PICKS, SERVER, SETS } from "./config.ts";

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

const level = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(CONFIG.EMOTION_MAX));
export const Emotion = v.strictObject({
    joy: level,
    sadness: level,
    surprise: level,
    calm: level,
});

const Graded = v.pipe(v.string(), v.minLength(1), v.maxLength(SERVER.GRADE.maxChars));
export const EvalBody = v.variant("kind", [
    v.object({ kind: v.literal("grade"), rubric: Graded, output: Graded }),
    v.object({
        kind: v.picklist(["pick", "caption"]),
        effort: v.picklist(["low", "medium"]),
        asset_id: v.optional(v.string()),
        set_type: v.optional(v.picklist(SETS)),
    }),
]);

export const RoundBody = v.object({
    text: v.nullish(v.string()),
    example_id: v.optional(v.unknown()),
    emotion: v.nullish(Emotion),
    media: v.nullish(v.picklist(MEDIA_FILTERS)),
    from: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(SETS.length - 1))),
    single: v.optional(v.unknown()),
    exclude: v.nullish(
        v.pipe(
            v.array(v.string()),
            v.maxLength(Math.max(...Object.values(PICKS)) * (SETS.length - 1)),
        ),
    ),
});

export const Atypical = v.nullish(v.picklist(CONFIG.ATYPICAL));

const mask = v.pipe(
    v.number(),
    v.integer(),
    v.minValue(0),
    v.maxValue(2 ** Object.keys(ACTIVITY).length - 1),
);
export const Masks = v.strictTuple([mask, mask, mask, mask]);

export const ChoiceBody = v.object({ asset_id: v.string(), atypical: Atypical });
export const AnswerBody = v.object({ atypical: Atypical });
export const CaptionBody = v.object({
    asset_id: v.string(),
    text: v.optional(v.unknown()),
    emotion: v.optional(v.unknown()),
});
export const ActivityBody = v.object({ masks: Masks });

export const PickSet = v.object({
    pick: v.string(),
    second: v.string(),
    third: v.string(),
    fourth: v.string(),
});

const Captioned = v.object({ meme: v.string(), caption: v.string() });
export const CaptionSet = v.object({
    pick: Captioned,
    second: Captioned,
    third: Captioned,
    fourth: Captioned,
    fifth: Captioned,
    sixth: Captioned,
});

export const pickIds = (known: Set<string>, count: number) =>
    v.pipe(
        v.array(v.string()),
        v.length(count),
        v.check((ids) => ids.every((id) => known.has(id)) && new Set(ids).size === ids.length),
    );
