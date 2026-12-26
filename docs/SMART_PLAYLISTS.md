# Smart playlists: plan

Status: #207 to #209 built, the rest planned. The plugin has its rules and nothing to use yet: Settings and Help say so. Written 2026-12-25. Backlog items #207 to #212 track the work.

A smart playlist is a playlist that fills itself from rules, such as "genre is Jazz, added in the last 30 days, newest first, at most 50". It is a plugin, `smart-playlists`, left out unless asked for, like the download plugin ([ARCHITECTURE.md](ARCHITECTURE.md#plugins)).

## The main decision

**The plugin keeps the rules and writes the result into an ordinary playlist.**

- Go live, planned start, the show on air, export and backup already work with ordinary playlists, so they need no change. A show on air follows the edits.
- Without the plugin, the playlists stay as they were last filled and can be edited by hand. The rules wait in their own file for the plugin to return.

Rejected: a new kind of playlist that is worked out each time it is read. Every place that reads playlists would have to know about it, and the app would depend on the plugin.

## What the user sees

In the **Playlists** section of the Party tab, next to **Create playlist**:

- **New smart playlist** opens a form: name, music / videos / both (music at first), match all or any, the rules, order, and the most files to take (100 at first, up to 1000). Under it, live: "42 files match" and the first ten.
- A smart playlist's row has a mark and its rules in one line ("Jazz, last 30 days"). It plays, goes live, exports, renames and deletes as usual.
- Opened, it has **Edit rules** in place of Add tracks, and no reordering or removing, because the next refill would undo both.
- **Turn into an ordinary playlist** keeps the files and drops the rules.
- The Library's playlist buttons under a file leave smart playlists out.

No tab of its own: a fourth main tab is tight on a phone, and people look for playlists where the playlists are. Settings gets a short page (progress of reading tags, Read again), Help a page with examples. Without the container the plugin offers nothing but its help page: the browser alone cannot read the library's tags.

## Rules in the first version

| Kind | Fields | Comparisons |
|---|---|---|
| Text | title, artist, album, album artist, genre, composer, label, grouping, comment, folder, channel, site, downloaded from playlist | is, is not, contains, does not contain, is empty, is not empty |
| Number | year, BPM, length | is, at least, at most, between, is empty |
| Date | added, put online, edited | in the last N days, not in the last N days, before, after, is empty |
| Playlist | an ordinary playlist | is in, is not in |

- **Order:** added, title, artist, album (then disc and track), year, length, or shuffled. A shuffle is worked out from a stored number, so it stays the same until **Shuffle again**.
- **Text** ignores case and accents. Several genres in one tag ("Jazz; Soul") count one by one.
- **What is not known** never matches a number or date comparison. It does match "is not" and "does not contain".
- **Added** is the download date, else the upload date, else the first time seen. Files from before the records (`before: true`) have no added date: `firstSeenAt` would make the whole old library look new.
- **Playlist** rules accept ordinary playlists only, so two smart ones cannot depend on each other. A rule whose playlist is deleted matches nothing, also "is not in": that would take the whole library.

**Settled while building the rules (#209), in `plugins/smart-playlists/lib/rules.ts`:**

- A definition is `{ rules, match, kind, order, desc, limit, seed }`; `parseDefinition` checks it, with at most 20 rules and 200 characters in a value. Without rules every file of the kind matches ("the 50 newest").
- `length` is in seconds. "before" and "after" compare whole days in UTC, and the day itself is neither.
- **Year** is the date tag, else the release day a site told. Never the day it was put online.
- **Order:** `desc` turns the main key only; unknown values stay last. Albums of the same name are kept apart by album artist, else folder, so that a compilation stays in track order.
- The summary leaves out order and limit.
- `select` takes only files **whose tags have been read**: an unread one would match every "is not". The server (#210) must not pass the others.

Left out for now: groups of rules inside rules, and likes, play counts and last played. Likes exist (`ratings.json`) but are not offered to plugins; plays are not recorded at all until #188. Both are #212.

## How it works

```
plugins/smart-playlists/
  lib/      rules: types, checking, matching, ordering, the one-line summary (pure; server and page)
  server/   index.ts, tag index, refill, addresses
  page/     index.tsx, rule form, settings and help pages
```

**Data in `DATA_DIR`**

- `smart-playlists.json`: per playlist id its rules, order, limit, and shuffle number. The name is only in `playlists.json`, so renaming works as today.
- `smart-index.json`: tags and length per file, with the size and modified time they were read at. It can be deleted and is made again.

**Tag index.** The server keeps no tags today: each question runs `ffprobe`. The plugin reads each file once, one at a time, at the low priority downloads use, and again only when its size or time changes. Until it has finished, the form says "Read 1,200 of 4,000 files" and smart playlists fill up as it goes. An unreadable file is noted and not tried again until it changes.

**Refill** happens two seconds after the last change to the library records, after a rule is saved, and every hour (dates move on, and files may be copied in by hand). It writes only when the list differs.

**Addresses:** `GET /api/smart-playlists` (rules, progress), `POST` with `save`, `preview`, `shuffle`, `release` (into an ordinary one) or `reread`. The server checks every rule. The page and the listener port get no other new way in.

## What the app has to offer first

| Where | Change |
|---|---|
| `Dockerfile`, `compose.yaml` | ✅ More than one plugin: `PLUGINS=download,smart-playlists` (#207). CI adds that combination once the plugin exists |
| `components/AddPlugins.tsx` | Lists the new plugin (#211). ✅ Its line to copy already keeps the plugins installed |
| `lib/pagePlugin.ts`, `App.tsx`, `Header.tsx` | ✅ `tab` is optional, with `Icon` beside it. The app opens on the first plugin **with a tab**, else on Library |
| `lib/pagePlugin.ts`, `PartyView`, `PlaylistSection` | A place for a plugin in the Playlists section: a button, and per playlist id a mark, a summary and an editor. It also gets a way to reload the list |
| `server/plugin.ts`: `library` | ✅ The records, and a call when they change (#208) |
| `server/plugin.ts`: `readTags` | ✅ Tags and length of a file, by its path in the library (#208) |
| `server/plugin.ts`: `playlists` | ✅ Read, create, and replace the files of one playlist, with the same checks as a save from the page (#208) |

All of it is general: the app never names smart playlists outside `AddPlugins`.

**Several plugins in one image (#207):** only `download` has programs, so the image asks whether it is in the list instead of having a stage for each combination ([ARCHITECTURE.md](ARCHITECTURE.md#plugins)). The new plugin needs nothing in the `Dockerfile`. #209 creates its folder, and `tests/plugins.test.ts` expects a server and a page part in every folder, so it has to add both, however small.

## Traps

1. **A show on air follows a refill.** A file that no longer matches leaves the list, also if a listener's request had queued it next. (Until #213 an approved request added a file to the playlist, which a refill would have had to keep. It now only queues a listed track, so a refill is a plain replacement.)
2. **`playlists.json` is refused as a whole** when it is over its limits (100 playlists, 1000 files each, a million characters in all). `playlists.create` and `replace` check first, leave the file alone and say why (#208); the row shows that.
3. **A playlist that cannot be read is not a deleted one.** Rules are dropped only when `playlists.json` was read and the id is not in it.
4. **Order of writing:** when creating, read and write both files without waiting in between, or the refill sees rules without a playlist and drops them.
5. **Nothing matches:** the playlist is emptied. A show on air goes on (as with a playlist emptied by hand), but a planned start then does not happen. The row says "Nothing matches".
6. **Tests compare plugin folders, ids and stages** (`tests/plugins.test.ts`), and some may expect every plugin to have a tab.

## Order of work

| # | Item | Size | Model | Done when |
|---|---|---|---|---|
| 207 ✅ | More than one plugin, and plugins without a tab | M | sonnet | All four combinations build, start and pass `check-containers.mjs`; today's app looks the same |
| 208 ✅ | What the app offers plugins: records, tags, playlists | M | sonnet | Contract tests, among them a list that does not fit and one that cannot be read |
| 209 ✅ | The rules: checking, matching, ordering, summary | M | sonnet | Tests for every comparison, unknown values, accents, several genres and a steady shuffle |
| 210 | The server part: tag index, refill, addresses | L | opus | Every trap above has a test; a show on air follows a refill |
| 211 | The page part: form, rows, settings, help | L | sonnet | Checked with real files at 320, 390, 768 and 1100 px, right-to-left and with long names |
| 212 | Later: likes, play counts, last played | M | sonnet | Needs #188 for plays |

#207, #208 and #209 do not depend on each other. #210 needs #208 and #209; #211 needs all before it. The first version is #207 to #211. #210 is for Opus because it overwrites the user's playlists by itself.

**Measure in #210:** how long the first read of the real library takes, and that a live show does not stutter meanwhile (`scripts/check-stream.mjs`).

**Update with the code:** ARCHITECTURE.md (Plugins, routes, data files), README, CHANGELOG, and the `.env` line in Settings.
