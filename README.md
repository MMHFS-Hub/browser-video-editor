# Browser video editor

Cut a film, colour it, add titles and save a real MP4, all in one browser tab.
There is nothing to install, no account and no server: the files never leave the computer.

**[Open the editor](https://mmhfs-hub.github.io/browser-video-editor/)**, a short film is on the table already.

[![A cut plays, colours change, clips move on the timeline and the film is saved as MP4](docs/preview.webp)](https://mmhfs-hub.github.io/browser-video-editor/)

> My own project. Qainchi (قینچی) is Urdu for scissors, so everything looks like a tailor's table: a measuring tape for the time, a red thread for the playhead, clips with pinked edges.

## What you can do with it

- Drop in videos, sound and pictures: MP4, MOV, WebM, MKV, MP3, WAV, JPG and more
- Cut, trim, move, speed up and slow down on five tracks, with undo for every step
- Colour like in a studio: three colour wheels, twelve sliders, ready-made looks and a live colour scope
- Change from clip to clip in six ways. One of them cuts the picture in half with pinking shears
- Write titles that move, also in Urdu and Arabic
- Let clips move, grow and turn with keys
- Take the pauses out of a recording with one click
- Switch between wide, reel, square and post, and save in 720p, 1080p or 4K

Close the tab and come back tomorrow: the film is still there.

Saving is quick: on a MacBook with an M4 Pro chip, this 24 second film in 1080p was written in 2.7 seconds.

| Colour wheels, scope and an Urdu title                 | The same film as a reel                               | On a phone                                |
| ------------------------------------------------------ | ----------------------------------------------------- | ----------------------------------------- |
| ![A night scene with colour settings](docs/night.webp) | ![A tall picture with a scissors cut](docs/reel.webp) | ![The editor on a phone](docs/phone.webp) |

## What makes it hard

**Every picture is put together on the graphics card.** Up to three layers, each with its own colour, size and turn, two clips at once during a change, and titles on top. This runs in a worker, so the timeline never stutters. See [`src/engine/compositor.ts`](src/engine/compositor.ts).

**The sound is the clock.** The mix is worked out sample by sample and played in blocks of a tenth of a second. The pictures follow it, so sound and picture can't drift apart. The export uses the same mixer. See [`src/sound/mix.ts`](src/sound/mix.ts).

**The saved file is right for phones and TVs.** Browsers hand over screen colours, but video has its own: black at 16, white at 235, one colour for four pixels. A shader does this step, so the film looks the same everywhere. See `PLANES` in [`src/engine/shaders.ts`](src/engine/shaders.ts).

**Jumping is quick, playing is cheap.** Each clip keeps its own reader that decodes a little ahead. The next clip is opened before the cut, and far away clips are closed again. See [`src/engine/reader.ts`](src/engine/reader.ts).

**Editing is a set of plain functions.** Each takes a project and returns a new one, which makes undo simple and lets a test do 400 random edits and check after each one that no two clips overlap. See [`src/project/edit.ts`](src/project/edit.ts).

## Tests

44 tests check the cuts, the keys, the mixer, the resampler and the colour wheels.

7 more use a real Chrome like a person would: they cut, drag, colour and play. The last one saves an MP4, opens it in the editor again and compares the colours with the original.

## Run it on your computer

You need Node.js 22 or newer.

```bash
npm install
npm run dev
```

| Command                | What it does                          |
| ---------------------- | ------------------------------------- |
| `npm test`             | Runs the 44 tests                     |
| `npm run test:browser` | Runs the 7 tests in Chrome            |
| `npm run lint`         | Checks the code style                 |
| `npm run build`        | Writes the finished editor to `dist/` |

## How it is built

React 19, TypeScript, Vite, WebGL 2 and WebCodecs. [Mediabunny](https://mediabunny.dev) reads and writes the video files.

```
src/project/   the film as data: cutting, moving, keys, undo
src/engine/    drawing, titles, reading files, saving the MP4
src/sound/     mixer, change of rate, finding pauses
src/app/       player, saving in the browser, the demo film
src/ui/        everything you see and click
```

It needs a browser with WebCodecs: current Chrome, Edge, Firefox or Safari. Saving works best in Chrome and Edge.

The demo film was made for this project, in code. It comes from my [3D real estate explorer](https://github.com/MMHFS-Hub/3d-real-estate-explorer).

MIT License. Made by [Muhammad Hammad](https://github.com/MMHFS-Hub).
