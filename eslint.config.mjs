import js from "@eslint/js";
import astro from "eslint-plugin-astro";
import globals from "globals";
import tseslint from "typescript-eslint";

export default [
    {
        ignores: [
            ".astro/**",
            ".claude/worktrees/**",
            ".wrangler/**",
            "dist/**",
            "worker-configuration.d.ts",
        ],
    },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    ...astro.configs.recommended,
    ...astro.configs["jsx-a11y-recommended"],
    {
        files: ["**/*.mjs"],
        languageOptions: { globals: globals.node },
    },
    {
        files: ["extension/**/*.js"],
        languageOptions: { globals: globals.browser },
    },
    {
        files: ["src/components/**/*.ts"],
        rules: {
            "max-lines-per-function": [
                "error",
                { max: 60, skipBlankLines: true, skipComments: true },
            ],
            "@typescript-eslint/no-non-null-assertion": "error",
        },
    },
    {
        files: ["src/components/Flow.astro"],
        rules: {
            "astro/jsx-a11y/no-autofocus": "off",
        },
    },
    {
        files: ["src/components/FlowResults.astro", "src/components/Tile.astro"],
        rules: {
            "astro/jsx-a11y/anchor-is-valid": [
                "error",
                { aspects: ["invalidHref", "preferButton"] },
            ],
        },
    },
];
