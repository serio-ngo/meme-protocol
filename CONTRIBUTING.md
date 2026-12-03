# Repository checks

| Checklist                                                                                                               | Where it runs             |
| ----------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| [ ] Use Node 24 from `.nvmrc` and install the pinned lockfile with `npm ci`.                                            | Lifecycle and site CI     |
| [ ] Pass Prettier, ESLint with Astro accessibility rules, and English and Polish spelling.                              | `npm run gates`           |
| [ ] Pass Astro and Worker type checks and Knip's unused code and dependency checks.                                     | `npm run gates`           |
| [ ] Build the Worker, meet the compressed 6 kB JavaScript and 8 kB CSS budgets, and pass Wrangler's deployment dry run. | `npm run gates`           |
| [ ] Pass npm audit for high and critical findings and Google's OSV review for newly introduced advisories.              | Lifecycle and Security CI |
| [ ] Pass the four existing API tests.                                                                                   | Lifecycle CI              |
| [ ] Pass Lighthouse on all four pages and Lychee's same-origin link and anchor checks.                                  | Site quality CI           |
| [ ] Pass actionlint, Gitleaks and CodeQL's workflow and JavaScript/TypeScript scans.                                    | Security CI               |
| [ ] Review the grouped npm and GitHub Actions updates opened by Dependabot.                                             | Weekly after merge        |
| [ ] Review the pull request and verify the lifecycle report and checks for its latest commit.                           | Pull request              |

Run `npm run check` for the local gates and unit tests. For changes to the composer or results, exercise a round with the local fixtures at 320 CSS pixels. Add acceptance tests through the approved lifecycle spec so the test lock can map them.

The composer allows autofocus on its direct mode routes. Its hidden download link receives a URL before it becomes available. The Astro lint configuration accounts for these two behaviours.
