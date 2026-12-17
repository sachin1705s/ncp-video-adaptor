#!/usr/bin/env node
/**
 * ncp-video: the story-video extension from the command line.
 *
 *   pack <folder>          a folder of videos becomes story.ncp.json
 *   check <doc>            is this a valid NCP document with a playable story-video payload?
 *   show <doc>             the scenes and what follows what, as text
 *   stats <doc>            every route through the story, counted and measured
 *   from-twee <file.twee>  a Twine story (Twee 3) becomes story.ncp.json
 *   to-twee <doc>          the story's graph and text as Twee 3
 *   path <doc> <ids>       one viewing as its own document, and as one MP4 with --mp4
 *   play <folder>          serve a folder and its player on localhost
 *
 * Node 22.18 or later runs this file as it is. `pack --probe` and
 * `path --mp4` use ffprobe and ffmpeg when they are installed.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NAMESPACE, assemble, mimeOf, pathDocument, read, reel, stats, wrap, ways } from "./src/index.ts";
import { documentFromTwee, toTwee } from "./src/twee.ts";
import { fileProblems, problems } from "./src/validate.ts";
import type { Asset, Document, Outline, OutlineScene, VideoStory } from "./src/index.ts";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PLAYER = path.join(HERE, "player", "index.html");
const VIDEO = /\.(mp4|m4v|webm|mov|mkv)$/i;
const IMAGE = /\.(jpe?g|png|webp|avif)$/i;
const AUDIO = /\.(mp3|wav|m4a|ogg|flac)$/i;
const SUBS = /\.(vtt|srt)$/i;

const [command, ...rest] = process.argv.slice(2);
const flags: Record<string, string | true> = {};
const args: string[] = [];
for (let i = 0; i < rest.length; i++) {
  if (!rest[i].startsWith("--")) args.push(rest[i]);
  else if (i + 1 < rest.length && !rest[i + 1].startsWith("--") && !["player", "probe", "hash", "json", "files"].includes(rest[i].slice(2))) flags[rest[i].slice(2)] = rest[++i];
  else flags[rest[i].slice(2)] = true;
}
const flag = (name: string) => (typeof flags[name] === "string" ? (flags[name] as string) : undefined);

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function load(file: string): Document {
  if (!file) fail("Give the path of an NCP document (a .json file).");
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    fail(`Could not read ${file}: ${(e as Error).message}`);
  }
}

const isUrl = (uri: string) => /^[a-z][a-z0-9+.-]*:\/\//i.test(uri);
const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "scene";
const natural = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });

// ---------------------------------------------------------------- pack

function probe(file: string): Partial<Asset> {
  const out = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height", "-of", "json", file], { encoding: "utf8" });
  if (out.status !== 0) return {};
  try {
    const info = JSON.parse(out.stdout);
    const picture = (info.streams ?? []).find((s: { codec_type: string }) => s.codec_type === "video");
    const seconds = Number(info.format?.duration);
    return {
      ...(seconds > 0 ? { seconds: Math.round(seconds * 1000) / 1000 } : {}),
      ...(picture?.width ? { width: picture.width, height: picture.height } : {}),
    };
  } catch {
    return {};
  }
}

/** Every file under a folder, as paths relative to it with forward slashes. */
function filesIn(folder: string, under = ""): string[] {
  const found: string[] = [];
  for (const entry of fs.readdirSync(path.join(folder, under), { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
    const rel = under ? `${under}/${entry.name}` : entry.name;
    if (entry.isDirectory()) found.push(...filesIn(folder, rel));
    else found.push(rel);
  }
  return found.sort(natural);
}

function pack(folder: string) {
  if (!folder || !fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) fail("Give a folder that holds the videos.");
  const files = filesIn(folder);
  const stem = (file: string) => file.replace(/\.[^./]+$/, "");
  const beside = (video: string, kind: RegExp) => files.filter((f) => kind.test(f) && stem(f) === stem(video));

  // An outline says how the scenes join. Without one the videos play in the order of their names.
  const outlineFile = flag("outline") ?? (fs.existsSync(path.join(folder, "outline.json")) ? path.join(folder, "outline.json") : undefined);
  let outline: Outline;
  if (outlineFile) {
    outline = JSON.parse(fs.readFileSync(outlineFile, "utf8"));
    if (!Array.isArray(outline.scenes) || !outline.scenes.length) fail(`${outlineFile} has no "scenes".`);
  } else {
    const videos = files.filter((f) => VIDEO.test(f));
    if (!videos.length) fail(`No videos in ${folder} and no outline.json. Nothing to pack.`);
    const ids = new Set<string>();
    const scenes: OutlineScene[] = videos.map((video) => {
      let id = slug(stem(video));
      while (ids.has(id)) id += "-2";
      ids.add(id);
      return { id, title: path.basename(stem(video)).replace(/^[\d\s._-]+(?=\S)/, "").replace(/[_-]+/g, " "), video };
    });
    scenes.forEach((s, i) => i + 1 < scenes.length && (s.next = scenes[i + 1].id));
    outline = { scenes };
  }
  // Files with the same name as a scene's video are its poster, its sound and its subtitles.
  for (const s of outline.scenes) {
    if (!s.video || isUrl(s.video)) continue;
    if (!files.includes(s.video)) fail(`Scene "${s.id}": there is no file ${s.video} in ${folder}.`);
    s.poster ??= beside(s.video, IMAGE)[0];
    if (!s.audio) s.audio = beside(s.video, AUDIO);
    if (!s.subtitles) s.subtitles = beside(s.video, SUBS);
  }

  const describe = (uri: string, kind: Asset["kind"]): Partial<Asset> => {
    if (isUrl(uri)) return {};
    const file = path.join(folder, uri);
    return {
      bytes: fs.statSync(file).size,
      ...(flags.probe && (kind === "video" || kind === "audio") ? probe(file) : {}),
      ...(flags.hash ? { sha256: createHash("sha256").update(fs.readFileSync(file)).digest("hex") } : {}),
    };
  };
  const title = flag("title") ?? outline.title ?? path.basename(path.resolve(folder));
  const video = assemble(outline, describe);
  if (flags.player) video.playback = { ...video.playback, player: "index.html" };
  const doc = wrap(video, {
    id: outline.id ?? slug(title),
    title,
    logline: flag("logline") ?? outline.logline,
    by: { id: "ncp-video", name: "ncp-video pack", role: "adapter" },
  });
  const bad = problems(doc);
  if (bad.length) fail(`The story does not hold together:\n  ${bad.join("\n  ")}`);

  const json = JSON.stringify(doc, null, 1);
  const out = flag("out") ?? path.join(folder, "story.ncp.json");
  fs.writeFileSync(out, json);
  console.log(`${out}: ${video.nodes.length} scenes, ${video.edges.filter((e) => e.kind === "choice").length} choices, ${video.nodes.filter((n) => n.ending).length} endings, ${video.assets.length} files`);
  if (flags.player) {
    // The document is written into the page as well, so the folder plays when index.html is opened straight from disk.
    const page = fs.readFileSync(PLAYER, "utf8").replace("/*NCP*/null", () => json.replace(/</g, "\\u003c")).replace(/<title>[^<]*<\/title>/, () => `<title>${title.replace(/[<&]/g, "")}</title>`);
    fs.writeFileSync(path.join(folder, "index.html"), page);
    console.log(`${path.join(folder, "index.html")}: open it to watch`);
  }
}

// ---------------------------------------------------------------- show

function show(doc: Document) {
  const video = read(doc) ?? fail(`No ${NAMESPACE} payload in this document.`);
  const asset = new Map(video.assets.map((a) => [a.id, a]));
  const seconds = video.nodes.reduce((sum, n) => sum + ((n.video && asset.get(n.video)?.seconds) || 0), 0);
  console.log(`${doc.story.title}`);
  console.log(`${video.nodes.length} scenes, ${video.nodes.filter((n) => ways(video, n.id).length > 1).length} decisions, ${video.nodes.filter((n) => n.ending).length} endings${seconds ? `, ${Math.round(seconds)} s of video in all` : ""}\n`);
  for (const n of video.nodes) {
    const a = n.video ? asset.get(n.video) : undefined;
    console.log(`${n.id === video.entry ? ">" : " "} ${n.id}${n.title ? `  ${n.title}` : ""}${a ? `  [${a.uri}${a.seconds ? `, ${a.seconds} s` : ""}]` : "  [no video]"}${n.ending ? "  END" : ""}`);
    for (const e of ways(video, n.id)) console.log(`      ${e.kind === "cut" ? "then" : `"${e.label}"`} -> ${e.to}`);
  }
}

// ---------------------------------------------------------------- stats

function showStats(doc: Document) {
  const video = read(doc) ?? fail(`No ${NAMESPACE} payload in this document.`);
  const limit = flag("limit") ? Number(flag("limit")) : undefined;
  const s = stats(video, limit);
  if (flags.json) return void console.log(JSON.stringify(s, null, 1));
  const range = (r: { least: number; median: number; most: number }, show: (n: number) => string) => (r.least === r.most ? show(r.least) : `${show(r.least)} to ${show(r.most)} (median ${show(r.median)})`);
  const whole = (n: number) => `${Math.round(n * 10) / 10}`;
  const percent = (n: number) => `${Math.round(n * 100)}%`;
  console.log(`${doc.story.title ?? doc.story.id}`);
  console.log(`${s.scenes} scenes, ${s.decisions} decision${s.decisions === 1 ? "" : "s"}, ${s.endings} ending${s.endings === 1 ? "" : "s"}${s.seconds ? `, ${whole(s.seconds)} s of video` : ""}`);
  console.log(`${s.routes}${s.capped ? " or more" : ""} route${s.routes === 1 ? "" : "s"} from the entry to an ending without passing a scene twice`);
  console.log(`  endings reached     ${s.endingsReached} of ${s.endings}`);
  console.log(`  scenes on a route   ${s.scenesOnARoute} of ${s.scenes}`);
  console.log(`  scenes per route    ${range(s.perRoute.scenes, whole)}`);
  console.log(`  choices per route   ${range(s.perRoute.choices, whole)}`);
  if (s.seconds) console.log(`  seconds per route   ${range(s.perRoute.seconds, whole)}`);
  console.log(`  one viewing sees    ${range(s.perRoute.share, percent)} of the ${s.seconds ? "footage" : "scenes"}`);
  if (s.untimed) console.log(`  ${s.untimed} scene${s.untimed === 1 ? " has" : "s have"} a video with no length on record; the seconds leave ${s.untimed === 1 ? "it" : "them"} out (pack --probe reads lengths)`);
  if (s.capped) console.log(`  counting stopped at ${s.routes} routes; --limit raises it`);
}

// ---------------------------------------------------------------- path

interface Probe {
  key: string;
  width: number;
  height: number;
  seconds: number;
  sound: boolean;
}

function probeForJoin(src: string): Probe {
  const out = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_type,codec_name,width,height,r_frame_rate,pix_fmt,sample_rate,channels", "-of", "json", src], { encoding: "utf8" });
  if (out.error) fail("Joining a path into one file needs ffmpeg and ffprobe, and they were not found.");
  if (out.status !== 0) fail(`ffprobe could not read ${src}: ${out.stderr.trim()}`);
  const info = JSON.parse(out.stdout);
  const v = info.streams.find((s: { codec_type: string }) => s.codec_type === "video") ?? fail(`${src} has no picture.`);
  const a = info.streams.find((s: { codec_type: string }) => s.codec_type === "audio");
  return {
    key: [v.codec_name, v.width, v.height, v.r_frame_rate, v.pix_fmt, a?.codec_name, a?.sample_rate, a?.channels].join("|"),
    width: v.width,
    height: v.height,
    seconds: Number(info.format.duration) || 0,
    sound: !!a,
  };
}

/** The clips of a path as one MP4. Copies the streams when the clips all match; otherwise fits them to the first and encodes once. */
function join(sources: string[], out: string): "copied" | "re-encoded" {
  const probes = sources.map(probeForJoin);
  let run;
  if (probes.every((p) => p.key === probes[0].key)) {
    const list = `${out}.txt`;
    fs.writeFileSync(list, sources.map((s) => `file '${(isUrl(s) ? s : path.resolve(s)).replace(/'/g, "'\\''")}'`).join("\n"));
    run = spawnSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-protocol_whitelist", "file,http,https,tcp,tls", "-i", list, "-c", "copy", "-movflags", "+faststart", out], { encoding: "utf8" });
    fs.rmSync(list, { force: true });
  } else {
    const w = probes[0].width + (probes[0].width % 2);
    const h = probes[0].height + (probes[0].height % 2);
    const parts = probes.map((p, i) => {
      const picture = `[${i}:v]scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,format=yuv420p[v${i}]`;
      const sound = p.sound ? `[${i}:a]aresample=48000,aformat=channel_layouts=stereo[a${i}]` : `anullsrc=r=48000:cl=stereo,atrim=duration=${p.seconds || 1}[a${i}]`;
      return `${picture};${sound}`;
    });
    const filter = `${parts.join(";")};${probes.map((_, i) => `[v${i}][a${i}]`).join("")}concat=n=${probes.length}:v=1:a=1[v][a]`;
    run = spawnSync("ffmpeg", ["-loglevel", "error", "-y", ...sources.flatMap((s) => ["-i", s]), "-filter_complex", filter, "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-crf", "20", "-preset", "veryfast", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", out], { encoding: "utf8" });
  }
  if (run.status !== 0) fail(`ffmpeg could not join the clips: ${run.stderr.trim()}`);
  return probes.every((p) => p.key === probes[0].key) ? "copied" : "re-encoded";
}

function takePath(file: string, list: string) {
  const doc = load(file);
  const video = read(doc) ?? fail(`No ${NAMESPACE} payload in this document.`);
  const nodes = (list ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!nodes.length) fail("Give the scenes of the path in order, separated by commas.");
  const mp4 = flag("mp4");
  let render: Omit<Asset, "id" | "kind"> | undefined;
  const out = flag("out") ?? (mp4 ? mp4.replace(/\.[^.]+$/, "") + ".ncp.json" : path.join(path.dirname(file), "path.ncp.json"));
  let path_: Document;
  try {
    path_ = pathDocument(doc, nodes);
  } catch (e) {
    fail((e as Error).message);
  }
  if (mp4) {
    const clips = reel(video, nodes);
    if (!clips.length) fail("None of the scenes on this path has a video.");
    const how = join(clips.map((a) => (isUrl(a.uri) ? a.uri : path.join(path.dirname(file), a.uri))), mp4);
    const made = probeForJoin(mp4);
    render = { uri: path.relative(path.dirname(out), mp4).split(path.sep).join("/"), mime: mimeOf(mp4) ?? "video/mp4", bytes: fs.statSync(mp4).size, seconds: Math.round(made.seconds * 1000) / 1000, width: made.width, height: made.height };
    path_ = pathDocument(doc, nodes, { render });
    console.log(`${mp4}: ${clips.length} clips, ${Math.round(made.seconds)} s, ${how}`);
  }
  fs.writeFileSync(out, JSON.stringify(path_, null, 1));
  const taken = read(path_)!.paths![0];
  console.log(`${out}: ${nodes.length} scenes${taken.chose?.filter(Boolean).length ? `; chose ${taken.chose.filter(Boolean).map((c) => `"${c}"`).join(", then ")}` : ""}`);
}

// ---------------------------------------------------------------- play

function play(folder: string) {
  if (!folder || !fs.existsSync(folder)) fail("Give the folder that holds story.ncp.json and its videos.");
  const root = path.resolve(fs.statSync(folder).isDirectory() ? folder : path.dirname(folder));
  const port = Number(flag("port") ?? 4400);
  const types: Record<string, string> = { html: "text/html; charset=utf-8", json: "application/json", js: "text/javascript", css: "text/css" };
  http
    .createServer((req, res) => {
      let rel = decodeURIComponent((req.url ?? "/").split("?")[0]).replace(/^\/+/, "") || "index.html";
      let file = path.resolve(root, rel);
      if (file !== root && !file.startsWith(root + path.sep)) return void res.writeHead(403).end();
      // A folder that has no player of its own gets the one that ships here.
      if (rel === "index.html" && !fs.existsSync(file)) file = PLAYER;
      if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return void res.writeHead(404).end("not found");
      const size = fs.statSync(file).size;
      const type = types[file.split(".").pop() ?? ""] ?? mimeOf(file) ?? "application/octet-stream";
      const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
      if (range) {
        const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
        const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
        if (start > end || start >= size) return void res.writeHead(416, { "content-range": `bytes */${size}` }).end();
        res.writeHead(206, { "content-type": type, "accept-ranges": "bytes", "content-range": `bytes ${start}-${end}/${size}`, "content-length": end - start + 1 });
        return void fs.createReadStream(file, { start, end }).pipe(res);
      }
      res.writeHead(200, { "content-type": type, "accept-ranges": "bytes", "content-length": size });
      fs.createReadStream(file).pipe(res);
    })
    .listen(port, "127.0.0.1", () => console.log(`Playing ${root} at http://localhost:${port}  (Ctrl-C to stop)`));
}

// ---------------------------------------------------------------- run

if (command === "pack") pack(args[0]);
else if (command === "check") {
  const bad = [...problems(load(args[0])), ...(flags.files ? fileProblems(load(args[0]), path.dirname(args[0])) : [])];
  if (bad.length) fail(`${args[0]} has ${bad.length} problem${bad.length > 1 ? "s" : ""}:\n  ${bad.join("\n  ")}`);
  const video = read(load(args[0]))!;
  console.log(`${args[0]}: valid NCP Core 3.0.0-rc.1 with a playable ${NAMESPACE} payload (${video.nodes.length} scenes, ${video.nodes.filter((n) => n.ending).length} endings)${flags.files ? "; every file kept beside it is there and as recorded" : ""}`);
} else if (command === "show") show(load(args[0]));
else if (command === "stats") showStats(load(args[0]));
else if (command === "to-twee") {
  let twee: string;
  try {
    twee = toTwee(load(args[0]));
  } catch (e) {
    fail((e as Error).message);
  }
  if (flag("out")) fs.writeFileSync(flag("out")!, twee);
  else process.stdout.write(twee);
} else if (command === "from-twee") {
  if (!args[0] || !fs.existsSync(args[0])) fail("Give the path of a Twee file.");
  let doc: Document;
  try {
    doc = documentFromTwee(fs.readFileSync(args[0], "utf8"));
  } catch (e) {
    fail(`Could not read ${args[0]}: ${(e as Error).message}`);
  }
  const bad = problems(doc);
  if (bad.length) fail(`The story does not hold together:\n  ${bad.join("\n  ")}`);
  const out = flag("out") ?? path.join(path.dirname(args[0]), "story.ncp.json");
  fs.writeFileSync(out, JSON.stringify(doc, null, 1));
  const video = read(doc)!;
  console.log(`${out}: ${video.nodes.length} scenes, ${video.edges.filter((e) => e.kind === "choice").length} choices, ${video.nodes.filter((n) => n.ending).length} endings`);
} else if (command === "path") takePath(args[0], args[1]);
else if (command === "play") play(args[0]);
else {
  console.log(`ncp-video <command>

  pack <folder> [--title T] [--logline L] [--outline file] [--out file] [--player] [--probe] [--hash]
      Make story.ncp.json from a folder of videos. With an outline.json the
      scenes join as it says; without one they play in the order of their names.
      --player also writes index.html, --probe reads lengths and sizes with ffprobe.
  check <doc> [--files]
      Validate against NCP Core and the story-video schema, then check that
      every id resolves and the story can be played from its entry to an ending.
      --files also checks that each file kept beside the document is there,
      and has the size and SHA-256 the document records (pack --hash records them).
  show <doc>
      Print the scenes and what follows what.
  stats <doc> [--json] [--limit N]
      Count every route from the entry to an ending, and say how long each
      runs and how much of the footage one viewing sees.
  from-twee <file.twee> [--out file]
      Make story.ncp.json from a Twine story saved as Twee 3. Each passage is a
      scene and each link a choice; a passage tagged "cut" with one link goes straight on.
  to-twee <doc> [--out file]
      Write the story as Twee 3. Twee holds the graph and one text per scene;
      titles, videos, scripts and reviews stay behind.
  path <doc> <id,id,...> [--out file] [--mp4 file]
      Write one viewing as its own NCP document; --mp4 also joins its clips.
  play <folder> [--port 4400]
      Serve a folder and its player on localhost.`);
  if (command && command !== "help" && command !== "--help") process.exit(1);
}
