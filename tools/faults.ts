#!/usr/bin/env node
/**
 * Breaks valid documents in known ways and records which check notices.
 *
 *   node tools/faults.ts [doc ...] [--times 50] [--seed 1] [--json]
 *
 * Each fault is one small piece of damage of a named kind, done at a place
 * picked at random (from a seeded generator, so a run can be repeated). After
 * each one the document goes through the four layers in `src/validate.ts`,
 * and the layers that reported anything are counted.
 *
 * The faults are grouped by where the damage is:
 *   envelope  in the NCP Core fields around the payload
 *   link      in how the payload is tied to the envelope
 *   shape     a field of the payload that is missing, extra or not an allowed value
 *   graph     a payload of the right shape whose story does not hold together
 *   beyond    damage no check here is meant to see; counted so the misses are on the record
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NAMESPACE } from "../src/index.ts";
import type { Document, VideoStory } from "../src/index.ts";
import { layers } from "../src/validate.ts";
import type { Layers } from "../src/validate.ts";

export type Where = "envelope" | "link" | "shape" | "graph" | "beyond";
type Pick = <T>(from: T[]) => T;

export interface Fault {
  id: string;
  where: Where;
  what: string;
  /** Damages the document in place. Returns false when this document gives it nowhere to act. */
  apply: (doc: Document, video: VideoStory, pick: Pick) => boolean;
}

const GONE = "fault-no-such-id";
const outOf = (v: VideoStory, id: string) => v.edges.filter((e) => e.from === id);
const withCut = (v: VideoStory) => v.nodes.filter((n) => outOf(v, n.id).some((e) => e.kind === "cut"));
const withChoices = (v: VideoStory) => v.nodes.filter((n) => outOf(v, n.id).some((e) => e.kind === "choice"));
const choices = (v: VideoStory) => v.edges.filter((e) => e.kind === "choice");
/** Runs `act` on one item picked from `from`; nowhere to act when there is none. */
const on = <T>(from: T[], pick: Pick, act: (item: T) => void): boolean => {
  if (!from.length) return false;
  act(pick(from));
  return true;
};

export const FAULTS: Fault[] = [
  // ---- envelope
  { id: "story-no-id", where: "envelope", what: "the story has no id", apply: (d) => (delete (d.story as { id?: string }).id, true) },
  { id: "version-unknown", where: "envelope", what: "ncp_version is one Core does not have", apply: (d) => (((d as { ncp_version: string }).ncp_version = "9.9.9"), true) },
  { id: "moment-no-summary", where: "envelope", what: "a Storytelling Moment has no summary", apply: (d, _v, pick) => on(d.storytelling_moments, pick, (m) => delete (m as { summary?: string }).summary) },

  // ---- link
  { id: "extension-undeclared", where: "link", what: "the payload is there but the extension is not declared", apply: (d) => ((d.extensions = d.extensions.filter((e) => e.namespace !== NAMESPACE)), true) },
  { id: "payload-absent", where: "link", what: "the extension is declared but has no payload", apply: (d) => (delete d.payloads[NAMESPACE], true) },
  { id: "moment-unknown", where: "link", what: "a scene names a Storytelling Moment the document does not hold", apply: (_d, v, pick) => on(v.nodes, pick, (n) => (n.moment = GONE)) },

  // ---- shape
  { id: "edge-kind-unknown", where: "shape", what: "an edge is neither a cut nor a choice", apply: (_d, v, pick) => on(v.edges, pick, (e) => ((e as { kind: string }).kind = "jump")) },
  { id: "asset-kind-unknown", where: "shape", what: "an asset is of a kind the format does not have", apply: (_d, v, pick) => on(v.assets, pick, (a) => ((a as { kind: string }).kind = "hologram")) },
  { id: "asset-no-uri", where: "shape", what: "an asset does not say where its file is", apply: (_d, v, pick) => on(v.assets, pick, (a) => delete (a as { uri?: string }).uri) },
  { id: "field-unknown", where: "shape", what: "a scene carries a field the format does not define", apply: (_d, v, pick) => on(v.nodes, pick, (n) => ((n as unknown as { mood: string }).mood = "uneasy")) },
  { id: "choice-unlabelled", where: "shape", what: "a choice has no label at all", apply: (_d, v, pick) => on(choices(v), pick, (e) => delete e.label) },

  // ---- graph
  { id: "entry-unknown", where: "graph", what: "the story starts on a scene that does not exist", apply: (_d, v) => ((v.entry = GONE), true) },
  { id: "edge-to-unknown", where: "graph", what: "an edge leads to a scene that does not exist", apply: (_d, v, pick) => on(v.edges, pick, (e) => (e.to = GONE)) },
  { id: "edge-from-unknown", where: "graph", what: "an edge starts at a scene that does not exist", apply: (_d, v, pick) => on(v.edges, pick, (e) => (e.from = GONE)) },
  {
    id: "dead-end",
    where: "graph",
    what: "a scene leads nowhere and is not an ending",
    apply: (_d, v, pick) => on(v.nodes.filter((n) => outOf(v, n.id).length), pick, (n) => (v.edges = v.edges.filter((e) => e.from !== n.id))),
  },
  { id: "scene-unreachable", where: "graph", what: "a scene nothing leads to", apply: (_d, v) => (v.nodes.push({ id: "fault-island", ending: true }), true) },
  {
    id: "trap-loop",
    where: "graph",
    what: "a choice leads into a loop with no way out",
    apply: (_d, v, pick) =>
      on(withChoices(v), pick, (n) => {
        v.nodes.push({ id: "fault-round", summary: "Round." }, { id: "fault-and-round", summary: "And round." });
        v.edges.push({ from: n.id, to: "fault-round", kind: "choice", label: "Go round" }, { from: "fault-round", to: "fault-and-round", kind: "cut" }, { from: "fault-and-round", to: "fault-round", kind: "cut" });
      }),
  },
  { id: "choice-blank", where: "graph", what: "a choice whose label is only spaces", apply: (_d, v, pick) => on(choices(v), pick, (e) => (e.label = "   ")) },
  {
    id: "cut-and-choice",
    where: "graph",
    what: "a scene both cuts on and offers a choice",
    apply: (_d, v, pick) => on(withCut(v), pick, (n) => v.edges.push({ from: n.id, to: pick(v.nodes).id, kind: "choice", label: "Or this" })),
  },
  {
    id: "two-cuts",
    where: "graph",
    what: "a scene cuts to two scenes at once",
    apply: (_d, v, pick) => on(withCut(v), pick, (n) => v.edges.push({ from: n.id, to: pick(v.nodes).id, kind: "cut" })),
  },
  {
    id: "ending-leads-on",
    where: "graph",
    what: "a scene marked as an ending leads on",
    apply: (_d, v, pick) => on(v.nodes.filter((n) => n.ending), pick, (n) => v.edges.push({ from: n.id, to: v.entry, kind: "cut" })),
  },
  { id: "video-unknown", where: "graph", what: "a scene's video is not among the assets", apply: (_d, v, pick) => on(v.nodes, pick, (n) => (n.video = GONE)) },
  {
    id: "video-wrong-kind",
    where: "graph",
    what: "a scene's video points at a picture",
    apply: (_d, v, pick) =>
      on(v.nodes, pick, (n) => {
        v.assets.push({ id: "fault-picture", kind: "image", uri: "fault.jpg" });
        n.video = "fault-picture";
      }),
  },
  { id: "scene-twice", where: "graph", what: "two scenes share an id", apply: (_d, v, pick) => on(v.nodes, pick, (n) => v.nodes.push(structuredClone(n))) },
  { id: "asset-twice", where: "graph", what: "two assets share an id", apply: (_d, v, pick) => on(v.assets, pick, (a) => v.assets.push(structuredClone(a))) },
  {
    id: "path-not-a-walk",
    where: "graph",
    what: "a recorded path jumps between scenes no edge joins",
    apply: (_d, v, pick) => {
      const jumps = v.nodes.flatMap((a) => v.nodes.filter((b) => !v.edges.some((e) => e.from === a.id && e.to === b.id)).map((b) => [a.id, b.id]));
      return on(jumps, pick, (nodes) => (v.paths = [...(v.paths ?? []), { id: "fault-path", nodes }]));
    },
  },

  // ---- beyond what a document check can see
  { id: "file-gone", where: "beyond", what: "an asset's file is not where the document says", apply: (_d, v, pick) => on(v.assets, pick, (a) => (a.uri = `${a.uri}.gone`)) },
  {
    id: "moments-swapped",
    where: "beyond",
    what: "two scenes name each other's Storytelling Moment",
    apply: (_d, v, pick) => {
      const a = pick(v.nodes);
      const others = v.nodes.filter((n) => n.id !== a.id && n.moment !== a.moment);
      return on(others, pick, (b) => ([a.moment, b.moment] = [b.moment, a.moment]));
    },
  },
];

export interface Tally {
  fault: string;
  where: Where;
  what: string;
  /** Documents that gave the fault somewhere to act, and how many times it was done in all. */
  documents: number;
  trials: number;
  /** In how many trials each layer reported something. */
  core: number;
  link: number;
  shape: number;
  graph: number;
  /** In how many trials at least one layer did. */
  caught: number;
}

/** A small seeded generator (mulberry32), so the same seed breaks the same places. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const any = (found: Layers) => found.core.length + found.link.length + found.shape.length + found.graph.length > 0;

/** Does every fault `times` times on each document. Throws if a document is not clean to begin with. */
export function inject(docs: { name: string; doc: Document }[], times = 50, seed = 1): Tally[] {
  for (const { name, doc } of docs) if (any(layers(doc))) throw new Error(`${name} has problems before any fault is put in`);
  const random = seeded(seed);
  const pick: Pick = (from) => from[Math.floor(random() * from.length)];
  return FAULTS.map((fault) => {
    const t: Tally = { fault: fault.id, where: fault.where, what: fault.what, documents: 0, trials: 0, core: 0, link: 0, shape: 0, graph: 0, caught: 0 };
    for (const { doc } of docs) {
      let acted = false;
      for (let i = 0; i < times; i++) {
        const broken = structuredClone(doc);
        if (!fault.apply(broken, broken.payloads[NAMESPACE] as VideoStory, pick)) break;
        acted = true;
        const found = layers(broken);
        t.trials++;
        if (found.core.length) t.core++;
        if (found.link.length) t.link++;
        if (found.shape.length) t.shape++;
        if (found.graph.length) t.graph++;
        if (any(found)) t.caught++;
      }
      if (acted) t.documents++;
    }
    return t;
  });
}

/** The tallies as a Markdown table, one row per fault. */
export function table(tallies: Tally[]): string {
  const cell = (n: number, of: number) => (n === 0 ? "–" : n === of ? "all" : `${n}`);
  const rows = tallies.map((t) => `| ${t.where} | \`${t.fault}\` | ${t.what} | ${t.trials} | ${cell(t.core, t.trials)} | ${cell(t.link, t.trials)} | ${cell(t.shape, t.trials)} | ${cell(t.graph, t.trials)} | ${t.caught === t.trials ? "yes" : t.caught ? `${t.caught} of ${t.trials}` : "no"} |`);
  return ["| Where | Fault | What is broken | Trials | Core schema | Link | Extension schema | Graph check | Caught |", "|---|---|---|--:|--:|--:|--:|--:|---|", ...rows].join("\n");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  const argv = process.argv.slice(2);
  const number = (name: string, otherwise: number) => (argv.includes(name) ? Number(argv[argv.indexOf(name) + 1]) : otherwise);
  const files = argv.filter((a, i) => !a.startsWith("--") && !["--times", "--seed"].includes(argv[i - 1]));
  const chosen = files.length ? files : ["examples/napoleon/story.ncp.json", "examples/outline/story.ncp.json"].map((f) => path.join(root, f));
  const tallies = inject(chosen.map((f) => ({ name: f, doc: JSON.parse(fs.readFileSync(f, "utf8")) })), number("--times", 50), number("--seed", 1));
  console.log(argv.includes("--json") ? JSON.stringify(tallies, null, 1) : table(tallies));
}
