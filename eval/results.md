# Results
Written by `node eval/run.ts` (`npm run eval`). Do not edit by hand; run it again.

- Fault trials: 50 per fault per story, seed 1
- Node v24.11.1; Python 3.14.5; ffmpeg version 8.1
- Apple M2, darwin arm64

## 1. The stories
Four documents from four kinds of source. Every one passes all four layers of `ncp-video check`.

| Story | Made from | Scenes | Decisions | Endings | Video (s) | Passes |
|---|---|--:|--:|--:|--:|---|
| `napoleon` | Inkfork: generated clips, written and reviewed scene by scene | 54 | 8 | 8 | 541.7 | yes |
| `outline` | a hand-written outline over clips streamed from a web host | 7 | 1 | 2 | – | yes |
| `twee` | a Twine story written by hand in Twee 3; no video | 12 | 5 | 4 | – | yes |
| `mixed` | an outline over clips in three codecs, an HLS stream, an upright silent clip and a scene with none | 7 | 4 | 2 | 25 | yes |

## 2. Routes
Every route from the entry to an ending that passes no scene twice (`ncp-video stats`). Ranges are least–most with the median in brackets. The share is of the footage where clips are timed, of the scenes where they are not.

| Story | Routes | Endings reached | Scenes per route | Choices per route | Seconds per route | One viewing sees | Path documents that pass |
|---|--:|--:|--:|--:|--:|--:|--:|
| `napoleon` | 11 | 8 of 8 | 6–29 (24) | 1–6 (5) | 58.8–298.8 (243.3) | 11%–55% (45%) | 11 of 11 |
| `outline` | 2 | 2 of 2 | 5–6 (5.5) | 1 | – | 71%–86% (79%) | 2 of 2 |
| `twee` | 10 | 4 of 4 | 2–8 (5.5) | 1–5 (4) | – | 17%–67% (46%) | 10 of 10 |
| `mixed` | 3 | 2 of 2 | 4–5 (4) | 2–3 (2) | 15–17 (16) | 60%–68% (64%) | 3 of 3 |

Each of the 26 routes was written out as a path document and put through the same four layers as a whole story: 26 of 26 pass.

## 3. Which check catches what
Each fault is one piece of damage of a named kind, put into a valid document at a place picked at random (`tools/faults.ts`). A cell says in how many trials that layer reported anything: "all", a count, or "–" for none. A fault with fewer trials found nowhere to act in some story (a story with no cuts cannot be given two).

| Where | Fault | What is broken | Trials | Core schema | Link | Extension schema | Graph check | Caught |
|---|---|---|--:|--:|--:|--:|--:|---|
| envelope | `story-no-id` | the story has no id | 200 | all | – | – | – | yes |
| envelope | `version-unknown` | ncp_version is one Core does not have | 200 | all | – | – | – | yes |
| envelope | `moment-no-summary` | a Storytelling Moment has no summary | 200 | all | – | – | – | yes |
| link | `extension-undeclared` | the payload is there but the extension is not declared | 200 | – | all | – | – | yes |
| link | `payload-absent` | the extension is declared but has no payload | 200 | – | all | – | – | yes |
| link | `moment-unknown` | a scene names a Storytelling Moment the document does not hold | 200 | – | all | – | – | yes |
| shape | `edge-kind-unknown` | an edge is neither a cut nor a choice | 200 | – | – | all | – | yes |
| shape | `asset-kind-unknown` | an asset is of a kind the format does not have | 150 | – | – | all | all | yes |
| shape | `asset-no-uri` | an asset does not say where its file is | 150 | – | – | all | – | yes |
| shape | `field-unknown` | a scene carries a field the format does not define | 200 | – | – | all | – | yes |
| shape | `choice-unlabelled` | a choice has no label at all | 200 | – | – | all | all | yes |
| graph | `entry-unknown` | the story starts on a scene that does not exist | 200 | – | – | – | all | yes |
| graph | `edge-to-unknown` | an edge leads to a scene that does not exist | 200 | – | – | – | all | yes |
| graph | `edge-from-unknown` | an edge starts at a scene that does not exist | 200 | – | – | – | all | yes |
| graph | `dead-end` | a scene leads nowhere and is not an ending | 200 | – | – | – | all | yes |
| graph | `scene-unreachable` | a scene nothing leads to | 200 | – | – | – | all | yes |
| graph | `trap-loop` | a choice leads into a loop with no way out | 200 | – | – | – | all | yes |
| graph | `choice-blank` | a choice whose label is only spaces | 200 | – | – | – | all | yes |
| graph | `cut-and-choice` | a scene both cuts on and offers a choice | 200 | – | – | – | all | yes |
| graph | `two-cuts` | a scene cuts to two scenes at once | 200 | – | – | – | all | yes |
| graph | `ending-leads-on` | a scene marked as an ending leads on | 200 | – | – | – | all | yes |
| graph | `video-unknown` | a scene's video is not among the assets | 200 | – | – | – | all | yes |
| graph | `video-wrong-kind` | a scene's video points at a picture | 200 | – | – | – | all | yes |
| graph | `scene-twice` | two scenes share an id | 200 | – | – | – | all | yes |
| graph | `asset-twice` | two assets share an id | 150 | – | – | – | all | yes |
| graph | `path-not-a-walk` | a recorded path jumps between scenes no edge joins | 200 | – | – | – | all | yes |
| beyond | `file-gone` | an asset's file is not where the document says | 150 | – | – | – | – | no |
| beyond | `moments-swapped` | two scenes name each other's Storytelling Moment | 200 | – | – | – | – | no |

Of the 23 kinds of damage inside the payload or in its tie to the envelope:

- the NCP Core schema reports 0;
- the link check reports 3;
- the extension schema reports 5;
- the graph check reports 17;
- at least one layer reports 23, and 23 of them in every trial.

The 3 envelope faults are the control: the Core schema reports 3 of them in every trial and no other layer reports any. The 2 "beyond" faults are damage that no check on a document alone can see (a file that is not where the document says; two scenes that name each other's Moment); 0 of them are caught, and they are listed so the misses are on the record. The first is within reach of a check that also looks at the files (section 8). The second is not within reach of any check: both Moments exist, and only a reader can say that a summary belongs to another scene.

## 4. A second reader
`tools/reader.py` shares no code with the library and uses only Python's standard library. It reads the title and Storytelling Moments as a tool that knows only NCP Core would, then works out the routes from `entry`, `nodes` and `edges` on its own.

| Story | Title read from Core | Moments | Routes: TypeScript | Routes: Python | Same routes, scene for scene | Seconds agree |
|---|---|--:|--:|--:|---|---|
| `napoleon` | Napoleon | 61 | 11 | 11 | yes | yes |
| `outline` | Napoleon: the first decision | 7 | 2 | 2 | yes | – |
| `twee` | Water at Half Past Six | 12 | 10 | 10 | yes | – |
| `mixed` | Mixed Reel | 7 | 3 | 3 | yes | yes |

The two readers agree on scenes, decisions, endings and the full list of routes for 4 of 4 stories.

## 5. Through Twee and back
Each story is written out as Twee 3 (`ncp-video to-twee`) and read back in (`from-twee`). Twee holds passages, links and text. The table says what comes back the same and counts what does not come back at all.

| Story | Entry and scenes | Edges, kinds and labels | Text | Scene fields lost | Assets lost | Story-level fields lost |
|---|---|---|---|--:|--:|---|
| `napoleon` | same | same | same | 430 (title 54, origin 54, video 54, poster 54, overlay 52, script 54, production 54, review 54) | 108 | cast, style, playback |
| `outline` | same | same | same | 28 (title 7, video 7, poster 7, overlay 7) | 14 | playback |
| `twee` | same | same | same | 9 (title 9) | 0 | – |
| `mixed` | same | same | same | 13 (title 7, video 6) | 6 | – |

The graph and the text survive; everything that makes the story a film does not. That difference is what `story-video:` holds and Twee has no place for. `follows` on an edge (whether a choice keeps to the source or leaves it) is lost as well, and so are scene titles when the passage is named by id.

## 6. Leaving other data alone

The Napoleon document already carries a payload from the tool that wrote it (`inkfork-branching:`). NCP's own example `dramatica:` profile was added beside it, giving 2 payloads that are not ours (`inkfork-branching:`, `dramatica:`).

- The document with the Storyform added passes all four layers: yes.
- After reading it, counting its routes, writing it as Twee and taking all 11 paths through it, the source serialises to the same 274,045 bytes: yes.
- The story read from it is the same as without the profile: yes.
- Each of the 11 path documents carries only the `story-video:` payload, declares only that extension, and names the source document in `paths[0].of`: yes. This is by design: a path document is a new document about one viewing, and the other payloads describe the whole story and stay with it.

## 7. Joining a path into one file
`ncp-video path --mp4` joins the clips of a route. When every clip is encoded alike the streams are copied; otherwise they are fitted to the first clip and encoded once. Times are wall-clock for the whole command, the median of 3 runs.

| Route | Clips, in order | How joined | Clips add up to (s) | Joined file (s) | Within 0.5 s | Time (s) |
|---|---|---|--:|--:|---|--:|
| `mixed-1` | mp4 1280×720, mp4 1920×1080, webm 640×360, mov 720×1280 | re-encoded | 15 | 15 | yes | 1.24 |
| `mixed-2` | mp4 1280×720, mp4 1920×1080, webm 640×360, no video, mp4 1280×720 | re-encoded | 16 | 16 | yes | 1.82 |
| `mixed-3` | mp4 1280×720, mp4 1920×1080, m3u8 854×480, mov 720×1280 | re-encoded | 17 | 17.1 | yes | 1.25 |
| `alike` | 4 × mp4 1280×720 | copied | 16 | 16 | yes | 0.30 |

The clips are short test patterns made by `examples/mixed/make-clips.sh`, so the times show that mismatched clips join at all and what a copy saves; they are not a measure of long or camera-shot footage. A scene with no video is passed over in the joined file.

## 8. Files
`ncp-video check --files` is the one check that leaves the document: each asset kept beside it must be there, of the recorded size and, where `pack --hash` recorded one, with the recorded SHA-256. The mixed story was packed with hashes into a scratch folder and each of its files damaged in turn. The four document layers see none of this, as section 3 showed.

| Fault | What is done | Files tried | Document layers | File check |
|---|---|--:|--:|--:|
| `file-gone` | the file is removed | 6 | – | all |
| `file-cut-short` | the file loses its last 100 bytes | 6 | – | all |
| `file-changed` | one byte in the middle is changed, the size kept | 6 | – | all |

Before any damage the packed story passes the document layers and the file check: yes. For the HLS stream the file checked is the playlist; its segments are not listed in the document and are not checked. Assets at a URL are not fetched.

## 9. Tools we did not write
Sections 3 to 6 use this repository's own code on both sides. Here the documents are given to two tools written by others.

**NCP's reference validator** (`npm run validate:file` in the NCP repository). It validates the Core envelope, and a `dramatica:` payload when one is present; it does not know `story-video:`, so this shows that our documents are well-formed NCP, not that the payload is right.

- NCP repository at commit 65670a8, 2026-11-19.
- The four stories: `napoleon` passes, `outline` passes, `twee` passes, `mixed` passes.
- All 26 path documents from section 2: 26 of 26 pass.
- Napoleon with NCP's example Storyform added: passes (PASS NCP Core schema; PASS Dramatica profile transport schema).

**Extwee** (github.com/videlais/extwee), a Twee compiler and Twine story tool. Each story is written as Twee by `to-twee` and parsed by Extwee; the hand-written `water.twee` is parsed as it is. What Extwee reads is compared with what our reader makes of the same text.

Extwee 2.4.3.

| Twee text | Passages: Extwee | Scenes: ours | Start agrees | `cut` tags agree | Compiles to Twine 2 HTML |
|---|--:|--:|---|---|---|
| `napoleon` exported | 54 | 54 | yes | yes | yes |
| `outline` exported | 7 | 7 | yes | yes | yes |
| `twee` exported | 12 | 12 | yes | yes | yes |
| `mixed` exported | 7 | 7 | yes | yes | yes |
| `water.twee` as written | 12 | 12 | yes | yes | yes |
