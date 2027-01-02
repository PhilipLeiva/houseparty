# Listener analytics: plan

Status: the record of shows and tracks (#188), of their audience (#189) and the creator's numbers and report (#195) are built, the rest is planned. Written 2026-12-25. Backlog items #188 to #196 track the work.

**Built in #188** (`server/shows.ts`, tests `tests/shows.test.ts`): one file per show with its name, playlist, start, end and why, and each track heard with title, artist, album, label, time, length, seconds on air, why it ended (`finished`, `skipped`, `jumped`, `failed`, `show-ended`) and whether a listener asked for it. No ISRC yet: the tag reader does not give it. A show in which nothing was heard leaves no file. There is no switch to turn it off until #190.

**Built in #189** (`server/audience.ts`, tests `tests/audience.test.ts` and, over the real addresses, `tests/audience-live.test.ts`). `shows.ts` owns the file and passes on what happens; `audience.ts` keeps who is who in memory and works the numbers out anew from the stretches of listening at each save, so a reconnect or a wish to be left out corrects earlier tracks too. What was settled while building, where the plan was open or differs:

- **Listening is measured by data taken** (bytes written to the connection, looked at every 250 ms), not by open connections. A phone out of reach stops counting when it stops taking. A gap of up to 10 s is bridged, a longer one is kept in the session's `away` and is not listening time.
- **Per track:** `start + joined - left` is always the number there at the end plus those the app cut off. Whoever connects in the first 10 s of a show was there at its start: they were waiting for it. Somebody who joins and leaves within one track counts in both.
- **Cut off is not leaving:** Stop, New link, a lost stream and a restart mark the session `cut`. It counts as neither stayed nor left, unless the listener is back within 2 minutes.
- **A restart does not count people twice**, as the plan had accepted. Nothing on disk says who they were, so whoever connects in the 2 minutes after it is taken for one of those who were there. A newcomer in that time takes the number of somebody who did not come back.
- **Other players** are in `others` and `otherSeconds` and have sessions with `page: false`. They are in no number per track, nor in the peak. Each of their connections counts as one.
- **Turned away** counts pages only: another player that tries again cannot be told from a new one.
- **Likes** count for the last play of the file in the show, or the next one if it has not been on yet.
- **Returning** travels on the address of the audio (`b=1`), not with `.events`, so that a page left open over two shows says it right.
- **Left out:** the page sends `out=1` with both, and the server also takes the browser's `Sec-GPC` header for it. Changing the switch opens the event channel anew: the browser reconnects by itself with the address it first had, which would bring the old choice back. All that is known of the listener in this show goes, also likes, messages and requests from the counts. The live number of listeners still includes them, and the page says what the host sees. Shows that are over cannot be changed, as nothing says who was who.
- **Parts of a day-long show** number their listeners anew, in random order.
- **Limits:** 1000 people a show (the first 1000 count), 1000 visits remembered. A full day with 25 places taken by somebody new every half hour stays under 300 KB and takes some 30 ms to work out.
- `sessions` go 30 days after the show, at the start of the app and once a day. Backups made before then still have them, which the page says.

**The notice and the switch are hidden** on the listener page since 2027-01-01, by the owner's decision, for now. The code is complete and tested: take `hidden` off `#record` in `server/listener-page.ts` to show them. Until then shows are recorded without listeners being told, and they cannot choose to be left out; a browser that sends Global Privacy Control still is. Settle this before the app goes to others (#86): what hosts in the EU must tell listeners is a question for #118.

There is no screen for any of it until #190, and no switch for the host to turn recording off.

**Built in #195.** `scripts/github-numbers.mjs` writes stars, clones, cloners, visitors and outside issues per week into the log in [MARKET.md](MARKET.md), run weekly by `scripts/schedule-github-numbers.ps1` (log: `github-numbers.log`). It runs on the owner's PC because the traffic numbers need push access, which the token of a GitHub workflow does not have. A week that GitHub only has part of is marked, and never replaces a fuller row. **Copy a report** is in Settings: `GET /api/report` (`server/report.ts`, signed in only) gives version, plugins, library size in ranges, and for the last 30 days shows, hours and tracks in ranges, shows that ended badly and stream trouble by kind. For that, a show's file now has `trouble`: `[{at, kind}]`, at most 200. Since #189 it also gives the largest number of listeners in a show and how many were turned away, in ranges. Tests: `tests/report.test.ts`, `tests/github-numbers.test.ts`, `tests/report-ui.test.tsx`.

Three people need different answers, and each gets them in a different place:

| Who | The question | Where the data lives |
|---|---|---|
| **Host**, who runs the show | Did people come, stay and like it? What do I play next time? | The host's own container |
| **Listener** ("user"), who has the link | What was that song? What have I heard? What does the host see about me? | The listener's own device |
| **Creator**, who makes HouseParty | Is it used, does the radio hold up, what should be built next? | GitHub's numbers, and reports a host chooses to send |

No data moves from one to the next by itself. That keeps "No accounts and no telemetry" (README) true.

## What exists today

| Data | Today | Gap |
|---|---|---|
| Listeners now | A count of audio connections, per quality level | No history; gone when the show ends |
| People | Open pages with a nickname or as guests, in memory | Not tied to audio: the audio request carries no key |
| Tracks played | The last 10, in memory | No lasting record, no reason why a track ended |
| Likes | `ratings.json`, per file, by hashed listener key | Totals only; not tied to a show |
| Requests, chat, reactions | In memory | No totals per show |
| Stream trouble | The last 5 problems of the show, in memory | Gone with the show; nothing from the listener's side |
| People turned away | Refused at 25 listeners with "The stream is full" | The host is never told |
| Demand for the app | A weekly log in [MARKET.md](MARKET.md), with no rows yet | GitHub keeps clone numbers for 14 days only |

None of this can be reconstructed later. So **recording comes first and screens second**.

## Rules

1. **Record shows, not people.** A listener gets a random number that is good for one show. Two shows cannot be joined to follow one person.
2. **Never recorded:** nicknames, chat text, request text, IP addresses, browser strings, location, listener keys.
3. **Do not call it anonymous.** In a group of six friends the host can often tell who left. The listener page has a text that says plainly what the host sees; the owner has it hidden since 2027-01-01 (see "Built in #189").
4. **Counts, not percentages, below 10 listeners.** "2 of 3 left" is a fact; "67% drop-off" is noise.
5. **Nothing changes by itself.** Numbers never reorder a playlist or skip a track, as with likes today.
6. **Statistics never touch the music.** A failure to record is logged and ignored, and nothing is written to disk in the audio path.
7. **Host only.** The listener port gets no new way to read any of it.

## Definitions

Use these words the same way in code, screens and exports.

| Term | Meaning |
|---|---|
| **Show** | From Go live to Stop. A restart that resumes within 10 minutes is the same show. One that runs past 24 hours is split into parts, so an all-day radio still gives readable reports. |
| **Listener** | One person in one show: all audio connections whose pages share a key. Two tabs are one listener. |
| **Session** | A stretch of listening. A gap under 2 minutes is a reconnect, not a departure. Under 10 seconds in total is not counted. |
| **Other player** | A connection without a page (VLC, the audio link). Counted apart, because its reconnects cannot be joined. |
| **Listening time** | Seconds with audio connected. Whether the sound was muted is not known, and not asked. |
| **Stayed / left** | Listening when the track was first heard, and still listening / gone at its end. Stopping the show is not leaving. |
| **Turned away** | People refused because the stream was full, each counted once per show. |

## What each one gets

### Host

**Now**

- **During a show:** the audience over the last hour as a small line on the On air card, and a notice when somebody was turned away.
- **After a show:** length, listeners, peak, average listening time, and an audience curve with the tracks under it. Per track: who was there at the start, stayed, joined, left, likes, and whether it was a request, skipped or failed. Also trouble during the show.
- **Across shows:** which day and hour draws people, new and returning listeners, tracks that people stay for or leave, and tracks played too often.
- **Control:** export to CSV, delete a show, delete everything, turn recording off.

**Later**

- A play log for licence reports. Album, label and ISRC are saved from the first day where the tags have them, because files get renamed and deleted.
- Playlist suggestions the host can accept or ignore.
- Comparing stations, if there is ever more than one.

### Listener

**Now**

- **"What the host sees"** in the settings panel, in plain words, with a switch to be left out.
- **"Your listening"**, kept on the device: songs heard with the time, their own likes, total time, most-heard artists. Export and delete.

**Later**

- A recap card after a show or a year, made on the device.
- Sending plays to ListenBrainz, opt-in. It needs a change to the page's security policy (`connect-src`) and a token kept on the device.

### Creator

**Now**

- **GitHub's numbers, saved weekly:** stars, clones, visitors, outside issues.
- **"Copy a report"** in Settings: version, plugins, size of the library and audience in ranges, stream trouble by type. The host reads it, then pastes it into an issue. The app sends nothing.

**Later, only by decision**

- An opt-in weekly ping (#196). It is the only way to count active installs, which [MARKET.md](MARKET.md) names as the least certain number. It also ends the "no telemetry" claim in its present form, so it waits for #86, #89 and #118. If there is a paid licence, its check may answer the question without any ping.

## Design

### Storage: one JSON file per show

`DATA_DIR/shows/<start>-<random>.json`, written whole with `saveJson`, every 30 seconds while on air and at the end.

| Option | Verdict |
|---|---|
| **One JSON file per show** | **Recommended.** Same pattern as every other data file. Both backups include it as they are. Deleting a show is deleting a file. |
| SQLite (`node:sqlite`, loads in the current image) | Better for queries, but both backups copy and compare live files, so they would need a snapshot step first. Move to it if the list of shows takes over 300 ms to load, or the limit of 25 listeners is raised a lot. |
| One growing log file | Deleting one show means rewriting it all. |
| An outside service (Plausible, Matomo, PostHog) | A second system to run, made for page views, and it would put a third party between host and friends. |

With at most 25 listeners a file should stay in the tens of kilobytes. Measure this in #188.

```jsonc
{
  "v": 1,
  "id": "20261225-200000-a1b2c3",
  "name": "Friday night", "playlistId": "...",
  "startedAt": 0, "endedAt": 0,
  "end": "stopped",            // stopped | replaced | failed | interrupted | split
  "tracks": [{
    "item": "Artist - Title.mp3", // host only, joins to library.json and ratings.json
    "title": "", "artist": "", "album": "", "label": "", "isrc": "", // as they were when played
    "at": 0, "length": 0, "heard": 0,
    "end": "finished",         // finished | skipped | jumped | failed | show-ended
    "request": false,
    "start": 0, "stayed": 0, "joined": 0, "left": 0, "peak": 0, // missing before #189 and for a file without sound
    "seconds": 0,              // listening time of everybody together
    "up": 0, "down": 0         // choices made during this show
  }],
  "sessions": [{ "who": 1, "from": 0, "to": 0, "levels": [128], "page": true, "returning": false,
    "away": [[0, 0]], "cut": true, "open": true }], // the last three only where they apply
  "totals": { "listeners": 0, "peak": 0, "seconds": 0, "requests": 0, "messages": 0, "reactions": 0, "turnedAway": 0, "others": 0, "otherSeconds": 0 },
  "trouble": [{ "at": 0, "kind": "encoder-lost" }],
  "quality": { "starts": 0, "startMs": [], "stops": 0, "dropped": 0 }
}
```

`sessions` is deleted 30 days after the show. The totals and the numbers per track stay until the host deletes them.

### Where it hooks in

A new `server/shows.ts` owns the files. `server/stream.ts` and `server/party.ts` tell it what happened; it never calls back.

| Event | Place |
|---|---|
| Show starts, stops, resumes, is suspended | `start`, `stop`, `resume`, `suspend` in `stream.ts`. `onair.json` gets the show's id, so a resumed show goes on in its file. `createShowFile.read` lists its fields one by one: add it there too. |
| Track is heard | The 250 ms beat (`lookAfter`), when `onAir` changes, above the early return for a lost encoder |
| Track ends, and why | `remember`, `skip`, `jump`, `next` |
| Audio opens and closes | `listeners.set` and the `close` handler in `listen` |
| Turned away | The "The stream is full" refusal in `listen` |
| Likes, requests, chat, reactions | `rate`, `ask`, `talk`, `react` in `party.ts`: counts only |

### Tying audio to a listener

The page's key goes only to `.events` and `.say`; the audio address has none. Do not add the key to it: the address can be copied and shared, and the key lets its holder speak as that person.

Instead the page makes a **visit number** on each load, and sends it with `.events` (beside the key) and on the audio address (`?r=...&v=<visit>`). The server matches the two in memory. In the file the listener is only `who: 1, 2, 3`, counted anew for each show.

After a restart in mid-show the match is lost. Keeping keys on disk is not an option; see "Built in #189" for what is done instead.

**New or returning** is worked out on the device, from whether it has listened before, and sent as yes or no. The server cannot link two shows and does not need to.

### Traps to know before building

- **Sent is not heard.** Files are sent about 8 seconds ahead. Audience per track must follow `onAir`, or people who leave at the end of one song are charged to the next.
- **Do not use `tellWhenHeard` for the record.** Its timer is set once. If the encoder restarts, `startedAt` moves later, the timer fires early, finds another track on air and never tries again.
- **Departures are noticed late.** A phone that loses its signal is dropped after 60 seconds (`GONE`). Store the time of the last data taken, not the time of the close.
- **A change of quality, a network change and a stall each open a new connection.** Without the 2-minute rule one listener on a train looks like ten.
- **`newLink` and `stop` close everybody.** Neither is people leaving.
- **Safari may delete a site's stored data after about a week without a visit.** On iPhones "returning" is then too low and "Your listening" can vanish; adding the page to the Home Screen should avoid it. Check on a real phone, and say so on the page.
- **Without `DATA_DIR`** there are no files: keep the current show in memory and hide the list.

### Playback quality, from the page

The page already counts stalls, retries and level changes, for choosing the quality. It sends sums once a minute through `.say` with a new `type: "quality"`: time to first sound, stops, drops in level. Size, range and rate are checked like everything else a listener sends, and it is never shown as a fact about one person.

### API

Signed in only.

| Call | Does |
|---|---|
| `GET /api/shows` | List with totals, newest first |
| `GET /api/shows/<id>` | One show |
| `GET /api/shows/<id>.csv`, `GET /api/shows.csv` | Tracks of one show, or one row per show. Cells starting with `=`, `+`, `-` or `@` are escaped: titles come from files and could be read as formulas. |
| `DELETE /api/shows/<id>`, `DELETE /api/shows` | One, or all |

### Screens

- **Party tab, On air card:** the audience line and the notice about people turned away.
- **Party tab, "Past shows" card** below the listeners: the last 5, then all. A row opens the report.
- **Settings, HouseParty:** keep statistics (on or off), delete all, copy a report.
- **Listener page, settings panel:** "What the host sees" and "Your listening". The panel now says "These are kept on this device only"; the switch to be left out has to reach the server, so that line must move to the parts it is still true for.

Charts are drawn as SVG by hand, with no library, and each has the same numbers as a table.

## Order of work

| # | Step | Size | Model | Needs |
|---|---|---|---|---|
| 188 | Record each show and its tracks | M | sonnet | |
| 189 | Record the audience, with the notice and the switch on the listener page | L | opus | 188 |
| 190 | Past shows and the show report, with delete and CSV | L | sonnet | 188, 189 |
| 191 | On air: audience line and people turned away | S | sonnet | 189 |
| 192 | Playback quality from the page | M | sonnet | 189 |
| 193 | Listener page: "Your listening" on the device | M | sonnet | |
| 194 | Across shows: best times, returning listeners, tracks | M | sonnet | 190, and about 10 recorded shows |
| 195 | Creator: weekly GitHub numbers, and "Copy a report" | M | sonnet | report: 188 |
| 196 | Creator: decide on an opt-in ping | S | opus | 86, 89, 118 |

**First:** 188 and 189 together, since every show before them is lost, and the GitHub half of 195, since those numbers expire after 14 days. **Then** 190 and 191. The rest can wait for real use.

189 was not to be split, so that nothing is recorded before the page says so. The notice was built with it and then hidden by the owner; see "Built in #189".

This does not change what comes before launch: #118 and #86 stay ahead of 190 and later.

### Done means

- **188:** a show with a finished, a skipped, a jumped and a broken file gives the right reasons. A restart in mid-show continues the same file. A full or read-only disk does not interrupt the music (`scripts/check-stream.mjs`).
- **189:** a reconnect, a change of quality and two tabs each give one listener. Stop and New link give no departures. A test searches the written files for keys, visit numbers, nicknames and addresses, and finds none. The switch leaves a listener out of the file.
- **190:** the report is right for a show with no listeners, one listener and 25, at 375 px and wide, and with long and right-to-left titles.
- **193:** nothing of it appears in any request the page makes.

## Decisions needed

Building starts with the recommended answer unless the owner says otherwise.

| Decision | Recommended | Why |
|---|---|---|
| Recording on or off at first | **On**, with the notice on the listener page | It stays on the host's machine, and a show that was not recorded is lost |
| Listener left out when they do nothing | **Counted**; left out if the browser sends Global Privacy Control | A count that needs opting in is mostly empty |
| How long details are kept | **30 days** for sessions, totals until deleted | Enough to look back on a show without building up a history of people |
| A ping to the creator | **Not now** | "No telemetry" is a selling point, and there are no known outside users to count |

To add to the questions for a lawyer (#118): what a host must tell listeners in the EU, and which fields a licence report needs. The play log fields above are a guess until then.

## Left out on purpose

- Profiles or rankings of named listeners.
- Location, device model and browser version.
- Following a listener from one show to the next.
- Scores such as "engagement": they hide which number moved.
