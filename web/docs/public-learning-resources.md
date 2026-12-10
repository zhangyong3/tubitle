# Public YouTube English learning resources

The English and Chinese resource library starts at `/learn-english-with-youtube` and `/zh/learn-english-with-youtube`. Editors work in **Admin → Content → Resources**. Public records live in `public_learning_resource`. The catalog has no dependency on user learning records or extension sync.

## Local initialization

The application uses Cloudflare D1 in production and SQLite locally. The catalog supports SQLite-family databases, including D1. For an existing local D1 database with the app’s RBAC tables initialized, run these from `web`:

```sh
pnpm exec wrangler d1 execute DB --local --file migrations/sqlite/20261209_public_learning_resources.sql
node --import tsx scripts/seed-resources.ts > /tmp/tubitle-resource-seed.sql
pnpm exec wrangler d1 execute DB --local --file /tmp/tubitle-resource-seed.sql
```

Use the same local Wrangler configuration and persistence path as the application. For the default existing SQLite development database, run the following from `web`. If the development server uses a custom `DATABASE_URL`, use that local SQLite file in place of `data/local.db`.

```sh
node --import tsx scripts/seed-resources.ts > /tmp/tubitle-resource-seed.sql &&
  sqlite3 -bail -cmd '.timeout 5000' data/local.db \
    'PRAGMA foreign_keys = ON;' \
    'BEGIN IMMEDIATE;' \
    '.read migrations/sqlite/20261209_public_learning_resources.sql' \
    '.read /tmp/tubitle-resource-seed.sql' \
    'COMMIT;'
```

On a fresh SQLite database, `pnpm db:push` creates the table and the standard RBAC initialization seeds its grants. The migration also grants these permissions to the existing `admin` role. A production release needs the reviewed migration before enabling the new routes. The seed inserts 22 channels and 38 videos by immutable YouTube ID, and rerunning it preserves existing records, including removals.

## Editing and review

- `admin.resources.read` opens the management list. `write` allows draft creation, edits and batch import. `publish` allows review and edits that affect published content. `delete` allows removal and restoration. All require `admin.access`.
- Publish after confirming the creator’s identity, public watch or channel link, accurate attribution, original description and practice guidance. Record the source URL and the day it was checked. Add a CEFR recommendation or accent when the lesson supports it. Video publication requires a published parent channel. Removing or unpublishing a channel hides its videos until the channel is published again.
- Batch import accepts up to 100 JSON records. See [the seed file](../seeds/english-youtube.json) for the shape. A channel uses its canonical `UC…` ID. A video uses its 11-character ID and the parent `channelId`. The last occurrence of a repeated ID wins within a batch. Select **Update matching drafts** to update mutable fields. Published and removed rows are skipped. Once set, the slug belongs to that record. Conflicting slugs and missing parent channels fail the batch together.
- Removing a record retains its ID so a repeated import or seed cannot add it back. Restoring requires a new review before it appears publicly.

## Sources and search indexing

The initial editorial check on 2026-12-09 used the creators’ public YouTube channel and watch pages, supplemented by official resources such as [VOA Let’s Learn English](https://learningenglish.voanews.com/p/5644.html), [British Council LearnEnglish](https://www.britishcouncil.org/english/learn-online/resources-apps), [Rachel’s English](https://rachelsenglish.com/practice-flap-t/) and [TED-Ed](https://ed.ted.com/lessons/how-playing-an-instrument-benefits-your-brain-anita-collins). Each row includes its primary evidence link and date. The review did not check playback in every region, caption tracks, embed eligibility or statistics. CEFR levels are editorial recommendations.

The optional read-only check uses YouTube’s official [channels.list](https://developers.google.com/youtube/v3/docs/channels/list) and [videos.list](https://developers.google.com/youtube/data/reference/rest/v3/videos/list) methods. Set `YOUTUBE_DATA_API_KEY` in the shell and run `node --import tsx scripts/check-resource-youtube.ts`. It checks public visibility and video ownership against the seed and flags exceptions for review. The initial seed was checked through public sources because an API key was unavailable. The checker stores no response payloads. If API metadata is later persisted, follow the applicable refresh and deletion rules in the [YouTube API Developer Policies](https://developers.google.com/youtube/terms/developer-policies).

Tubitle serves original descriptions and exercises, and opens playback on YouTube. The catalog does not embed players, copy full transcripts, acquire media or store subscriber and view metrics. Public canonical URLs cover the hub, channel list, video list and substantive channel details. English and Chinese channel pages qualify independently based on their localized editorial copy. Empty inventories, queried URLs and thin details carry `noindex, follow`. The sitemap publishes clean URLs with their available language alternates.

## Checks

Run `node --import tsx --test tests/resources.test.ts` for migration, repeated seed, permissions, review, filtering and import behavior. Run `pnpm build` for the production bundle.
