#!/usr/bin/env node
/**
 * Runs every measurement the repository makes about itself and writes
 * eval/results.md.
 *
 *   node eval/run.ts            (or: npm run eval)
 *   node eval/run.ts --times 50 --seed 1 --runs 3
 *
 * Everything but the join timings is the same on every run with the same
 * seed. The timings need ffmpeg and the clips of examples/mixed, which are
 * built here if they are missing; without ffmpeg that section is left out
 * and says so.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NAMESPACE, pathDocument, read, routes, stats } from "../src/index.ts";
import type { Document, Node, VideoStory } from "../src/index.ts";
import { fromTwee, textOf, toTwee } from "../src/twee.ts";
import { layers } from "../src/validate.ts";
import { inject, table } from "../tools/faults.ts";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const argv = process.argv.slice(2);
const number = (name: string, otherwise: number) => (argv.includes(name) ? Number(argv[argv.indexOf(name) + 1]) : otherwise);
const TIMES = number("--times", 50);
const SEED = number("--seed", 1);
const RUNS = number("--runs", 3);

const STORIES = [
  { key: "napoleon", from: "Inkfork: generated clips, written and reviewed scene by scene" },
  { key: "outline", from: "a hand-written outline over clips streamed from a web host" },
  { key: "twee", from: "a Twine story written by hand in Twee 3; no video" },
  { key: "mixed", from: "an outline over clips in three codecs, an HLS stream, an upright silent clip and a scene with none" },
].map((s) => {
  const file = path.join("examples", s.key, "story.ncp.json");
  const doc: Document = JSON.parse(fs.readFileSync(path.join(ROOT, file), "utf8"));
  return { ...s, file, doc, video: read(doc)! };
});

const out: string[] = [];
const say = (...lines: string[]) => out.push(...lines, "");
const clean = (l: ReturnType<typeof layers>) => !(l.core.length + l.link.length + l.shape.length + l.graph.length);
const one = (n: number) => `${Math.round(n * 10) / 10}`;
const span = (r: { least: number; median: number; most: number }, show: (n: number) => string = one) => (r.least === r.most ? show(r.least) : `${show(r.least)}–${show(r.most)} (${show(r.median)})`);
const percent = (n: number) => `${Math.round(n * 100)}%`;
const version = (cmd: string, args: string[]) => {
  const run = spawnSync(cmd, args, { encoding: "utf8" });
  return run.status === 0 ? (run.stdout || run.stderr).split("\n")[0].trim() : null;
};
const ffmpeg = version("ffmpeg", ["-version"]);
const python = version("python3", ["--version"]);

say("# Results", `Written by \`node eval/run.ts\` (\`npm run eval\`). Do not edit by hand; run it again.`);
say(
  `- Fault trials: ${TIMES} per fault per story, seed ${SEED}`,
  `- Node ${process.version}; ${python ?? "python3 not found"}; ${ffmpeg ? ffmpeg.replace(/ Copyright.*/, "") : "ffmpeg not found"}`,
  `- ${os.cpus()[0]?.model ?? "unknown processor"}, ${os.platform()} ${os.arch()}`,
);

// ---------------------------------------------------------------- 1. the stories

say("## 1. The stories", "Four documents from four kinds of source. Every one passes all four layers of `ncp-video check`.");
say(
  "| Story | Made from | Scenes | Decisions | Endings | Video (s) | Passes |",
  "|---|---|--:|--:|--:|--:|---|",
  ...STORIES.map((s) => {
    const st = stats(s.video);
    return `| \`${s.key}\` | ${s.from} | ${st.scenes} | ${st.decisions} | ${st.endings} | ${st.seconds ? one(st.seconds) : "–"} | ${clean(layers(s.doc)) ? "yes" : "NO"} |`;
  }),
);

// ---------------------------------------------------------------- 2. routes

say(
  "## 2. Routes",
  "Every route from the entry to an ending that passes no scene twice (`ncp-video stats`). Ranges are least–most with the median in brackets. The share is of the footage where clips are timed, of the scenes where they are not.",
);
let allRoutes = 0;
let goodPaths = 0;
say(
  "| Story | Routes | Endings reached | Scenes per route | Choices per route | Seconds per route | One viewing sees | Path documents that pass |",
  "|---|--:|--:|--:|--:|--:|--:|--:|",
  ...STORIES.map((s) => {
    const st = stats(s.video);
    const all = routes(s.video).routes;
    const good = all.filter((r) => clean(layers(pathDocument(s.doc, r.nodes, { at: "2026-01-01T00:00:00.000Z" })))).length;
    allRoutes += all.length;
    goodPaths += good;
    return `| \`${s.key}\` | ${st.routes} | ${st.endingsReached} of ${st.endings} | ${span(st.perRoute.scenes)} | ${span(st.perRoute.choices)} | ${st.seconds && !st.untimed ? span(st.perRoute.seconds) : "–"} | ${span(st.perRoute.share, percent)} | ${good} of ${all.length} |`;
  }),
);
say(`Each of the ${allRoutes} routes was written out as a path document and put through the same four layers as a whole story: ${goodPaths} of ${allRoutes} pass.`);

// ---------------------------------------------------------------- 3. faults

const tallies = inject(STORIES.map((s) => ({ name: s.key, doc: s.doc })), TIMES, SEED);
const inPayload = tallies.filter((t) => t.where === "link" || t.where === "shape" || t.where === "graph");
const count = (rows: typeof tallies, by: (t: (typeof tallies)[0]) => number) => rows.filter((t) => by(t) > 0).length;
const fully = (rows: typeof tallies, by: (t: (typeof tallies)[0]) => number) => rows.filter((t) => by(t) === t.trials).length;
say(
  "## 3. Which check catches what",
  `Each fault is one piece of damage of a named kind, put into a valid document at a place picked at random (\`tools/faults.ts\`). A cell says in how many trials that layer reported anything: "all", a count, or "–" for none. A fault with fewer trials found nowhere to act in some story (a story with no cuts cannot be given two).`,
);
say(table(tallies));
say(
  `Of the ${inPayload.length} kinds of damage inside the payload or in its tie to the envelope:`,
  "",
  `- the NCP Core schema reports ${count(inPayload, (t) => t.core)};`,
  `- the link check reports ${count(inPayload, (t) => t.link)};`,
  `- the extension schema reports ${count(inPayload, (t) => t.shape)};`,
  `- the graph check reports ${count(inPayload, (t) => t.graph)};`,
  `- at least one layer reports ${count(inPayload, (t) => t.caught)}, and ${fully(inPayload, (t) => t.caught)} of them in every trial.`,
  "",
  `The ${tallies.filter((t) => t.where === "envelope").length} envelope faults are the control: the Core schema reports ${fully(tallies.filter((t) => t.where === "envelope"), (t) => t.core)} of them in every trial and no other layer reports any. The ${tallies.filter((t) => t.where === "beyond").length} "beyond" faults are damage that no check on a document alone can see (a file that is not where the document says; two scenes that name each other's Moment); ${count(tallies.filter((t) => t.where === "beyond"), (t) => t.caught)} of them are caught, and they are listed so the misses are on the record.`,
);

// ---------------------------------------------------------------- 4. a second reader

say("## 4. A second reader", "`tools/reader.py` shares no code with the library and uses only Python's standard library. It reads the title and Storytelling Moments as a tool that knows only NCP Core would, then works out the routes from `entry`, `nodes` and `edges` on its own.");
if (!python) say("python3 was not found, so this section was not run.");
else {
  const run = spawnSync("python3", [path.join(ROOT, "tools/reader.py"), ...STORIES.map((s) => path.join(ROOT, s.file))], { encoding: "utf8", maxBuffer: 1 << 28 });
  if (run.status !== 0) throw new Error(`tools/reader.py failed: ${run.stderr}`);
  const theirs = run.stdout.trim().split("\n").map((l) => JSON.parse(l));
  let agree = 0;
  say(
    "| Story | Title read from Core | Moments | Routes: TypeScript | Routes: Python | Same routes, scene for scene | Seconds agree |",
    "|---|---|--:|--:|--:|---|---|",
    ...STORIES.map((s, i) => {
      const mine = routes(s.video).routes.map((r) => r.nodes.join(">")).sort();
      const st = stats(s.video);
      const t = theirs[i];
      const same = JSON.stringify(mine) === JSON.stringify([...t.story.route_list].sort());
      const seconds = Math.abs(t.story.seconds - st.seconds) < 0.01 && Math.abs(t.story.least_seconds - st.perRoute.seconds.least) < 0.01 && Math.abs(t.story.most_seconds - st.perRoute.seconds.most) < 0.01;
      if (same && seconds && t.core.title === s.doc.story.title && t.story.scenes === st.scenes && t.story.decisions === st.decisions && t.story.endings === st.endings) agree++;
      return `| \`${s.key}\` | ${t.core.title} | ${t.core.moments} | ${mine.length} | ${t.story.routes} | ${same ? "yes" : "NO"} | ${st.seconds ? (seconds ? "yes" : "NO") : "–"} |`;
    }),
  );
  say(`The two readers agree on scenes, decisions, endings and the full list of routes for ${agree} of ${STORIES.length} stories.`);
}

// ---------------------------------------------------------------- 5. Twee and back

say(
  "## 5. Through Twee and back",
  "Each story is written out as Twee 3 (`ncp-video to-twee`) and read back in (`from-twee`). Twee holds passages, links and text. The table says what comes back the same and counts what does not come back at all.",
);
const lostKeys = (n: Node) => Object.keys(n).filter((k) => !["id", "summary", "ending", "moment"].includes(k) && (n as unknown as Record<string, unknown>)[k] != null);
say(
  "| Story | Entry and scenes | Edges, kinds and labels | Text | Scene fields lost | Assets lost | Story-level fields lost |",
  "|---|---|---|---|--:|--:|---|",
  ...STORIES.map((s) => {
    const back: VideoStory = fromTwee(toTwee(s.doc)).video;
    const scenes = back.entry === s.video.entry && JSON.stringify(back.nodes.map((n) => [n.id, !!n.ending])) === JSON.stringify(s.video.nodes.map((n) => [n.id, !!n.ending]));
    const edges = JSON.stringify(back.edges.map((e) => [e.from, e.to, e.kind, e.label ?? null])) === JSON.stringify(s.video.edges.map((e) => [e.from, e.to, e.kind, e.label ?? null]));
    const text = JSON.stringify(back.nodes.map(textOf)) === JSON.stringify(s.video.nodes.map(textOf));
    const fields = new Map<string, number>();
    for (const n of s.video.nodes) for (const k of lostKeys(n)) fields.set(k, (fields.get(k) ?? 0) + 1);
    const top = Object.keys(s.video).filter((k) => !["entry", "nodes", "edges", "assets"].includes(k));
    const total = [...fields.values()].reduce((a, b) => a + b, 0);
    return `| \`${s.key}\` | ${scenes ? "same" : "DIFFERENT"} | ${edges ? "same" : "DIFFERENT"} | ${text ? "same" : "DIFFERENT"} | ${total}${total ? ` (${[...fields].map(([k, n]) => `${k} ${n}`).join(", ")})` : ""} | ${s.video.assets.length} | ${top.join(", ") || "–"} |`;
  }),
);
say("The graph and the text survive; everything that makes the story a film does not. That difference is what `story-video:` holds and Twee has no place for. `follows` on an edge (whether a choice keeps to the source or leaves it) is lost as well, and so are scene titles when the passage is named by id.");

// ---------------------------------------------------------------- 6. leaving other data alone

say("## 6. Leaving other data alone");
{
  const profile = JSON.parse(fs.readFileSync(path.join(ROOT, "test/fixtures/dramatica-profile.json"), "utf8"));
  const doc = structuredClone(STORIES[0].doc);
  doc.profiles.push(profile.declaration);
  doc.payloads["dramatica:"] = profile.payload;
  const before = JSON.stringify(doc);
  const valid = clean(layers(doc));
  const video = read(doc)!;
  const all = routes(video).routes;
  const taken = all.map((r) => pathDocument(doc, r.nodes, { at: "2026-01-01T00:00:00.000Z" }));
  stats(video);
  toTwee(doc);
  const untouched = JSON.stringify(doc) === before;
  const others = Object.keys(doc.payloads).filter((k) => k !== NAMESPACE);
  const alone = taken.every((t) => Object.keys(t.payloads).join() === NAMESPACE && !t.profiles.length && t.extensions.length === 1);
  say(
    `The Napoleon document already carries a payload from the tool that wrote it (\`inkfork-branching:\`). NCP's own example \`dramatica:\` profile was added beside it, giving ${others.length} payloads that are not ours (${others.map((k) => `\`${k}\``).join(", ")}).`,
    "",
    `- The document with the Storyform added passes all four layers: ${valid ? "yes" : "NO"}.`,
    `- After reading it, counting its routes, writing it as Twee and taking all ${all.length} paths through it, the source serialises to the same ${before.length.toLocaleString("en")} bytes: ${untouched ? "yes" : "NO"}.`,
    `- The story read from it is the same as without the profile: ${JSON.stringify(video) === JSON.stringify(STORIES[0].video) ? "yes" : "NO"}.`,
    `- Each of the ${all.length} path documents carries only the \`${NAMESPACE}\` payload, declares only that extension, and names the source document in \`paths[0].of\`: ${alone ? "yes" : "NO"}. This is by design: a path document is a new document about one viewing, and the other payloads describe the whole story and stay with it.`,
  );
}

// ---------------------------------------------------------------- 7. joining a path into one file

say("## 7. Joining a path into one file", `\`ncp-video path --mp4\` joins the clips of a route. When every clip is encoded alike the streams are copied; otherwise they are fitted to the first clip and encoded once. Times are wall-clock for the whole command, the median of ${RUNS} runs.`);
if (!ffmpeg) say("ffmpeg was not found, so this section was not run.");
else {
  const cli = (...args: string[]) => spawnSync(process.execPath, [path.join(ROOT, "cli.ts"), ...args], { encoding: "utf8" });
  const mixed = STORIES.find((s) => s.key === "mixed")!;
  if (!fs.existsSync(path.join(ROOT, "examples/mixed/clips/open.mp4"))) {
    const made = spawnSync("sh", [path.join(ROOT, "examples/mixed/make-clips.sh")], { encoding: "utf8" });
    if (made.status !== 0) throw new Error(`could not build the mixed clips: ${made.stderr}`);
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ncp-video-eval-"));
  // Four clips encoded alike, for the case where nothing needs re-encoding.
  const alike = path.join(tmp, "alike");
  fs.mkdirSync(alike);
  for (let i = 1; i <= 4; i++) {
    spawnSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30:duration=4", "-f", "lavfi", "-i", `sine=frequency=${220 * i}:sample_rate=48000:duration=4`, "-vf", `hue=h=${i * 80}`, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-ac", "2", "-shortest", path.join(alike, `${i}.mp4`)]);
  }
  if (cli("pack", alike, "--probe").status !== 0) throw new Error("could not pack the matched clips");
  const alikeDoc: Document = JSON.parse(fs.readFileSync(path.join(alike, "story.ncp.json"), "utf8"));

  const kinds = (video: VideoStory, nodes: string[]) => {
    const what = nodes.map((id) => {
      const n = video.nodes.find((x) => x.id === id)!;
      const a = video.assets.find((x) => x.id === n.video);
      return a ? `${a.uri.split(".").pop()} ${a.width}×${a.height}` : "no video";
    });
    return what.every((w) => w === what[0]) ? `${what.length} × ${what[0]}` : what.join(", ");
  };
  const rows: string[] = [];
  const time = (label: string, file: string, video: VideoStory, nodes: string[]) => {
    const expected = nodes.reduce((sum, id) => sum + (video.assets.find((a) => a.id === video.nodes.find((n) => n.id === id)!.video)?.seconds ?? 0), 0);
    const took: number[] = [];
    let how = "";
    let got = 0;
    for (let i = 0; i < RUNS; i++) {
      const mp4 = path.join(tmp, `${label}-${i}.mp4`);
      const start = process.hrtime.bigint();
      const run = cli("path", file, nodes.join(","), "--mp4", mp4);
      took.push(Number(process.hrtime.bigint() - start) / 1e9);
      if (run.status !== 0) throw new Error(`joining ${nodes.join(",")} failed: ${run.stderr}`);
      how = /re-encoded|copied/.exec(run.stdout)?.[0] ?? "?";
      got = read(JSON.parse(fs.readFileSync(mp4.replace(/\.mp4$/, ".ncp.json"), "utf8")))!.assets.find((a) => a.id === "path-render")!.seconds!;
    }
    took.sort((a, b) => a - b);
    rows.push(`| \`${label}\` | ${kinds(video, nodes)} | ${how} | ${one(expected)} | ${one(got)} | ${Math.abs(got - expected) < 0.5 ? "yes" : "NO"} | ${took[took.length >> 1].toFixed(2)} |`);
  };
  routes(mixed.video).routes.forEach((r, i) => time(`mixed-${i + 1}`, path.join(ROOT, mixed.file), mixed.video, r.nodes));
  time("alike", path.join(alike, "story.ncp.json"), read(alikeDoc)!, read(alikeDoc)!.nodes.map((n) => n.id));
  fs.rmSync(tmp, { recursive: true });
  say("| Route | Clips, in order | How joined | Clips add up to (s) | Joined file (s) | Within 0.5 s | Time (s) |", "|---|---|---|--:|--:|---|--:|", ...rows);
  say("The clips are short test patterns made by `examples/mixed/make-clips.sh`, so the times show that mismatched clips join at all and what a copy saves; they are not a measure of long or camera-shot footage. A scene with no video is passed over in the joined file.");
}

fs.writeFileSync(path.join(ROOT, "eval/results.md"), out.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n");
console.log(`eval/results.md written (${out.length} lines)`);
