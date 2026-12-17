/**
 * Twee 3 in and out: the plain-text form of a Twine story.
 *
 * A Twine story is passages joined by links, which is the same graph a
 * story-video payload holds. Going out, each scene becomes a passage and each
 * edge a link. Coming in, each passage becomes a scene and each link a choice.
 *
 * Twee has no word for a cut, so a passage tagged `cut` with exactly one link
 * goes straight on. A passage with no links is an ending.
 *
 * What Twee carries is the graph and one text per scene. It has nowhere to
 * put a scene's title, video, poster, script, production or review, so those
 * do not survive a trip through it; `eval/` measures exactly what is lost.
 * Links are read in the four forms Twine's story formats share:
 *   [[target]]   [[label->target]]   [[target<-label]]   [[label|target]]
 * Anything a story format computes (variables, conditions, links with
 * setters) is not read: story-video has no state for it to go into.
 *
 * The Twee 3 specification: https://github.com/iftechfoundation/twine-specs
 */
import { read, wrap } from "./index.ts";
import type { Document, Edge, Node, VideoStory } from "./index.ts";

const esc = (name: string) => name.replace(/[\\[\]{}]/g, (c) => `\\${c}`);
const unesc = (name: string) => name.replace(/\\(.)/g, "$1");
const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "scene";

/** A UUID-shaped id made from a string, so the same story always gets the same IFID. */
function ifidOf(text: string): string {
  let hex = "";
  for (let salt = 0; salt < 4; salt++) {
    let h = 0x811c9dc5 ^ salt;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
    hex += (h >>> 0).toString(16).padStart(8, "0");
  }
  const v = `${hex.slice(0, 12)}4${hex.slice(13, 16)}${"89ab"[parseInt(hex[16], 16) & 3]}${hex.slice(17)}`;
  return `${v.slice(0, 8)}-${v.slice(8, 12)}-${v.slice(12, 16)}-${v.slice(16, 20)}-${v.slice(20)}`.toUpperCase();
}

/** The text Twee keeps for a scene: its summary, or failing that its narration. */
export const textOf = (n: Node): string => n.summary ?? n.script?.narration ?? "";

/** A document's story as Twee 3. Passages are named by scene id, so the graph comes back as it went. */
export function toTwee(doc: Document): string {
  const video = read(doc);
  if (!video) throw new Error("the document has no story-video payload");
  const out: string[] = [];
  out.push(`:: StoryTitle\n${doc.story.title ?? doc.story.id}`);
  out.push(`:: StoryData\n${JSON.stringify({ ifid: ifidOf(doc.story.id), start: video.entry }, null, 2)}`);
  for (const n of video.nodes) {
    const from = video.edges.filter((e) => e.from === n.id);
    const cut = from.length === 1 && from[0].kind === "cut";
    const text = textOf(n);
    for (const e of from) {
      if (/\]\]|->|<-|\|/.test(e.label ?? "") || /\]\]|->|<-|\|/.test(e.to)) throw new Error(`the link from "${n.id}" to "${e.to}" holds characters Twee links are written with`);
    }
    if (text.includes("[[")) throw new Error(`the text of "${n.id}" holds "[[", which Twee would read as a link`);
    const links = from.map((e) => (e.kind === "cut" || !e.label ? `[[${e.to}]]` : `[[${e.label}->${e.to}]]`));
    // A line of text that begins with "::" would start a new passage.
    const body = [text.replace(/^::/gm, "\\::"), links.join("\n")].filter(Boolean).join("\n\n");
    out.push(`:: ${esc(n.id)}${cut ? " [cut]" : ""}\n${body}`);
  }
  return out.join("\n\n\n") + "\n";
}

interface Passage {
  name: string;
  tags: string[];
  text: string;
}

function passages(twee: string): Passage[] {
  const found: Passage[] = [];
  let now: Passage | null = null;
  for (const line of twee.replace(/\r\n?/g, "\n").split("\n")) {
    if (line.startsWith("::")) {
      // Name, then optional [tags], then optional {metadata}; brackets in a name are escaped.
      const head = /^::\s*((?:\\.|[^\\[\]{}])*?)\s*(?:\[((?:\\.|[^\\\]])*)\])?\s*(?:\{.*\})?\s*$/.exec(line);
      if (!head) throw new Error(`cannot read the passage header: ${line}`);
      now = { name: unesc(head[1]), tags: (head[2] ?? "").split(/\s+/).filter(Boolean).map(unesc), text: "" };
      found.push(now);
    } else if (now) now.text += `${line.replace(/^\\::/, "::")}\n`;
  }
  return found;
}

const LINK = /\[\[(.+?)\]\]/g;

/** One link's label and the passage it goes to. */
function link(inner: string): { label: string; to: string } {
  let at = inner.lastIndexOf("->");
  if (at >= 0) return { label: inner.slice(0, at).trim(), to: inner.slice(at + 2).trim() };
  at = inner.indexOf("<-");
  if (at >= 0) return { label: inner.slice(at + 2).trim(), to: inner.slice(0, at).trim() };
  at = inner.lastIndexOf("|");
  if (at >= 0) return { label: inner.slice(0, at).trim(), to: inner.slice(at + 1).trim() };
  return { label: inner.trim(), to: inner.trim() };
}

/** What a Twee file holds, as a story-video payload with the story's title. */
export function fromTwee(twee: string): { video: VideoStory; title: string; ifid?: string } {
  const all = passages(twee);
  const special = (p: Passage) => p.name === "StoryTitle" || p.name === "StoryData" || p.tags.includes("script") || p.tags.includes("stylesheet");
  const title = all.find((p) => p.name === "StoryTitle")?.text.trim() || "Untitled";
  let data: { ifid?: string; start?: string } = {};
  const raw = all.find((p) => p.name === "StoryData")?.text.trim();
  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch {
      throw new Error("the StoryData passage is not JSON");
    }
  }
  const scenes = all.filter((p) => !special(p));
  if (!scenes.length) throw new Error("the Twee file has no passages");

  // A passage name that is already a plain id is kept; any other becomes one, and the name is kept as the title.
  const ids = new Map<string, string>();
  const taken = new Set<string>();
  for (const p of scenes) {
    if (ids.has(p.name)) throw new Error(`two passages are named "${p.name}"`);
    let id = /^[A-Za-z0-9_-]+$/.test(p.name) ? p.name : slug(p.name);
    while (taken.has(id)) id += "-2";
    taken.add(id);
    ids.set(p.name, id);
  }
  const nodes: Node[] = [];
  const edges: Edge[] = [];
  for (const p of scenes) {
    const id = ids.get(p.name)!;
    const links = [...p.text.matchAll(LINK)].map((m) => link(m[1]));
    for (const l of links) if (!ids.has(l.to)) throw new Error(`passage "${p.name}" links to "${l.to}", which is not a passage`);
    // Lines that are only links are the choices; a link inside a sentence leaves its label behind as text.
    const text = p.text
      .split("\n")
      .filter((line) => !(line.trim() && !line.replace(LINK, "").trim()))
      .join("\n")
      .replace(LINK, (_m, inner: string) => link(inner).label)
      .trim();
    nodes.push({ id, ...(id !== p.name ? { title: p.name } : {}), ...(text ? { summary: text } : {}), ...(links.length ? {} : { ending: true }) });
    const cut = links.length === 1 && p.tags.includes("cut");
    for (const l of links) edges.push(cut ? { from: id, to: ids.get(l.to)!, kind: "cut" } : { from: id, to: ids.get(l.to)!, kind: "choice", label: l.label });
  }
  const start = data.start ?? (ids.has("Start") ? "Start" : scenes[0].name);
  if (!ids.has(start)) throw new Error(`the story starts on "${start}", which is not a passage`);
  return { video: { entry: ids.get(start)!, nodes, edges, assets: [] }, title, ...(data.ifid ? { ifid: data.ifid } : {}) };
}

/** A Twee file as a whole NCP document. */
export function documentFromTwee(twee: string, at?: string): Document {
  const { video, title, ifid } = fromTwee(twee);
  const doc = wrap(video, { id: slug(title), title, at, by: { id: "ncp-video", name: "ncp-video from-twee", role: "adapter" } });
  if (ifid) doc.story.external_references = [{ system: "ifid", value: ifid }];
  return doc;
}

