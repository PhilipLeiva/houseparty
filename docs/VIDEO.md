# Live video: plan

Status: the prototype (#229) passed on 2027-01-02, except for an iPhone, which was not at hand. The engine (#231) is in the app since the same day, off by default; the listen port serves its pieces (#234) and it goes on after a restart (#232), but no page shows them yet. Written 2026-12-30. Backlog items #229 to #242 track the work.

The live show sends sound only: a video in a playlist is heard, not seen. The goal is a show that can be **watched**, and that is as hard to break as the sound is today: after a restart it goes on in the same file at the same place, a part that fails is replaced while people keep watching, and nobody has to press play again. How the sound does this is in [STREAMING.md](STREAMING.md); its rules hold here too.

Videos in the Library already play and seek. What they lack is smaller and separate: see [The Library player](#the-library-player).

## Where we start

| Piece | Today | For video |
|---|---|---|
| Decoding a file (`play` in `server/stream.ts`) | One ffmpeg per file, `-vn`, raw sound into Node | Unchanged. The picture comes from a second ffmpeg |
| Speed (`server/pace.ts`) | By the wall clock, 8 s ahead | The same clock, not a second one |
| Sending | One long-running ffmpeg to Icecast, one connection per listener | Icecast cannot do this for iPhones. Short files over HTTP (HLS) |
| After a restart (`server/onair.ts`) | Playlist, file and place in `onair.json`, saved every 5 s | The same file, plus where the numbering of the pieces was |
| Listener page | `<audio>`, own reconnect logic, no libraries | Needs a video player beside it |

Measured 2026-12-30 with the ffmpeg of the image (5.1, has `libx264` and `aac`), on a 48-core computer, 60 s of a 1080p test picture:

| Work | Processor time for 60 s | Cores |
|---|---|---|
| Decode, scale to 720p, send as raw frames, encode 720p at 2.5 Mbit/s into 2 s pieces | 47 s | 0.8 |
| Decode and encode 720p and 360p in one ffmpeg | 57 s | 0.95 |

So about one core for two qualities, against 4% of one for the sound. (Hard pictures take twice that, see [the prototype](#the-prototype-229).) A test picture is not a film: #229 measures real files. The Library had two videos at the time, both AV1, which many devices cannot play: everything has to be encoded to H.264 anyway.

## The design

**The sound leads and the picture follows.** The path of the sound to Icecast is not touched. Video is a second branch beside it:

```
file ─ ffmpeg (sound) ─ crossfade ─ pacer ─┬─ encoder ─ Icecast ─ listeners        as today
                                           └─ same sound ─┐
file ─ ffmpeg (picture) ─ raw frames, when due ───────────┴─ video encoder ─ pieces of 2 s ─ viewers
```

1. **One clock.** Frame *n* is due when the sound sent has reached *n* / 30 s. The picture has no clock of its own, so it cannot drift from the sound.
2. **One long-running video encoder** for the whole show, as for the sound. Viewers see one endless stream, not a new one for every file. Crossfade works as it is; the picture changes in the middle of it.
3. **Always a frame.** Late or missing: the last one is repeated. A song without a picture shows its cover. This is what silence is for the sound.
4. **Pieces on disk, list by us.** ffmpeg writes pieces to `/data/live`; the server writes the playlist (`.m3u8`) itself, so that numbering goes on across encoders and restarts.
5. **Video may fail, the sound may not.** Separate processes, the video encoder at a lower priority. If video is given up, the page goes on with the sound.

### Options considered

| Option | Verdict |
|---|---|
| **HLS, second branch following the sound** | **Recommended.** Plays on iPhones without a library, passes any proxy, and pieces on disk outlive the app |
| One ffmpeg per file that makes the pieces ahead of time | Lighter, and the fallback if #229 fails. But every track change is a break in the stream, crossfade does not work, and it is a second idea of "what is on now" beside that of the sound |
| WebM through Icecast | Smallest change, but not for iPhones |
| WebRTC | Under a second of delay, which a show does not need. Another server, open UDP ports, and a restart cuts everybody off |
| Sound and picture from one ffmpeg | **A trap.** `loudnorm` holds back 3 s and crossfade up to 9 s of sound, so as many raw frames would pile up: at 41 MB a second, up to 500 MB. Two processes need no such store |

### The prototype (#229)

Run 2027-01-02 in a container of the app's own image (ffmpeg 5.1) with its own Icecast: one process that does the sound as `server/stream.ts` does and the picture as above. Test files with a white flash and a beep every 4 s, in the shapes that downloads have: H.264 at 30, 60, 29.97 and 23.976 frames, AV1, 10-bit HEVC (not HDR), portrait, 853 x 479, variable frame rate, sound that begins 0.6 s late, and a song with a cover. Plus the two videos in the Library. The code is not in the repository; it goes once the iPhone has been tried.

**The design holds. Build it as planned, with the changes below.**

| One hour, five players, an encoder killed, one frozen, an orderly restart and a crash | Measured | Target |
|---|---|---|
| Picture against sound: 454 flashes, all with their beep | within 53 ms, most within 25, no drift | 0.1 s |
| First picture after Watch | 0.2 to 0.4 s | 3 s |
| hls.js in Chrome and Firefox, 4 pages | one stop of 0.4 s at the start, none after | none |
| Chrome's own player | 4 stops, 0.7 to 2.5 s | none |
| Pieces missing, numbers going back | 0 | 0 |
| The sound (`check-stream`), 29 and 9 minutes | never dry; 7.1 to 9.9 s in hand, but once 1.4 s | as before |
| Processor: easy pictures / 1080p at 60 frames with noise | 0.8 / 2 cores | about 1 |
| Memory: the container / Node | up to 660 MB / 190 MB, steady | |
| Slower computer: 0.5 cores / 0.25 cores, easy pictures | kept up / sound down to 0.9 s in hand | sound untouched |

**One thing not explained:** after 25 minutes everything in the container stood still for 6 s, the web answers too, and the sound's reserve fell to 1.4 s. It did not come again, and the same song passed the second time. The clock of the virtual machine is the suspect (8% slow that evening, set right in steps of 2.8 s every half minute, and a few times set back by 1 s), but that is not proven. Look for it in the long run (#240).

**Decided**

- **Pieces: fMP4**, made by ffmpeg's `hls` muxer, with a list of our own. Both kinds played everywhere they were tried; fMP4 is 5% smaller, and hls.js need not convert it. Each new encoder needs its own first file (`EXT-X-MAP`) after the break mark.
- **hls.js wherever it runs** (the light build of 1.7.5, 390 KB, Apache 2.0), the browser's own player only where it does not (iPhone). Chrome has a player of its own now and says "maybe" to HLS, so **ask `Hls.isSupported()` first**: its own player stood still for 1 to 2 s at each lost encoder and crash, hls.js did not.
- **The encoder:** `libx264 -preset veryfast -threads 4`, 2.5 Mbit/s, a key frame every 60 frames and none at scene changes, so that every piece is exactly 2 s. Without a limit on threads it takes one per core, and holds back as many frames.

**Learned, for #231 to #235**

- **Ask for frames by number, not in order.** Frame *n* of the show belongs to the sound at *n* / 30 s; from that and the place where the file began follows which picture of the file it is. A late decoder then skips pictures instead of shifting everything after it. The raw pipe has no times, so a frame that is left out must be replaced by the last one, never skipped.
- **Sound that begins later than the picture** (`start_time` in ffprobe) is a trap: raw sound has no times, so the gap is lost and the picture would be late by it for the whole file. Start the picture at that offset.
- **Waiting for a picture needs a limit** (1.5 s), and after that no more waiting in this file until the decoder has caught up.
- **The sound that the lost encoder had not finished must go in again**, or every restart costs viewers 2 to 4 s of what they have in hand, and Chrome's own player stops.
- **The queue limit must be larger than what is given again after a restart** (12 s and 15 s in the prototype: on a starved computer each new encoder was killed at once).
- **Each restart puts viewers further behind.** The pacer begins with 8 s ahead once more, and a player keeps that as extra in hand: 19 s after three restarts. #235 has to bring it back, by playing slightly faster (`maxLiveSyncPlaybackRate`) or a jump.
- **The numbers of the pieces may never start again**, also not in a new show: pages that were left open from an earlier show stuttered for minutes.
- **A hung picture stays still until the end of the file.** #233 should start a new decoder at the present place.

**Not shown:** an iPhone (#235 needs one before anything is built for it), crossfade with a picture, HDR colours, and real moving footage: both videos in the Library are still pictures with music.

### The engine as built (#231)

`server/video.ts`, switched on with `STREAM_VIDEO=on` (not in `compose.yaml`: until #235 it costs a core and only a player given the address can see it). `createVideo` gives the station six calls; `server/stream.ts` makes them and never looks at the answer:

| Call | When |
|---|---|
| `begin(goesOn)` | A show starts. `goesOn` after a restart: the pieces from before stay in the list |
| `left()` | Before `begin` after a restart: in which play of which file the finished pieces end, and where ([below](#as-built-232)) |
| `open(file, from, key)` | The decoder of a file is started. Its picture waits until the file is heard. `key` names this play of it |
| `sound(data, begins)` | Sound was sent. `begins` marks the first sound of the file that was opened last |
| `silence(data)` | Silence was sent: the picture stands still for as long, and goes on at its place |
| `end(keep)` | The show is over, or (`keep`) only the app: then it answers once the last piece is finished |

For [serving](#serving-it-as-built-234) there are `list()` (the `.m3u8`), `path(name)` (only names that are in the list or have just left it) and `status()`.

- **Files in `DATA_DIR/live`:** `<n>.m4s` pieces, `<run>.mp4` the first file of each encoder, `<run>.m3u8` ffmpeg's own list (read every 250 ms to learn what is finished, never served), `pieces.json` the numbers and the list. 30 pieces are kept (about 20 MB), 15 are listed. Everything else in the folder is deleted when an encoder starts. Neither backup includes it.
- **Numbers** come from `pieces.json`. If that is lost they start at half the Unix time in seconds: one piece takes 2 s, so that is always above what was used before. Both the pieces and the encoders count up for ever.
- **Skip and jump need no call:** the next file is opened at once, and the change comes with its first sound.
- **Given up after 12 tries** (about 85 s): `list()` is empty and the decoders are stopped. The next show tries again.
- **Exceptions** are caught at every entrance and logged at most every 30 s, so a fault here cannot reach the sound.

Measured 2027-01-02 in the image on a station of its own, 6 minutes over nine kinds of files, with the encoder killed, a crossfade of 6 s and a crash of the app: 107 flashes, all with their beep, 51 ms apart at most; no number missing or used twice; the sound never below 7.5 s in hand; 0.98 cores and 280 MB. With video on or off, the sound that Icecast gets is the same to the byte (test).

**Not done here, on purpose:** switching off when the sound runs low, a new decoder for a hung picture, telling the host (#233). Until #233 a computer that is too slow for video can harm the sound.

### Serving it, as built (#234)

`server/viewers.ts`, reached through the listen port in `server/stream.ts`. `GET` and `HEAD` only:

| Address | Answer |
|---|---|
| `<token>/video.m3u8` | The list. 503 while there is no show or the picture is starting (ask again), 404 when video is off or given up (do not) |
| `<token>/<n>.m4s`, `<token>/<run>.mp4` | A piece, or the first file of an encoder, as `video/mp4`. 404 for any name that `path()` does not know |

- **A folder under the token**, not `<token>.something` like the other addresses: the names in the list are relative, so a player asks for them beside it, with no rewriting.
- Every answer has `no-store`, `nosniff`, `no-referrer` and `noindex`.
- **A viewer is someone who asked for the list in the last 15 s.** Pieces do not count, and `HEAD` does not either. Who is who: `?v=<16 hex>` on the list's address (the number the listener page already has), else the network address and the kind of player. #235 must send `v`: behind a tunnel everybody has one address.
- **At most 10** (`VIEWERS_MAX`), apart from the 25 listeners: 10 at 2.5 Mbit/s are 25 Mbit/s of upload. Who comes after gets 503 instead of the list. This guards the upload against players, not against someone with the link who writes their own program: pieces are not refused to who is not counted, because after a restart a page asks for the pieces it knows before it asks for the list.
- A new link, or the end of the show, empties the count; the old link answers 404 at once. A piece that is being sent is finished.
- A viewer who takes no data for 30 s is let go. Files are read as they are sent, not kept in memory.
- `status()` of the station has `viewers` for the host; the Party tab shows it with #237.
- **Not done:** viewers are not in the record of the show (`server/audience.ts`), which counts listeners of the sound.

Checked 2027-01-02: `ffprobe` and Chrome's own player (20 s without a stop, 1280 x 720) on a test station in the app's image; the list was served again after a restart of the container.

### After a restart

What is kept, next to today's `onair.json`: the number of the next piece, the count of breaks, and the pieces themselves (the last minute). They must be in `/data`: `/tmp` is memory and is gone after a restart.

1. The app closes, crashes or the computer restarts. Viewers play what they have in hand.
2. The app starts, reads `onair.json` and starts the sound as today. After an orderly stop it goes on at the place that was sent, and the last piece was finished first. After a crash, with video on, it goes on at the **end of the last finished piece**, not at the place that was sent: viewers would miss what was in the piece that was lost. Listeners of the sound hear those few seconds twice, as today.
3. The playlist is served again at once with the old pieces; the new ones follow after a break mark (`EXT-X-DISCONTINUITY`), and numbers go up, never back.
4. The page keeps asking while the server is away, and goes on by itself.

The limits of the sound hold: not after Stop, not after more than 10 minutes, not after 3 tries. A piece half written in a crash is deleted, never listed.

**A restart of the whole computer** also depends on what is outside the app: Docker Desktop normally starts only after someone signs in to Windows. If that takes more than 10 minutes, the show is over, for the sound too. #240 tries it for real and records what the owner has to set.

#### As built (#232)

- **Where the pieces end** is kept with them: `left` in `pieces.json`, a place in a file and the `key` of that play of it (random, one per call of `play` in `server/stream.ts`). It is worked out from the bytes of sound in the finished pieces, so it is exact. `onair.json` has the `key` of the file on now and `before`, the one before it. `goOnAt` in `server/onair.ts` puts both together.
- **The pieces may still be in the file before**, because the sound is up to 8 s ahead. Then the show goes back to that one (`back` in `server/order.ts`) and plays its end again. Not if the host skipped it or chose another track: then the new track begins, and the last seconds of the old one are not seen.
- **Orderly stop:** the encoder gets the pictures that are still due and then the end of both inputs, and writes a last, shorter piece. This may take 2 s (`FINISH`; `server/index.ts` ends the app after 3). If it takes longer, it is as after a crash.
- **More than 12 s behind** (`BACK_MAX`: no encoder, or given up), `left` is deleted, and the show goes on where the sound was. Otherwise listeners would hear a long part twice because of a picture that was lost anyway.
- **Without video nothing changes:** the place is the one in `onair.json`, as before.
- **Outside a container** the encoder outlives a crash of the app for a moment and may write one more piece under a number that is used again. In the container everything ends together (`init: true`, and the app is its only child).

Measured 2027-01-02 on a station of its own in the image, watched by a script for 72 s with one `docker restart` and one `docker kill`: the list was back after 1.5 s both times; no piece missing, no number going back; the viewer never ran dry (2 s in hand at the least, 9 s behind the newest piece or less); 22 flashes with their beep within 40 ms, and their rhythm of 4 s went on over both restarts to one picture (34 ms). The sound had 7.1 s in hand or more. Not tried: a page (#235), and the reboot of a computer (#240).

**Tests on a busy computer:** "leaves pictures out when a decoder is late" in `tests/video.test.ts` fails now and then while the processor is fully used (blue comes 1.5 to 3 s late). It did so before #232 too. Run it alone before looking for a fault.

### Targets

| What | Target |
|---|---|
| Press Watch to first picture | under 3 s |
| Picture and sound apart, after 1 hour and after a restart | under 0.1 s |
| The app restarts | not seen while the page has video in hand; otherwise a gap under 5 s, same file, at most 5 s seen twice |
| The computer restarts, back within 10 minutes | goes on by itself, no tap by the viewer |
| Video encoder killed | not seen, and never heard by listeners of the sound |
| A file hangs | its last frame for some seconds, then the next file |
| Delay behind the sound stream | under 10 s |
| Sound stream while video is on | the same numbers as in [STREAMING.md](STREAMING.md#targets) |

## When a part fails

| Failure | What happens |
|---|---|
| The picture of a file hangs or cannot be read | Last frame, and after some seconds a new decoder at the present place; then the cover; the sound goes on |
| The video encoder ends, or takes no frame for 3 s | Started again after 0.5, 1, 2 ... s, with a break mark, from the end of the last finished piece (the last 15 s of sound are kept for it, and the picture stands still for that part). Given up after 12 tries in a row: sound only, and the host is told |
| The computer is too slow | The last picture is sent again instead of waiting for a new one; then the higher quality is dropped; then video goes off. **Off at once when the sound has less than 4 s sent ahead:** low priority alone did not protect it (see the prototype) |
| The disk is full | Video goes off, the sound goes on |
| The viewer's connection is slow | Lower quality, then sound only |
| The viewer changes network, or the server is away | The page asks again and jumps to the present if it fell too far behind |

## Traps

- **Do not pace with `-re` or `-readrate`.** They follow the clock that ran 6.5% slow in Docker Desktop ([first lesson](STREAMING.md#the-station-sent-music-too-slowly-so-everybody-ran-dry-after-a-minute)).
- **Two pipes into one ffmpeg can lock each other:** it waits for one while Node waits for the other. Each needs its own limit and must be fed on its own.
- **Raw 720p at 30 frames is 41 MB a second through Node.** Pass buffers on, do not join or copy them, and check that the sound stays on time.
- **What the page shows is timed for the sound.** `.json` says what is on now at 8 s of delay. Viewers are further behind, so titles, lyrics and progress need the time of the piece they see (`EXT-X-PROGRAM-DATE-TIME`).
- **Viewers have no lasting connection.** Listeners are counted, limited and cut off by their connections; viewers by [what they ask for](#serving-it-as-built-234).
- **The page allows no foreign code** (hashes in its CSP). A player library (hls.js, for browsers without HLS) must come from our own listen port, and needs `blob:` for media.
- **Variable frame rates, portrait videos, odd sizes and HDR** occur in downloads. Everything is brought to one size with bars, 30 frames a second and `yuv420p`, or the encoder stops at a file change.

## Outside the code

- **Cloudflare.** No video through the tunnel: its rules cover tunnels with a public address too. See [Reaching people away from home](#reaching-people-away-from-home); #230 decides before the page is built.
- **Upload.** 10 viewers at 2.5 Mbit/s need 25 Mbit/s of upload; the sound needs 1.3. Video gets its own limit of viewers.
- **Licences.** Showing films or music videos to others needs other permissions than playing music. [POSITIONING.md](POSITIONING.md#live-stream-of-your-own-playlists) and the notice on the Party tab speak of audio only and have to be extended (#237); the question goes to the lawyer with #118.

## Reaching people away from home

For #230. Read 2026-12-30; this is a reading of the texts, not legal advice.

What Cloudflare says:

- **Video needs a paid service** (Developer Platform, Images and Stream are the examples) on every plan but Enterprise. It may disable or limit the CDN for who does not use one, or is suspected of it, and makes "reasonable efforts" to give notice. [Terms for application services](https://www.cloudflare.com/service-specific-terms-application-services/), 2026-12-14.
- **A tunnel with a public address counts.** Its traffic falls under the same rule on Free, Pro and Business. Private network routes do not. [Delivering videos](https://developers.cloudflare.com/fundamentals/reference/policies-compliances/delivering-videos-with-cloudflare/), 2026-08-25. No text says that turning the cache off changes this.
- **Sound is named as well.** The same rule covers "a disproportionate percentage" of audio files, without a number. A host name that serves a radio is mostly sound, so today's listen link already carries some risk, whatever happens with video.
- **The whole account can be hit.** The agreement lets Cloudflare suspend or end an account at any time, so other sites on it are exposed too. A new version applies from [2027-01-15](https://www.cloudflare.com/terms-update/); it keeps this.

| Choice | Cost | Good | Bad |
|---|---|---|---|
| A. At home only | None | No terms, no upload, nothing to run | Nobody away from home sees the picture |
| B. Direct address, past the proxy | None | The way out the policy page itself names; pieces stay ours | Shows the home address, needs an open port, a certificate and upload for every viewer |
| C. Pieces in R2 (Cloudflare's storage) | About nothing: free up to some 270 hours of show a month in one quality, then $4.50 per million writes | One upload for all viewers; our own numbering and restart stay | Videos lie on Cloudflare; needs a domain there (the `r2.dev` address is limited and only for tests); takedowns hit the account |
| D. Cloudflare Stream | $5 a month per 1,000 minutes kept, $1 per 1,000 minutes watched (10 people for 3 hours: $1.80) | The product meant for this; makes the qualities itself | What viewers see at a restart is no longer ours; recordings have to be deleted; same takedowns |
| E. Private network (such as Tailscale) | None for a few people | Outside the rule | Every guest installs an app. Tailscale's public Funnel has limits it does not state |

- R2 sum: one piece and one playlist every 2 s are 3,600 writes an hour, and 1 million a month are free ([prices](https://developers.cloudflare.com/r2/pricing/)). [Stream prices](https://developers.cloudflare.com/stream/pricing/).
- C is allowed by the terms as read: R2 is part of the Developer Platform. The policy page itself recommends only Stream, so ask support before relying on it.
- **Recommended: A now, C later if people away from home ask for it.** The server writes its own pieces and playlist, so C adds an upload step and changes nothing else. Until then the page away from home gives the sound and says that the picture is for the home network.

## The Library player

Found while planning, for sound and video alike, and fixed since (#241, see ARCHITECTURE.md):

- **A server restart looks like a broken file.** Any error shows "Your browser cannot play this file" and offers to convert it. It should tell "cannot reach the server" from "cannot play", wait, and go on at the same second.
- **The queue is lost when the page is reloaded.** Only the place in files of 5 minutes or more is kept, per browser.
- **A conversion cut off by a restart** is thrown away and has to be asked for again. It should start again by itself.

## Order and models

| Step | Items | Why here |
|---|---|---|
| 0 | #241 | Needs none of the rest and helps sound too. Any time |
| 1 | #229, #230 | A no to either changes everything after it |
| 2 | #231, #234 | First picture in a browser, on a test station |
| 3 | #239 | The measuring tool comes before the work on stability, as its proof |
| 4 | #232, #233 | The heart of the request |
| 5 | #235, #236, #237 | People can use it |
| 6 | #238 | Second quality |
| 7 | #242, #240 | Review, then hours of running and a real reboot. Only then is it offered in the app as finished |

**opus** where a wrong idea is expensive or a fault hides for an hour: the prototype, the engine, restarts, failures, the player's reconnect logic, the review. **sonnet** where the behavior is written down here: routes, screens, the measuring script, the Library player. **haiku** to run the long test and read its logs. Video is off by default until step 7 is done.

## What done means

- **#229 Prototype.** Passed 2027-01-02 but for the iPhone. Outside the app, thrown away after. One hour with real files (AV1, H.264, portrait, variable frame rate, a song with a cover), track changes, one kill and restart. Passes if picture and sound stay within 0.1 s, the sound to Icecast is as before by `check-stream`, and it plays in Chrome, Firefox and on an iPhone. Also settles the kind of pieces (fMP4 or MPEG-TS), and hls.js or the browser's own. If it fails: the option with one ffmpeg per file.
- **#231 Engine.** Done 2027-01-02, see [the engine as built](#the-engine-as-built-231). `server/video.ts` with the frame feed, encoder and playlist, taking only "sound sent" and "file begins, ends, was cut" from `stream.ts`. With video off, the bytes to the sound encoder are the same as before (test). Tests with one color per file, as `stream-crossfade.test.ts` does with tones.
- **#232 Restart.** Done 2027-01-02, see [as built](#as-built-232). Tests through the whole app: orderly stop, kill, kill during a track change, a half-written piece, pieces missing, host pressed Stop, over 10 minutes. Numbers never go back.
- **#233 Failures.** Every row of the table above has a test, and leaves the sound untouched.
- **#234 Serving.** Done 2027-01-02, see [serving it](#serving-it-as-built-234). Only under the secret address, only names from the list (no paths), `no-store`. Viewers counted by their recent requests, own limit, a new link ends access within one piece.
- **#235 Player.** Watch and Listen, each going on where the other was. Reconnects after a restart without a tap, falls back to sound. Titles and lyrics fit the picture. Every lesson in STREAMING.md on browser events checked again.
- **#236 Screen.** Full screen, portrait and landscape, at 320, 390, 768 and 1100 px, with long and right-to-left titles.
- **#237 Party tab.** A switch, off by default; state of the video in the health line; viewers beside listeners; the notice on licences covers video.
- **#238 Quality.** 720p and 360p, Automatic by default. One only if the computer is too slow.
- **#239 `scripts/check-video.mjs`.** Watches like a player: time to the first piece, video in hand, gaps, numbers, picture against sound. Ends with an error if it would have stopped.
- **#240 Long run.** 8 hours on a test station with `check-stream` and `check-video`, then the reboot of the real computer with the owner, and a phone away from home if #230 allows it.
- **#242 Review.** Races between sound and picture, limits on memory and disk, everything served on the listen port.

Every item also updates STREAMING.md, ARCHITECTURE.md and the changelog, and never tests on the station that is on air.

## Not planned

Subtitles in the show, a camera or screen as source, delay under 5 s, recording a show, 1080p, and encoding on the graphics card (the image's ffmpeg could, but the container has no access to it, and one core is enough).
