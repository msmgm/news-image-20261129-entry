# make.fun Competition Entry: news-image-20261129

[![make.fun · news-image-20261129](https://make.fun/badge/news-image-20261129.svg)](https://make.fun/bounty/news-image-20261129?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261129)
[![rank](https://make.fun/badge/news-image-20261129/msmgm/news-image-20261129-entry/rank.svg)](https://make.fun/bounty/news-image-20261129/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261129)
[![reward](https://make.fun/badge/news-image-20261129/msmgm/news-image-20261129-entry/reward.svg)](https://make.fun/bounty/news-image-20261129?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261129)

## Overview

This entry features a one-day world-news front page for 29 November 2026 (`entry.png`), supported by a deterministic Node 22 TypeScript program validating the entry image.

## How to Run

```bash
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Execution and Validation

To run the entry validator, specify the `MAKEFUN_OUTPUT_DIR` environment variable (e.g., `MAKEFUN_OUTPUT_DIR=out node main.ts`).

To run the tests (`test_main.ts`), use a scratch copy only — never run tests inside the repo directory itself, because `test_main.ts` deletes `entry.png`.

## Documentation

- [NEWS.md](./NEWS.md): News editorial content for the front page.
- [IMAGE.md](./IMAGE.md): Technical and visual specifications for the image.
- [LICENSE](./LICENSE): Project licensing terms.
- [entry.png](./entry.png): The final verified news image entry.

---
Built for make.fun — https://make.fun/r/535qbat7
