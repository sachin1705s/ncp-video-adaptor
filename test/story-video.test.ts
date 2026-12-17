import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { NAMESPACE, assemble, check, pathDocument, pathProblems, read, reel, routes, stats, ways, wrap } from "../src/index.ts";
import type { Document, Outline } from "../src/index.ts";
import { documentFromTwee, fromTwee, textOf, toTwee } from "../src/twee.ts";
import { fileProblems, layers, problems } from "../src/validate.ts";
import { FAULTS, inject } from "../tools/faults.ts";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const cli = (...args: string[]) => spawnSync(process.execPath, [path.join(ROOT, "cli.ts"), ...args], { encoding: "utf8" });
const json = (file: string) => JSON.parse(fs.readFileSync(file, "utf8"));
const outline: Outline = {
  title: "The Ferry",
  scenes: [
    { id: "dock", video: "dock.mp4", overlay: "Mandwa jetty · 11.40 pm", next: "seat" },
    { id: "seat", video: "seat.mp4", choices: [{ label: "Give up the seat", to: "walk" }, { label: "Take the seat", to: "crossing" }] },
    { id: "walk", video: "https://example.com/ferry/walk.m3u8" },
    { id: "crossing", summary: "No video yet; a player shows this scene as a card." },
  ],
};
const napoleon: Document = json(path.join(ROOT, "examples/napoleon/story.ncp.json"));
const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;

test("an outline becomes a payload that holds together", () => {
  const video = assemble(outline);
  assert.deepEqual(check(video), []);
  assert.equal(video.entry, "dock");
  assert.deepEqual(ways(video, "dock").map((e) => e.kind), ["cut"]);
  assert.deepEqual(ways(video, "seat").map((e) => e.label), ["Give up the seat", "Take the seat"]);
  assert.deepEqual(video.nodes.filter((n) => n.ending).map((n) => n.id), ["walk", "crossing"]);
  assert.equal(video.assets.find((a) => a.id === "video_walk")?.mime, "application/vnd.apple.mpegurl");
});

test("wrap gives every scene a Core Storytelling Moment and declares the extension", () => {
  const doc = wrap(assemble(outline), { id: "ferry", title: "The Ferry", at: "2026-01-01T00:00:00.000Z" });
  assert.equal(doc.storytelling_moments.length, 4);
  assert.deepEqual(doc.extensions, [{ namespace: NAMESPACE, version: "1.0.0", schema: "urn:story-video:1.0.0" }]);
  assert.equal(read(doc)?.nodes[0].moment, doc.storytelling_moments[0].id);
  assert.equal(read({ payloads: doc.payloads, extensions: [] }), null, "an undeclared payload is not read");
});

test("the outline example packs to the document that is checked in", () => {
  const video = assemble(json(path.join(ROOT, "examples/outline/outline.json")));
  assert.deepEqual(check(video), []);
  assert.deepEqual(read(json(path.join(ROOT, "examples/outline/story.ncp.json")))!.edges, video.edges);
});

test("check names what is broken", () => {
  const video = assemble(outline);
  video.edges.push({ from: "seat", to: "nowhere", kind: "choice", label: " " });
  video.nodes.push({ id: "island", ending: true });
  video.nodes[0].video = "missing";
  const bad = check(video).join("\n");
  assert.match(bad, /goes to "nowhere", which is not a node/);
  assert.match(bad, /has no label/);
  assert.match(bad, /"island" cannot be reached/);
  assert.match(bad, /video "missing" is not an asset/);
});

test("a story with a loop and no way out is refused", () => {
  const video = assemble({ scenes: [{ id: "a", next: "b" }, { id: "b", next: "a" }] });
  assert.match(check(video).join("\n"), /no ending can be reached from node "a"/);
});

test("the Napoleon film: 54 scenes, 8 endings, nothing wrong", () => {
  const video = read(napoleon)!;
  assert.deepEqual(check(video), []);
  assert.equal(video.nodes.length, 54);
  assert.equal(video.nodes.filter((n) => n.ending).length, 8);
  assert.ok(napoleon.payloads["inkfork-branching:"], "another tool's payload travels in the same document");
});

test("a path is a linear document of its own and remembers what was chosen", () => {
  const video = read(napoleon)!;
  const nodes = ["n-a0-map", "n-a0-guns", "n-a0-assault", "n-a0-barras", "n-t0-bridge", "n-e0-sultan"];
  assert.deepEqual(pathProblems(video, nodes), []);
  assert.equal(reel(video, nodes).length, 6);
  const doc = pathDocument(napoleon, nodes, { at: "2026-01-01T00:00:00.000Z", render: { uri: "my-path.mp4" } });
  const taken = read(doc)!;
  assert.deepEqual(check(taken), []);
  assert.ok(taken.edges.every((e) => e.kind === "cut"));
  assert.equal(taken.paths![0].chose![3], "Refuse Barras and keep clean hands");
  assert.equal(taken.paths![0].of, napoleon.document.id);
  assert.equal(doc.storytelling_moments.length, 6);
  assert.equal(pathDocument(napoleon, nodes).document.id, doc.document.id, "the same path always has the same id");
  assert.throws(() => pathDocument(napoleon, ["n-a0-map", "n-e0-sultan"]), /nothing leads from/);
});

test("cli: check accepts the examples and refuses a broken document", () => {
  assert.equal(cli("check", path.join(ROOT, "examples/napoleon/story.ncp.json")).status, 0);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ncp-video-"));
  const broken = structuredClone(napoleon);
  read(broken)!.entry = "nope";
  fs.writeFileSync(path.join(dir, "broken.json"), JSON.stringify(broken));
  const run = cli("check", path.join(dir, "broken.json"));
  assert.equal(run.status, 1);
  assert.match(run.stderr, /entry "nope" is not a node/);
  fs.rmSync(dir, { recursive: true });
});

test("cli: a folder of videos packs, plays in name order, and a path joins into one file", { skip: !hasFfmpeg && "ffmpeg is not installed" }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ncp-video-"));
  // Three clips that do not match each other: different sizes, one without sound.
  const clip = (name: string, size: string, sound: boolean) =>
    spawnSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "lavfi", "-i", `testsrc=size=${size}:rate=24:duration=1`, ...(sound ? ["-f", "lavfi", "-i", "sine=frequency=440:duration=1"] : []), "-pix_fmt", "yuv420p", "-shortest", path.join(dir, name)]);
  clip("01 arrival.mp4", "320x180", true);
  clip("02 the door.mp4", "320x240", false);
  clip("10 morning.mp4", "320x180", true);
  fs.writeFileSync(path.join(dir, "02 the door.vtt"), "WEBVTT\n\n00:00.000 --> 00:01.000\nThe door.\n");

  const packed = cli("pack", dir, "--title", "Three clips", "--probe", "--player");
  assert.equal(packed.status, 0, packed.stderr);
  const doc: Document = json(path.join(dir, "story.ncp.json"));
  const video = read(doc)!;
  assert.deepEqual(video.nodes.map((n) => n.id), ["01-arrival", "02-the-door", "10-morning"]);
  assert.equal(video.nodes[1].title, "the door");
  assert.equal(video.nodes[1].subtitles?.length, 1);
  assert.equal(video.assets[0].width, 320);
  assert.ok(fs.readFileSync(path.join(dir, "index.html"), "utf8").includes('"story-video:"'));

  const out = path.join(dir, "mine.mp4");
  const run = cli("path", path.join(dir, "story.ncp.json"), "01-arrival,02-the-door,10-morning", "--mp4", out);
  assert.equal(run.status, 0, run.stderr);
  const taken = read(json(path.join(dir, "mine.ncp.json")))!;
  const render = taken.assets.find((a) => a.id === taken.paths![0].render)!;
  assert.equal(render.uri, "mine.mp4");
  assert.ok(render.seconds! > 2.5 && render.seconds! < 3.5, `joined length ${render.seconds}`);
  fs.rmSync(dir, { recursive: true });
});

test("each layer answers for itself, and the link between payload and envelope is checked", () => {
  assert.deepEqual(layers(napoleon), { core: [], link: [], shape: [], graph: [] });
  const doc = structuredClone(napoleon);
  read(doc)!.nodes[0].moment = "nope";
  read(doc)!.edges[0].to = "nowhere";
  const found = layers(doc);
  assert.deepEqual(found.core, []);
  assert.deepEqual(found.shape, []);
  assert.match(found.link.join("\n"), /moment "nope" is not a Storytelling Moment/);
  assert.match(found.graph.join("\n"), /goes to "nowhere"/);
  assert.equal(problems(doc).length, found.link.length + found.graph.length);
  doc.extensions = [];
  assert.match(layers(doc).link[0], /does not declare the extension/);
});

test("every fault a check is meant to see is seen, and none of them by the Core schema alone", () => {
  const tallies = inject([{ name: "napoleon", doc: napoleon }], 5, 7);
  assert.equal(tallies.length, FAULTS.length);
  for (const t of tallies) {
    assert.ok(t.trials > 0, `${t.fault} found nowhere to act`);
    if (t.where === "beyond") assert.equal(t.caught, 0, `${t.fault} was not expected to be seen`);
    else assert.equal(t.caught, t.trials, `${t.fault} got past every layer`);
    if (t.where !== "envelope") assert.equal(t.core, 0, `${t.fault} is not something the Core schema can see`);
  }
});

test("routes: every way from the entry to an ending, each one a path that checks", () => {
  const video = read(napoleon)!;
  const all = routes(video).routes;
  const s = stats(video);
  assert.equal(s.routes, all.length);
  assert.equal(s.endingsReached, 8);
  assert.equal(new Set(all.map((r) => r.nodes.join(">"))).size, all.length, "no route is counted twice");
  for (const r of all) {
    assert.deepEqual(pathProblems(video, r.nodes), []);
    assert.deepEqual(read(pathDocument(napoleon, r.nodes))!.paths![0].chose, r.chose);
  }
  assert.ok(s.perRoute.share.least > 0 && s.perRoute.share.most < 1, "no single viewing sees everything");
  // A loop is walked out of, not round: a -> b -> (a | end) has one route.
  const loop = assemble({ scenes: [{ id: "a", next: "b" }, { id: "b", choices: [{ label: "Again", to: "a" }, { label: "Leave", to: "end" }] }, { id: "end" }] });
  assert.deepEqual(routes(loop).routes, [{ nodes: ["a", "b", "end"], chose: ["", "Leave"] }]);
  assert.equal(routes(video, 3).capped, true);
});

test("twee: a hand-written Twine story comes in with its loops, cuts and endings", () => {
  const twee = fs.readFileSync(path.join(ROOT, "examples/twee/water.twee"), "utf8");
  const { video, title, ifid } = fromTwee(twee);
  assert.equal(title, "Water at Half Past Six");
  assert.equal(ifid, "7C1E0B52-3A94-4D6F-9B1E-52A0C4D7E318");
  assert.deepEqual(check(video), []);
  assert.equal(video.entry, "twenty-five-past-six");
  assert.equal(video.nodes.find((n) => n.id === "the-stairs")?.title, "The stairs");
  // The four ways of writing a link, and a passage tagged as a cut.
  assert.deepEqual(ways(video, "the-stairs").map((e) => [e.label, e.to]), [["Up to the terrace", "the-terrace"], ["Down, to make sure the pump is really on", "the-switch"], ["Ask Kamat what the buckets are for", "Kamat"]]);
  assert.deepEqual(ways(video, "the-switch"), [{ from: "the-switch", to: "the-stairs", kind: "cut" }]);
  assert.equal(video.nodes.filter((n) => n.ending).length, 4);
  assert.ok(!video.nodes[0].summary!.includes("[["), "links are not left in the text");
  assert.deepEqual(layers(documentFromTwee(twee)), { core: [], link: [], shape: [], graph: [] });
  assert.deepEqual(read(json(path.join(ROOT, "examples/twee/story.ncp.json"))), read(documentFromTwee(twee)), "the checked-in document is this file read in");
  assert.throws(() => fromTwee(":: A\n[[B]]\n"), /links to "B", which is not a passage/);
});

test("twee: out and back keeps the graph and the text, and nothing else", () => {
  for (const doc of [napoleon, documentFromTwee(fs.readFileSync(path.join(ROOT, "examples/twee/water.twee"), "utf8"))]) {
    const before = read(doc)!;
    const after = fromTwee(toTwee(doc)).video;
    assert.equal(after.entry, before.entry);
    assert.deepEqual(after.nodes.map((n) => [n.id, textOf(n), !!n.ending]), before.nodes.map((n) => [n.id, textOf(n), !!n.ending]));
    assert.deepEqual(after.edges.map((e) => [e.from, e.to, e.kind, e.label]), before.edges.map((e) => [e.from, e.to, e.kind, e.label]));
    assert.deepEqual(after.assets, [], "Twee has nowhere to keep a video");
  }
});

test("another namespace's data is left exactly as it was", () => {
  const profile = json(path.join(ROOT, "test/fixtures/dramatica-profile.json"));
  const doc = structuredClone(napoleon);
  doc.profiles.push(profile.declaration);
  doc.payloads["dramatica:"] = profile.payload;
  assert.deepEqual(layers(doc), { core: [], link: [], shape: [], graph: [] }, "the document still validates with a Storyform beside the film");
  const before = JSON.stringify(doc);
  const video = read(doc)!;
  const route = routes(video).routes[0].nodes;
  const taken = pathDocument(doc, route, { at: "2026-01-01T00:00:00.000Z" });
  stats(video);
  toTwee(doc);
  assert.equal(JSON.stringify(doc), before, "reading, walking and taking a path change nothing in the source");
  assert.deepEqual(video, read(napoleon), "the story reads the same with or without the profile");
  // A path document is a new document about one viewing: it carries its own payload and declares nothing else.
  assert.deepEqual(Object.keys(taken.payloads), [NAMESPACE]);
  assert.deepEqual(taken.profiles, []);
  assert.deepEqual(taken.extensions.map((e) => e.namespace), [NAMESPACE]);
  assert.equal(read(taken)!.paths![0].of, doc.document.id, "and names the document that holds the rest");
  assert.deepEqual(layers(taken), { core: [], link: [], shape: [], graph: [] });
});

test("check --files: a file that is gone, the wrong size or changed is noticed", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ncp-video-"));
  fs.writeFileSync(path.join(dir, "a.mp4"), "first clip");
  fs.writeFileSync(path.join(dir, "b.mp4"), "second clip");
  assert.equal(cli("pack", dir, "--hash").status, 0);
  const file = path.join(dir, "story.ncp.json");
  const doc: Document = json(file);
  assert.match(read(doc)!.assets[0].sha256!, /^[0-9a-f]{64}$/);
  assert.deepEqual(fileProblems(doc, dir), []);
  assert.equal(cli("check", file, "--files").status, 0);
  fs.writeFileSync(path.join(dir, "a.mp4"), "first clap");
  assert.match(fileProblems(doc, dir).join("\n"), /a\.mp4 is not the file the document's SHA-256 was taken from/);
  fs.writeFileSync(path.join(dir, "a.mp4"), "longer than it was");
  assert.match(fileProblems(doc, dir).join("\n"), /a\.mp4 is 18 bytes, and the document says 10/);
  fs.rmSync(path.join(dir, "b.mp4"));
  assert.match(fileProblems(doc, dir).join("\n"), /there is no file b\.mp4/);
  assert.equal(cli("check", file).status, 0, "without --files the document alone is checked");
  assert.equal(cli("check", file, "--files").status, 1);
  read(doc)!.assets[0].uri = "https://example.com/a.mp4";
  assert.equal(fileProblems(doc, dir).filter((m) => m.includes("a.mp4")).length, 0, "a URL is not looked for on disk");
  fs.rmSync(dir, { recursive: true });
});
