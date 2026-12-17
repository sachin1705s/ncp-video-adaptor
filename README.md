# ncp-video-adaptor

A way to carry a story told in video inside a [Narrative Context Protocol](https://github.com/narrative-first/narrative-context-protocol) document, so that the story, its branches and the files of its film travel as one JSON file that any tool can read.

It is an NCP extension called `story-video:`, plus the code around it:

| | |
|---|---|
| `src/index.ts` | the types and functions: build a document, read it, check it, walk it, record a viewer's path. No dependencies. |
| `schema/story-video-1.0.0.schema.json` | the JSON Schema of the extension |
| `cli.ts` | `pack`, `check`, `show`, `path`, `play` from the command line |
| `player/index.html` | one page that plays any document carrying the extension, with a map of every path |
| `examples/` | a 54-scene branching film, and a short outline that streams its videos from a website |
| `docs/how-it-works.md` | the long explanation: what NCP is, what the paper behind it argues, and where this sits beside both |

It does not care how the videos were made. A folder of phone clips, renders from any video model, an edited film cut into scenes and a set of HLS streams all describe themselves the same way: scenes, what follows what, and where the files are.

`story-video:` is a third-party extension. It is not part of NCP and nobody at NCP has reviewed or endorsed it.

## Try it

Node 22.18 or later runs the TypeScript as it is; there is no build step.

```sh
git clone https://github.com/sachin1705s/ncp-video-adaptor
cd ncp-video-adaptor
npm install          # the JSON Schema validator, for `check`
npm test

node cli.ts show  examples/napoleon/story.ncp.json
node cli.ts check examples/napoleon/story.ncp.json
node cli.ts play  examples/outline        # then open http://localhost:4400
```

`examples/outline/index.html` also opens straight from disk. It plays the opening of the Napoleon film and its first decision, with the clips streamed from where they are hosted.

## Your own videos

Put the videos in a folder and pack it:

```sh
node cli.ts pack ~/films/ferry --title "The Ferry" --probe --player
```

With nothing else in the folder, the videos become scenes in the order of their names (`2 the door.mp4` before `10 morning.mp4`), each cutting to the next. A picture, a sound file or a `.vtt` with the same name as a video becomes that scene's poster, sound or subtitles. `--probe` reads each clip's length and size with ffprobe. `--player` writes `index.html` beside the document, and the folder is then a film that plays from disk or from any static host.

To branch, add an `outline.json` to the folder. This is the whole format:

```json
{
  "title": "The Ferry",
  "logline": "A late ferry, one seat left, and two people who both need it.",
  "scenes": [
    { "id": "dock", "video": "dock.mp4", "overlay": "Mandwa jetty · 11.40 pm", "next": "seat" },
    { "id": "seat", "video": "seat.mp4",
      "choices": [
        { "label": "Give up the seat", "to": "walk" },
        { "label": "Take the seat", "to": "crossing" }
      ] },
    { "id": "walk", "video": "https://example.com/ferry/walk.mp4" },
    { "id": "crossing", "summary": "No video yet; a player shows this scene as a card." }
  ]
}
```

`next` is a cut: the next scene follows at once. `choices` are offered to the viewer as the scene ends. A scene with neither is an ending. `video` is a path inside the folder or a URL. Each scene may also have `title`, `summary`, `narration`, `poster`, `audio` and `subtitles`.

`pack` refuses to write a story that does not hold together: an id that points at nothing, a scene nobody can reach, a loop with no way out, a choice with no words.

## A viewer's path

When someone has watched to an ending, the scenes they passed through are a film of their own.

```sh
node cli.ts path story.ncp.json dock,seat,walk --mp4 my-path.mp4
```

This writes `my-path.mp4`, the clips joined end to end, and `my-path.ncp.json`, a complete NCP document of that one viewing: the same scenes joined by cuts, what was chosen at each decision, the id of the document it was taken from, and the joined file. Clips that match are joined without re-encoding. Clips of different sizes or codecs are fitted to the first one and encoded once.

The player does the document half of this by itself: its end card has **Save my path**, which downloads the same kind of file from the browser.

## How big a story is

```bash
node cli.ts stats examples/napoleon/story.ncp.json
```

counts every route from the entry to an ending that passes no scene twice, and says how long each runs and how much of the footage one viewing sees. For the Napoleon film: 11 routes reach all 8 endings, and one viewing sees between 11% and 55% of the 542 seconds.

## Twine stories

```bash
node cli.ts from-twee examples/twee/water.twee     # a Twee 3 file becomes story.ncp.json
node cli.ts to-twee examples/napoleon/story.ncp.json --out napoleon.twee
```

Each passage is a scene and each link a choice; a passage tagged `cut` with one link goes straight on. Twee holds the graph and one text per scene, so going out to Twee leaves titles, videos, scripts and reviews behind. Variables, conditions and links with setters are not read: this format has no state.

## Measured

`npm run eval` writes [eval/results.md](eval/results.md): the four example stories and their routes, which of the four checks catches each of 28 kinds of damage (`tools/faults.ts`), whether a second reader written in Python (`tools/reader.py`) counts the same routes, what a trip through Twee keeps and loses, whether another namespace's data is left alone, and how long joining a path takes. With `--ncp` and `--extwee` it also gives the documents to NCP's own validator and to the Extwee Twine compiler. `node cli.ts check <doc> --files` checks in addition that each file kept beside a document is there and has the size and SHA-256 that `pack --hash` recorded. The mixed-media clips are built by `sh examples/mixed/make-clips.sh` and are not in the repository.

## What a document looks like

```json
{
  "ncp_version": "3.0.0-rc.1",
  "document": { "id": "ncp_document_the-ferry", "authorship": [], "provenance": [] },
  "story": { "id": "story_the-ferry", "title": "The Ferry" },
  "extensions": [{ "namespace": "story-video:", "version": "1.0.0", "schema": "urn:story-video:1.0.0" }],
  "storytelling_moments": [{ "id": "moment_dock", "summary": "The last ferry is loading.", "references": [] }],
  "payloads": {
    "story-video:": {
      "entry": "dock",
      "nodes": [
        { "id": "dock", "moment": "moment_dock", "video": "video_dock", "overlay": "Mandwa jetty · 11.40 pm" },
        { "id": "seat", "moment": "moment_seat", "video": "video_seat" }
      ],
      "edges": [
        { "from": "dock", "to": "seat", "kind": "cut" },
        { "from": "seat", "to": "walk", "kind": "choice", "label": "Give up the seat" }
      ],
      "assets": [
        { "id": "video_dock", "kind": "video", "uri": "dock.mp4", "mime": "video/mp4", "seconds": 9.4 }
      ]
    }
  }
}
```

Everything outside `payloads` is NCP Core. The four required parts of the payload:

| Part | What it holds |
|---|---|
| `entry` | the id of the scene the story starts on |
| `nodes` | the scenes. Only `id` is required. `video`, `poster`, `audio` and `subtitles` point at assets; `moment` points at the Core Storytelling Moment the scene tells. |
| `edges` | what follows what. `cut`: straight on. `choice`: one of the options offered at the end of a scene, with its `label`. |
| `assets` | the files: `kind`, and a `uri` that is a path relative to the document or a URL. Length, size, dimensions and a hash are optional. |

Optional, for tools that want to say more:

| Part | What it holds |
|---|---|
| `node.script` | the scene as written: place, action, camera, narration, lines, sound, music |
| `node.production` | how the video was made: tool, model, prompt, seed, take, reference pictures |
| `node.review` | what a check after production made of it: `ok`, `mend` or `redo`, what was heard, what is wrong |
| `node.overlay` | words set over the picture as the scene opens |
| `node.origin`, `edge.follows` | for an adaptation: whether a scene or a choice is in the source or leaves it |
| `cast`, `style` | who is in the film and how it should look |
| `playback` | how long before a scene ends its choices appear; the page that plays the document |
| `paths` | viewings: scenes in order, what was chosen, and a joined file if one was made |

## In code

```ts
import { assemble, wrap, read, check, ways, pathDocument, reel } from "ncp-video-adaptor";

const video = assemble({ scenes: [
  { id: "a", video: "a.mp4", choices: [{ label: "Left", to: "b" }, { label: "Right", to: "c" }] },
  { id: "b", video: "b.mp4" },
  { id: "c", video: "c.mp4" },
] });
check(video);                                   // [] when nothing is wrong, else plain sentences
const doc = wrap(video, { id: "demo", title: "Demo" });   // a whole NCP Core document

const again = read(doc);                        // the payload back out, or null
ways(again, "a");                               // the edges out of a scene
const mine = pathDocument(doc, ["a", "c"]);     // one viewing as its own document
reel(again, ["a", "c"]);                        // the video assets to join, in order
```

`read` touches only `payloads["story-video:"]`. A document may carry other tools' payloads next to it, and they are left as they are.

## What the player does and does not do

It plays each scene's video, shows its overlay, offers the choices a few seconds before a choice scene ends, loads the next clips ahead of time so cuts are clean, shows a scene without video as a card with its words, draws every path as a map, and saves the viewer's path. It shows WebVTT subtitles.

It does not play separate `audio` assets, and it plays HLS or DASH only in a browser that plays them without help (Safari, for HLS). SRT subtitles are carried in the document but not shown.

## The example film

`examples/napoleon/story.ncp.json` is the document of a 54-scene interactive film about Napoleon with 8 decisions and 8 endings, made with [Inkfork](https://inkfork-eta.vercel.app/film). The videos are not in this repository (they are 112 MB); the film plays at that link. The document shows the optional parts in use: every scene carries its script, the prompt its clip was made from, and the verdict of the review that watched and listened to the clip afterwards. It also carries a second payload, `inkfork-branching:`, from the tool that wrote the story, which this code never reads and never removes.

## Licence

MIT. `schema/ncp-core-3.0.0-rc.1.schema.json` is a copy of the NCP Core schema, also MIT; its notice is in `schema/NCP-LICENSE.md`.
