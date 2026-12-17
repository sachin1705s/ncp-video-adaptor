# How it works

This page explains three things in order: what the Narrative Context Protocol is and what the paper that introduced it argues; what its open-source repository holds today and where a third party is allowed to add to it; and what this adaptor adds, part by part, with the Napoleon film as the worked case.

## 1. The paper

*Narrative Context Protocol: An Open-Source Storytelling Framework for Generative AI*, Hank Gerba, University of Southern California. [arXiv:2503.04844](https://arxiv.org/abs/2503.04844), first posted 5 March 2025.

The paper starts from a gap that a 2017 survey of authoring tools had named: there is no standard model of a narrative that different systems can share, so every tool keeps its own and none can hand a story to another. NCP is proposed as that standard.

Its central object is the **Storyform**, taken from the Dramatica theory of story: a structured record of what a story means, kept apart from how the story is told. A Storyform holds:

- four **Throughlines**, the points of view a complete story argues from, each sitting in one of four Domains (Universe, Physics, Psychology, Mind);
- **Players**, and the handing of a role from one to another;
- **Dynamics**, the handful of settings that fix how the story comes out: the main character's Resolve, the Outcome, the Judgment, the Problem-Solving Style, the Limit;
- **Storybeats**, the order in which the story's matters are taken up.

Beside the Storyform sits **Storytelling**: the words an author uses to realise it. The paper gives it two layers. *Overviews* are the high-level parts, such as plot summaries and character arcs. *Moments* "organize storytelling into narrative units like acts, scenes, chapters, or sequences", each with a short synopsis and references to the Storybeats it serves. An author chooses how much of this to write down.

For interactive work the paper sketches what a shared Storyform makes possible: modelling the player as a character (each Player is given Elements from four sets of sixteen), recombining and layering Storyforms, and a world that answers free input while keeping its meaning.

The result it reports is one long experiment. An author wrote a science-fiction novella based on *Jane Eyre*, called *Jane Air*, with no thought of adapting it. The finished text was analysed into a Storyform on the Subtxt/Dramatica platform, and from that the team built a playable text experience driven by large language models. It had two modes. In **Play Mode** a player takes any character's place and types anything; because the meaning of each Moment is encoded, the model can bring the scene to the end its structure needs. In **Director Mode** a scene advances beat by beat, like a stop-and-go rehearsal, and the author can change any character's behaviour between beats. One extra control, **Imperatives**, marks storytelling that must be present in every playthrough: in one scene, Mother Reed must at some point tell Jane "You'll never leave here."

The paper's word for what NCP does in that system is **guardrails**: whatever the player types, and so whatever the Storytelling turns out to be, the narrative meaning of each scene is steered toward what the author intended. It names its own limits too: the approach rests on trusting the Dramatica model as a picture of narrative structure, and the experiment had no standard measure of success.

Two things in the paper matter for video. First, the split between structure and telling: a film clip is telling, and the paper already has a slot for a unit of telling, the Moment. Second, the experiment is text. The paper says nothing about where pictures, sound or video files go. That is the gap this adaptor fills, without touching the structure side at all.

## 2. The open-source repository

[github.com/narrative-first/narrative-context-protocol](https://github.com/narrative-first/narrative-context-protocol), MIT licensed, stewarded by The Dramatica Co. with the Entertainment Technology Center at USC.

The repository has moved on from the paper. The paper describes one schema with the Storyform at its centre. The current release candidate, **3.0.0-rc.1**, splits that into layers:

| Layer | Where | What it is |
|---|---|---|
| **Core** | `core/` | A neutral envelope. It knows nothing about any theory of story. |
| **Profiles** | `profiles/` | A narrative system's own data. The Dramatica Storyform Profile, namespace `dramatica:`, is where the Storyform of the paper now lives. |
| **Extensions** | `extensions/` | Application, workflow or domain data that is neither Core nor a narrative system. |
| **Bindings** | `bindings/` | How an NCP document is carried inside another standard; the first is for MovieLabs OMC. |

A Core document has nine top-level fields:

```
ncp_version            "3.0.0-rc.1"
document               id, timestamps, authorship, provenance
story                  id, title, logline, external references
profiles               declared narrative systems: namespace, version, schema
extensions             declared extensions: namespace, version, schema
storytelling_moments   the units of telling: id, summary, references
contributions          who contributed what
attestations           opaque statements about the document
payloads               the data of each declared profile or extension, keyed by its namespace
```

The rules that make extension possible are short, and this adaptor depends on each of them:

1. **Declare, then carry.** An extension is declared in `extensions` with a namespace, a version and a schema URI, and its data goes under `payloads[namespace]`. (Core specification, "Profiles and payloads".)
2. **Hands off what you do not know.** "Core processors may validate a payload with its declared schema, but must not reinterpret unknown profile data. Consumers should preserve unknown declared payloads when reading and writing a document."
3. **Third parties may add namespaces.** "Third parties may create separately named and governed profiles or extensions", and a new one "must not redefine fields in another namespace." (`governance/namespaces.md`.)
4. **Some names are taken.** `ncp:`, `dramatica:` and `ncp-script:` are maintained. `ncp-interactive:` (branching, player choice, game state) and `ncp-production:` are reserved with no schema published yet, and nobody may claim to conform to them until one is.

Rule 4 is why this extension is not called `ncp-interactive:`. Branching and player choice are exactly what that name is reserved for, but it has no schema, so a tool that needs branching today has to bring its own namespace. `story-video:` is one. If `ncp-interactive:` is published, the right move is a mapping from one to the other, not a rename.

The repository's own `ncp-script-content:` extension carries a screenplay as ordered scenes and writing blocks. It and `story-video:` do not overlap: one is the text of a script, the other is the film and how its scenes join. Both hang off the same Core Storytelling Moments, so a document can carry both and a reader can go from a scene's script to its clip through the Moment they share.

## 3. What the adaptor adds

One extension, `story-video:` version 1.0.0, schema `urn:story-video:1.0.0`, written to be true of any story in video and to assume nothing about how it was made.

### The model

A story in video is described by three lists and a starting point.

**Nodes** are scenes. A node needs only an id. It may point at a video, a poster, sound files and subtitles, and at the Core Storytelling Moment it tells.

**Edges** say what follows what. There are two kinds:

- a `cut`: when this scene ends the next begins, with no question asked;
- a `choice`: one of the options the viewer is offered as the scene ends, with the words of the option in `label`.

A scene has one cut, or any number of choices, or nothing (then it is an ending). It cannot have both a cut and choices. A linear film is all cuts. A branching film has choices at its decisions and cuts everywhere else, which is how most of one actually plays: in the Napoleon film 8 of 54 scenes ask a question.

**Assets** are the files. An asset has a kind (`video`, `image`, `audio`, `text`) and a `uri`. The uri is either a path relative to the document or an absolute URL, so the same document describes a folder on a disk, a zip, a website, or streams on a CDN. Length, byte size, dimensions and a SHA-256 are optional.

**Entry** is the id of the first scene.

That is all a player needs. Everything else in the schema is optional and exists so that a producing tool can keep its working alongside the result without inventing a second file:

- `script` is the scene as written (place, action, camera, narration, spoken lines, sound, music);
- `production` is how the clip was made (tool, model, prompt, seed, which take, reference pictures), free-form on purpose, because a camera, an editor and a generator have nothing in common here;
- `review` is what a check after production found (a verdict of `ok`, `mend` or `redo`, how well the picture fits the scene on a scale of 1 to 5, what was heard, a list of problems);
- `overlay` is text set over the opening of the scene;
- `origin` on a node and `follows` on an edge say, for an adaptation, whether the scene or the choice is in the source or leaves it;
- `cast`, `style` and `playback` describe the film as a whole;
- `paths` records viewings.

### How it sits in Core

`wrap(video, about)` builds the whole document. Three decisions in it are worth knowing.

*Every scene becomes a Storytelling Moment.* The Moment's summary is the scene's summary, and its reference points back at the node. The node in turn carries the Moment's id in `moment`. So a reader that knows only Core, and has never heard of this extension, still gets the story as a list of told moments. And a document that later gains a `dramatica:` profile can tie Storybeats to the same Moments, which ties them to clips, with no change here. This is the join between the paper's two halves: the Storyform says what a Moment means, this payload says where its film is.

*The payload is declared.* `extensions` gets `{ namespace: "story-video:", version: "1.0.0", schema: "urn:story-video:1.0.0" }`. `read(doc)` returns the payload only when the declaration is present, since by rule 1 an undeclared payload is not one.

*Nothing else is touched.* `read` looks at one key and changes nothing. A document can carry a Storyform, a script, or another tool's branching data beside this payload. The Napoleon document carries an `inkfork-branching:` payload from the tool that wrote the story, and it validates and plays with that payload in place.

### Checking

A JSON Schema can say that an edge has a `from` and a `to`. It cannot say that they exist. So `ncp-video check` runs four layers in order, and `layers(doc)` in `src/validate.ts` returns each one's findings on its own:

1. **Core**, against the NCP Core schema: the envelope.
2. **Link**, in `linkProblems(doc)`: the extension is declared and has a payload, and the Storytelling Moment each scene names is one the document holds.
3. **Shape**, against `schema/story-video-1.0.0.schema.json`: required fields, allowed values, a choice edge must have a label.
4. **Graph**, in `check(video)`, which returns plain sentences:
   - every asset id a node names is an asset, and of the right kind;
   - every edge starts and ends at a node;
   - no scene both cuts on and offers choices, or cuts to two places;
   - an ending leads nowhere, and a scene that leads nowhere is marked as an ending;
   - every scene can be reached from the entry;
   - from every scene, some ending can be reached, so no viewer is trapped in a loop;
   - every recorded path really is a walk along the edges.

Loops are allowed. A loop with no exit is not.

None of the four layers opens a file. `check --files` adds that: each asset kept beside the document must be there, of the recorded size and, where one was recorded, with the recorded SHA-256.

`tools/faults.ts` tests the layers against each other by breaking valid documents in 28 named ways; [eval/results.md](../eval/results.md) has the table. The Core schema sees none of the damage inside the payload, which is why the other three exist.

### One viewing

`pathDocument(doc, nodes)` turns the scenes a viewer passed through into a document of its own. It is not a new format: it is a `story-video:` document that happens to be linear. The scenes on the path are kept with their script, production and review; the edges between them become cuts; only the assets those scenes use are kept; the last scene is marked as the ending. The choices do not vanish. They move into `paths[0].chose`, one entry for each step, holding the label that was picked or an empty string for a cut. `paths[0].of` is the id of the document the path was taken through, and the Core provenance gains a `path-recorded` entry that names it too.

A path document is a new document, not an edit of the full one. It carries only the `story-video:` payload and the Moments of its own scenes; other payloads describe the whole story and stay with the whole story, which the path names by id.

Because it is an ordinary document, anything that plays the whole story plays the path, and `check` validates it. The path's id is a hash of its scene ids, so the same route always has the same name, whoever takes it.

If the clips are also joined into one file, that file is added as an asset and `paths[0].render` points at it. `reel(video, nodes)` gives the clips to join, in order, skipping scenes that have no video.

### The command line

`cli.ts` is the file-system side of the same functions.

`pack` walks a folder. With no `outline.json` it sorts the videos by name the way a person would (2 before 10), makes each a scene, and joins them with cuts. With an outline it follows that. Either way it pairs each video with the picture, sound and subtitle files that share its name, optionally reads lengths and dimensions with ffprobe, calls `assemble` then `wrap`, runs the checks, and only then writes `story.ncp.json`. With `--player` it writes the document into a copy of the player page as well.

`path` writes a path document, and with `--mp4` joins the clips. It probes each clip first. If codec, size, frame rate and sound format all match, it joins them with ffmpeg's concat demuxer and copies the streams, which is fast and loses nothing. If they do not match, which is the usual case for clips from different sources, it scales and pads each to the first clip's frame, gives silent clips a silent sound track, and encodes once.

`play` is a small static server with byte-range support, which a browser needs to seek in a video. A folder with no `index.html` of its own is given the player.

### The player

`player/index.html` is a single file with no dependencies. It reads only `payloads["story-video:"]`, from a document either written into the page or lying beside it as `story.ncp.json`.

It keeps the video elements for every scene the viewer could reach next loaded and paused, so a cut or a choice swaps to a clip that is already buffered. On a choice scene it shows the options when `choice_lead_seconds` of the clip remain, so the viewer decides while the scene is still playing. A scene with no video, or one whose file fails to load, plays as a card with the scene's narration or summary. The map view lays out every node and edge. The end card's **Save my path** builds the same document as `pathDocument` in the browser and downloads it.

## 4. The worked case: Napoleon

`examples/napoleon/story.ncp.json` came out of [Inkfork Video](https://inkfork-eta.vercel.app/film), which turns a written story into a branching film with one generated clip per scene.

| | |
|---|---|
| Scenes | 54 |
| Decisions | 8 |
| Endings | 8 |
| Video | 542 seconds in all; a single viewing passes through part of it |
| Assets | 54 clips and their posters, as relative paths (`clips/n-a0-guns.mp4`) |

What each layer of the document holds for one scene, `n-a0-guns`:

- **Core.** A Storytelling Moment, `moment_n-a0-guns`, whose summary is the scene in a sentence: a twenty-four-year-old artillery captain takes over the siege guns at Toulon and points at one fort.
- **`story-video:` node.** Title "Toulon Is There", overlay "Toulon · Autumn 1793", `video: "clip_n-a0-guns"`.
- **`script`.** The place, the action in one shot, the camera move, the one line Bonaparte speaks, the sound.
- **`production`.** The tool and model, the full prompt, and `take: 3`: the clip in the film is the third attempt.
- **`review`.** Verdict `ok`, fit 4 of 5, the transcript of what was heard (the speech recogniser wrote "Too long is there" for "Toulon is there"), and the reviewer's list of what in the picture differs from the script.
- **Edge.** A cut to `n-a0-assault`.

Three scenes later `n-a0-barras` has two choice edges, "Refuse Barras and keep clean hands" and "Send for the cannon and fire on the crowd", and the film divides.

The same document, with nothing changed, drives three things: the player page, the per-viewer download in the Inkfork app (which calls `pathDocument` and joins the clips), and `ncp-video check` in this repository's tests. `examples/outline` shows the opposite end of the range: seven of the same scenes described in a hand-written outline of forty lines, with the videos as URLs on a website and none of the optional parts.

## 5. What this is not

- It is not a Storyform. It says nothing about Throughlines, Dynamics or Storybeats, and it gives none of the guardrails the paper describes. A document can carry a `dramatica:` profile next to it; this code would neither read nor disturb it.
- It is not a production record. Schedules, budgets and crew belong in a production model such as MovieLabs OMC, as the NCP repository itself says.
- It is not live. Choices are fixed edges between clips that already exist. A system that generates the next scene from free input, as Play Mode does for text, could write its scenes into this format as it goes, and its viewers' paths would be valid path documents, but nothing here does the generating.
- It is not an official NCP extension. The namespace is this project's own.
