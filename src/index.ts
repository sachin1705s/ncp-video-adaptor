/**
 * story-video: a universal way to carry a story told in video inside a
 * Narrative Context Protocol document.
 *
 * NCP Core (3.0.0-rc.1) holds a story's identity, provenance and its
 * Storytelling Moments, and lets a tool add its own data as a declared
 * extension: a namespace, a version and a schema, with the data under
 * `payloads[namespace]`. This file is one such extension, `story-video:`.
 *
 * It describes three things and nothing about how they were made:
 *   nodes   the scenes; each may point at a video, a poster, sound, subtitles
 *   edges   what follows what: a `cut` (straight on) or a `choice` (the viewer picks)
 *   assets  the files or URLs, wherever they are kept
 * Everything else (the script of a scene, how a clip was produced, what a
 * review made of it, the cast) is optional, so the same document fits one
 * camera take per scene, clips from any generator, a single linear film, or
 * a branching one. A player needs only nodes, edges and assets.
 *
 * No imports: this file runs as it is in Node (22.18 or later runs
 * TypeScript directly), in a bundler and in a browser build.
 */

export const NAMESPACE = "story-video:";
export const VERSION = "1.0.0";
export const SCHEMA = "urn:story-video:1.0.0";
export const NCP_VERSION = "3.0.0-rc.1";

// ---------------------------------------------------------------- the payload

export interface Asset {
  id: string;
  kind: "video" | "image" | "audio" | "text";
  /** A path relative to the document, or an absolute URL. Streams (HLS, DASH) are URLs with their own mime. */
  uri: string;
  mime?: string;
  bytes?: number;
  seconds?: number;
  width?: number;
  height?: number;
  sha256?: string;
}

/** What a scene shows and says, as written. A player may show it when there is no video. */
export interface Script {
  place?: string;
  action?: string;
  camera?: string;
  /** Words spoken over the picture by someone not in it. */
  narration?: string;
  lines?: { who: string; says: string }[];
  sound?: string;
  music?: string;
  cast?: string[];
}

/** How a scene's video came to be: a camera, an editor, a generator. Free-form on purpose. */
export interface Production {
  tool?: string;
  model?: string;
  prompt?: string;
  seed?: number;
  take?: number;
  /** Asset ids of pictures or sound the tool was given. */
  references?: string[];
  notes?: string;
}

/** What a check after production made of the video. */
export interface Review {
  verdict: "ok" | "mend" | "redo";
  /** 1 to 5: how far the picture is the scene as written. */
  fits?: number;
  /** What was heard in it, transcribed. */
  heard?: string;
  language?: string;
  problems?: string[];
}

export interface Node {
  id: string;
  /** Id of the Core Storytelling Moment this scene tells. */
  moment?: string;
  title?: string;
  /** The scene in a sentence or two; shown as a card when there is no video. */
  summary?: string;
  /** True when the story stops here. */
  ending?: boolean;
  /** For an adaptation: whether the scene is in the source or leaves it. */
  origin?: "source" | "divergent";
  /** Asset ids. */
  video?: string | null;
  poster?: string | null;
  audio?: string[];
  subtitles?: string[];
  /** Words set over the picture as the scene opens, lines separated by " · ". */
  overlay?: string;
  script?: Script;
  production?: Production;
  review?: Review;
}

export interface Edge {
  from: string;
  to: string;
  /** `cut`: the next scene follows at once. `choice`: one of the options offered at the end of `from`. */
  kind: "cut" | "choice";
  /** What the viewer is offered. Required on a choice. */
  label?: string;
  follows?: "source" | "divergent";
}

/** One viewing: the scenes passed through, in order, and a file of them joined if one was made. */
export interface Path {
  id: string;
  at?: string;
  nodes: string[];
  /** For each step after the first, the label chosen to get there ("" for a cut). */
  chose?: string[];
  render?: string;
  /** The document this path was taken through, when the path travels on its own. */
  of?: string;
}

export interface VideoStory {
  entry: string;
  nodes: Node[];
  edges: Edge[];
  assets: Asset[];
  cast?: { name: string; role?: string; look?: string; voice?: string; reference?: string }[];
  style?: { look?: string; narrator?: string };
  playback?: {
    /** How long before a scene ends its choices appear. */
    choice_lead_seconds?: number;
    /** A page that plays this document, if one travels with it. */
    player?: string;
  };
  paths?: Path[];
}

// ---------------------------------------------------------------- the Core document around it

export interface Moment {
  id: string;
  summary: string;
  references: { system: string; value: string; entity_type?: string; uri?: string }[];
}

export interface Document {
  ncp_version: typeof NCP_VERSION;
  document: {
    id: string;
    created_at: string;
    updated_at: string;
    authorship: { id: string; name: string; role: string }[];
    provenance: { at: string; action: string; actor_id: string; source?: { system: string; value: string; uri?: string } }[];
  };
  story: { id: string; title: string; logline?: string; external_references?: Moment["references"] };
  profiles: { namespace: string; version: string; schema: string }[];
  extensions: { namespace: string; version: string; schema: string }[];
  storytelling_moments: Moment[];
  contributions: unknown[];
  attestations: unknown[];
  payloads: Record<string, unknown>;
}

export const DECLARATION = { namespace: NAMESPACE, version: VERSION, schema: SCHEMA };

export interface About {
  id: string;
  title: string;
  logline?: string;
  /** ISO time; now if left out. */
  at?: string;
  /** Who or what made the document. */
  by?: { id: string; name: string; role: string };
}

/**
 * A whole NCP Core document around a story-video payload. Each scene becomes
 * a Storytelling Moment, so a reader that knows only Core still gets the
 * story in order of telling; the payload carries how the scenes join and
 * where their videos are.
 */
export function wrap(video: VideoStory, about: About): Document {
  const at = about.at ?? new Date().toISOString();
  const by = about.by ?? { id: "story-video", name: "story-video", role: "adapter" };
  const moments = video.nodes.map((n) => ({
    id: n.moment ?? `moment_${n.id}`,
    summary: n.summary ?? n.script?.narration ?? n.script?.action ?? n.title ?? n.id,
    references: [{ system: "story-video", value: n.id, entity_type: "node" }],
  }));
  return {
    ncp_version: NCP_VERSION,
    document: {
      id: `ncp_document_${about.id}`,
      created_at: at,
      updated_at: at,
      authorship: [by],
      provenance: [{ at, action: "video-story-assembled", actor_id: by.id }],
    },
    story: { id: `story_${about.id}`, title: about.title, ...(about.logline ? { logline: about.logline } : {}) },
    profiles: [],
    extensions: [DECLARATION],
    storytelling_moments: moments,
    contributions: [],
    attestations: [],
    payloads: { [NAMESPACE]: { ...video, nodes: video.nodes.map((n, i) => ({ ...n, moment: moments[i].id })) } },
  };
}

/** The story-video payload of a document, or null when it has none. Other payloads are left alone. */
export function read(doc: { payloads?: Record<string, unknown>; extensions?: { namespace: string }[] }): VideoStory | null {
  const declared = (doc.extensions ?? []).some((e) => e.namespace === NAMESPACE);
  const payload = doc.payloads?.[NAMESPACE] as VideoStory | undefined;
  return declared && payload ? payload : null;
}

/**
 * What is wrong with how the payload sits in its Core document; empty when
 * nothing is. Neither schema can see this, and `check` looks only inside the
 * payload: that the payload is declared and the declaration has a payload,
 * and that the Storytelling Moment each scene names is one the document holds.
 */
export function linkProblems(doc: { payloads?: Record<string, unknown>; extensions?: { namespace: string }[]; storytelling_moments?: { id: string }[] }): string[] {
  const declared = (doc.extensions ?? []).some((e) => e.namespace === NAMESPACE);
  const payload = doc.payloads?.[NAMESPACE] as VideoStory | undefined;
  if (!declared && !payload) return [`the document declares no ${NAMESPACE} extension, or has no payload under it`];
  if (!declared) return [`the document has a ${NAMESPACE} payload but does not declare the extension`];
  if (!payload) return [`the document declares the ${NAMESPACE} extension but has no payload under it`];
  const moments = new Set((doc.storytelling_moments ?? []).map((m) => m.id));
  const bad: string[] = [];
  for (const n of Array.isArray(payload.nodes) ? payload.nodes : []) {
    if (n?.moment && !moments.has(n.moment)) bad.push(`node "${n.id}": moment "${n.moment}" is not a Storytelling Moment of this document`);
  }
  return bad;
}

// ---------------------------------------------------------------- from a plain outline

/**
 * The shortest way to say what a story in video is: a list of scenes, each
 * with the file or URL of its video and what comes after it. `assemble`
 * turns it into a payload. A scene with neither `next` nor `choices` is an
 * ending; with no `entry`, the story starts on the first scene.
 */
export interface Outline {
  id?: string;
  title?: string;
  logline?: string;
  entry?: string;
  scenes: OutlineScene[];
  playback?: VideoStory["playback"];
}

export interface OutlineScene {
  id: string;
  title?: string;
  summary?: string;
  overlay?: string;
  narration?: string;
  /** Paths relative to the document, or URLs. */
  video?: string;
  poster?: string;
  audio?: string[];
  subtitles?: string[];
  /** The scene that follows at once. */
  next?: string;
  /** Or what the viewer is offered when the scene ends. */
  choices?: { label: string; to: string }[];
}

const MIME: Record<string, string> = {
  mp4: "video/mp4", m4v: "video/mp4", webm: "video/webm", mov: "video/quicktime", mkv: "video/x-matroska",
  m3u8: "application/vnd.apple.mpegurl", mpd: "application/dash+xml",
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", avif: "image/avif",
  mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4", ogg: "audio/ogg", flac: "audio/flac",
  vtt: "text/vtt", srt: "application/x-subrip",
};

/** The mime type a file name or URL ends in, when it is one of the common ones. */
export function mimeOf(uri: string): string | undefined {
  return MIME[uri.split(/[?#]/)[0].split(".").pop()?.toLowerCase() ?? ""];
}

/**
 * A payload from an outline. `describe` may add what is known about a file
 * (its length, size, dimensions, hash); it is called once per file.
 */
export function assemble(outline: Outline, describe: (uri: string, kind: Asset["kind"]) => Partial<Asset> = () => ({})): VideoStory {
  const assets: Asset[] = [];
  const asset = (uri: string | undefined, kind: Asset["kind"], id: string): string | undefined => {
    if (!uri) return undefined;
    const have = assets.find((a) => a.uri === uri && a.kind === kind);
    if (have) return have.id;
    const mime = mimeOf(uri);
    assets.push({ id, kind, uri, ...(mime ? { mime } : {}), ...describe(uri, kind) });
    return id;
  };
  const nodes: Node[] = [];
  const edges: Edge[] = [];
  for (const s of outline.scenes) {
    const video = asset(s.video, "video", `video_${s.id}`);
    const poster = asset(s.poster, "image", `poster_${s.id}`);
    const audio = (s.audio ?? []).map((u, i) => asset(u, "audio", `audio_${s.id}_${i + 1}`)!);
    const subtitles = (s.subtitles ?? []).map((u, i) => asset(u, "text", `subtitles_${s.id}_${i + 1}`)!);
    const choices = s.next ? [] : s.choices ?? [];
    nodes.push({
      id: s.id,
      ...(s.title ? { title: s.title } : {}),
      ...(s.summary ? { summary: s.summary } : {}),
      ...(!s.next && !choices.length ? { ending: true } : {}),
      ...(video ? { video } : {}),
      ...(poster ? { poster } : {}),
      ...(audio.length ? { audio } : {}),
      ...(subtitles.length ? { subtitles } : {}),
      ...(s.overlay ? { overlay: s.overlay } : {}),
      ...(s.narration ? { script: { narration: s.narration } } : {}),
    });
    if (s.next) edges.push({ from: s.id, to: s.next, kind: "cut" });
    for (const c of choices) edges.push({ from: s.id, to: c.to, kind: "choice", label: c.label });
  }
  return { entry: outline.entry ?? outline.scenes[0]?.id ?? "", nodes, edges, assets, ...(outline.playback ? { playback: outline.playback } : {}) };
}

// ---------------------------------------------------------------- walking the graph

/** The edges out of a scene: a cut if it has one (then it has nothing else), otherwise its choices in order. */
export function ways(video: VideoStory, id: string): Edge[] {
  const out = video.edges.filter((e) => e.from === id);
  const cut = out.find((e) => e.kind === "cut");
  return cut ? [cut] : out.filter((e) => e.kind === "choice");
}

/** Where a scene's video is, or null. */
export function videoOf(video: VideoStory, id: string): Asset | null {
  const node = video.nodes.find((n) => n.id === id);
  return (node?.video && video.assets.find((a) => a.id === node.video && a.kind === "video")) || null;
}

/**
 * What is wrong with a payload, in plain sentences; empty when nothing is.
 * The JSON Schema beside this file checks shape. This checks what a schema
 * cannot: that every id points at something, that the story can be played
 * from its entry to an ending along every edge, and that a choice has words.
 */
export function check(video: VideoStory): string[] {
  const bad: string[] = [];
  const ids = new Set<string>();
  for (const n of video.nodes) {
    if (ids.has(n.id)) bad.push(`node "${n.id}" appears twice`);
    ids.add(n.id);
  }
  const assets = new Map(video.assets.map((a) => [a.id, a]));
  if (assets.size !== video.assets.length) bad.push("two assets share an id");
  if (!ids.has(video.entry)) bad.push(`entry "${video.entry}" is not a node`);

  for (const n of video.nodes) {
    const want: [string | null | undefined, Asset["kind"], string][] = [
      [n.video, "video", "video"],
      [n.poster, "image", "poster"],
      ...(n.audio ?? []).map((a): [string, Asset["kind"], string] => [a, "audio", "audio"]),
      ...(n.subtitles ?? []).map((a): [string, Asset["kind"], string] => [a, "text", "subtitles"]),
    ];
    for (const [id, kind, what] of want) {
      if (!id) continue;
      const a = assets.get(id);
      if (!a) bad.push(`node "${n.id}": ${what} "${id}" is not an asset`);
      else if (a.kind !== kind) bad.push(`node "${n.id}": ${what} "${id}" is a ${a.kind} asset, not ${kind}`);
    }
    for (const ref of n.production?.references ?? []) if (!assets.has(ref)) bad.push(`node "${n.id}": reference "${ref}" is not an asset`);
    const out = video.edges.filter((e) => e.from === n.id);
    const cuts = out.filter((e) => e.kind === "cut").length;
    if (cuts > 1) bad.push(`node "${n.id}" cuts to more than one scene`);
    if (cuts && out.length > cuts) bad.push(`node "${n.id}" both cuts on and offers a choice`);
    if (n.ending && out.length) bad.push(`node "${n.id}" is an ending but leads on`);
    if (!n.ending && !out.length) bad.push(`node "${n.id}" leads nowhere and is not marked as an ending`);
  }
  for (const e of video.edges) {
    if (!ids.has(e.from)) bad.push(`an edge starts at "${e.from}", which is not a node`);
    if (!ids.has(e.to)) bad.push(`an edge from "${e.from}" goes to "${e.to}", which is not a node`);
    if (e.kind === "choice" && !e.label?.trim()) bad.push(`the choice from "${e.from}" to "${e.to}" has no label`);
  }
  // Every scene can be reached, and from every scene an ending can be.
  const next = (id: string) => video.edges.filter((e) => e.from === id).map((e) => e.to);
  const seen = new Set<string>();
  const queue = ids.has(video.entry) ? [video.entry] : [];
  while (queue.length) {
    const id = queue.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    queue.push(...next(id).filter((x) => ids.has(x)));
  }
  for (const n of video.nodes) if (!seen.has(n.id)) bad.push(`node "${n.id}" cannot be reached from the entry`);
  const ends = new Set(video.nodes.filter((n) => n.ending).map((n) => n.id));
  let grew = true;
  while (grew) {
    grew = false;
    for (const n of video.nodes) {
      if (!ends.has(n.id) && next(n.id).some((x) => ends.has(x))) {
        ends.add(n.id);
        grew = true;
      }
    }
  }
  for (const n of video.nodes) if (seen.has(n.id) && !ends.has(n.id)) bad.push(`no ending can be reached from node "${n.id}"`);
  for (const p of video.paths ?? []) bad.push(...pathProblems(video, p.nodes).map((m) => `path "${p.id}": ${m}`));
  return bad;
}

// ---------------------------------------------------------------- every route

/** One way through the story from its entry to an ending, passing no scene twice. */
export interface Route {
  nodes: string[];
  /** For each step after the first, the label chosen to get there ("" for a cut). */
  chose: string[];
}

/**
 * Every route from the entry to an ending that passes no scene twice, in the
 * order the choices are offered. A story with loops has endlessly many
 * viewings; these are the ones that never go round. Stops at `limit` routes
 * and says so in `capped`.
 */
export function routes(video: VideoStory, limit = 100_000): { routes: Route[]; capped: boolean } {
  const out = new Map<string, Edge[]>();
  for (const n of video.nodes) out.set(n.id, ways(video, n.id));
  const ending = new Set(video.nodes.filter((n) => n.ending).map((n) => n.id));
  const found: Route[] = [];
  let capped = false;
  const nodes: string[] = [];
  const chose: string[] = [];
  const on = new Set<string>();
  const walk = (id: string) => {
    if (capped || on.has(id) || !out.has(id)) return;
    nodes.push(id);
    on.add(id);
    if (ending.has(id)) {
      if (found.length >= limit) capped = true;
      else found.push({ nodes: [...nodes], chose: [...chose] });
    } else {
      for (const e of out.get(id)!) {
        chose.push(e.kind === "choice" ? e.label ?? "" : "");
        walk(e.to);
        chose.pop();
      }
    }
    on.delete(id);
    nodes.pop();
  };
  walk(video.entry);
  return { routes: found, capped };
}

export interface Spread {
  least: number;
  median: number;
  most: number;
}

export interface Stats {
  scenes: number;
  /** Scenes that offer more than one way on. */
  decisions: number;
  endings: number;
  /** Seconds of video over all scenes; 0 when no asset says how long it is. */
  seconds: number;
  /** Scenes whose video has no length on record, so the seconds below leave them out. */
  untimed: number;
  routes: number;
  /** True when counting stopped at the limit; the figures below then cover only the routes counted. */
  capped: boolean;
  endingsReached: number;
  /** Scenes that lie on at least one route. */
  scenesOnARoute: number;
  perRoute: {
    scenes: Spread;
    /** How many times the viewer chooses. */
    choices: Spread;
    seconds: Spread;
    /** The share of all the footage one viewing shows, 0 to 1; by scenes when nothing is timed. */
    share: Spread;
  };
}

function spread(values: number[]): Spread {
  if (!values.length) return { least: 0, median: 0, most: 0 };
  const v = [...values].sort((a, b) => a - b);
  const mid = v.length >> 1;
  return { least: v[0], median: v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2, most: v[v.length - 1] };
}

/** The size of a story in routes: how many there are, how long each runs, and how much of the footage one viewing sees. */
export function stats(video: VideoStory, limit?: number): Stats {
  const length = new Map<string, number>();
  let untimed = 0;
  for (const n of video.nodes) {
    const a = videoOf(video, n.id);
    if (a && !a.seconds) untimed++;
    length.set(n.id, a?.seconds ?? 0);
  }
  const round = (x: number) => Math.round(x * 1000) / 1000;
  const seconds = round([...length.values()].reduce((a, b) => a + b, 0));
  const { routes: all, capped } = routes(video, limit);
  const secondsOf = all.map((r) => round(r.nodes.reduce((sum, id) => sum + (length.get(id) ?? 0), 0)));
  return {
    scenes: video.nodes.length,
    decisions: video.nodes.filter((n) => ways(video, n.id).length > 1).length,
    endings: video.nodes.filter((n) => n.ending).length,
    seconds,
    untimed,
    routes: all.length,
    capped,
    endingsReached: new Set(all.map((r) => r.nodes[r.nodes.length - 1])).size,
    scenesOnARoute: new Set(all.flatMap((r) => r.nodes)).size,
    perRoute: {
      scenes: spread(all.map((r) => r.nodes.length)),
      choices: spread(all.map((r) => r.chose.filter(Boolean).length)),
      seconds: spread(secondsOf),
      share: spread(seconds ? secondsOf.map((s) => s / seconds) : all.map((r) => r.nodes.length / video.nodes.length)),
    },
  };
}

// ---------------------------------------------------------------- one viewer's path

/** Why a list of scene ids is not a path through the story; empty when it is one. */
export function pathProblems(video: VideoStory, nodes: string[]): string[] {
  const bad: string[] = [];
  const ids = new Set(video.nodes.map((n) => n.id));
  if (!nodes.length) return ["it has no scenes"];
  nodes.forEach((id) => !ids.has(id) && bad.push(`"${id}" is not a scene`));
  for (let i = 1; i < nodes.length; i++) {
    if (!video.edges.some((e) => e.from === nodes[i - 1] && e.to === nodes[i])) bad.push(`nothing leads from "${nodes[i - 1]}" to "${nodes[i]}"`);
  }
  return bad;
}

/** The videos of a path in order, skipping scenes that have none: what to join to make one film of it. */
export function reel(video: VideoStory, nodes: string[]): Asset[] {
  return nodes.map((id) => videoOf(video, id)).filter((a): a is Asset => !!a);
}

/**
 * One viewing as a document of its own: the scenes the viewer passed through,
 * joined by cuts, with what they chose at each decision kept on the path.
 * It is a complete story-video document (a linear one), so anything that
 * plays the whole story plays the path; `render`, when given, is the single
 * file of it joined end to end.
 */
export function pathDocument(doc: Document, nodes: string[], opts: { at?: string; render?: Omit<Asset, "id" | "kind"> } = {}): Document {
  const video = read(doc);
  if (!video) throw new Error("the document has no story-video payload");
  const problems = pathProblems(video, nodes);
  if (problems.length) throw new Error(`not a path through this story: ${problems.join("; ")}`);
  const at = opts.at ?? new Date().toISOString();
  const byId = new Map(video.nodes.map((n) => [n.id, n]));
  const chose = nodes.slice(1).map((id, i) => {
    const e = video.edges.find((x) => x.from === nodes[i] && x.to === id)!;
    return e.kind === "choice" ? e.label ?? "" : "";
  });
  // A scene met twice on a looping story is one node in the graph; the path keeps the order.
  const once = [...new Set(nodes)];
  const used = new Set<string>();
  const kept = once.map((id) => {
    const n = byId.get(id)!;
    for (const a of [n.video, n.poster, ...(n.audio ?? []), ...(n.subtitles ?? [])]) if (a) used.add(a);
    return { ...n, ending: id === nodes[nodes.length - 1] };
  });
  const edges: Edge[] = [];
  for (let i = 1; i < nodes.length; i++) {
    if (!edges.some((e) => e.from === nodes[i - 1])) edges.push({ from: nodes[i - 1], to: nodes[i], kind: "cut" });
  }
  const render: Asset | null = opts.render ? { id: "path-render", kind: "video", ...opts.render } : null;
  const id = `path_${hash(nodes.join(">"))}`;
  const path: VideoStory = {
    entry: nodes[0],
    nodes: kept,
    edges,
    assets: [...video.assets.filter((a) => used.has(a.id)), ...(render ? [render] : [])],
    ...(video.cast ? { cast: video.cast } : {}),
    ...(video.style ? { style: video.style } : {}),
    ...(video.playback ? { playback: video.playback } : {}),
    paths: [{ id, at, nodes, chose, of: doc.document.id, ...(render ? { render: render.id } : {}) }],
  };
  const moments = new Set(kept.map((n) => n.moment));
  return {
    ...doc,
    document: {
      ...doc.document,
      id: `${doc.document.id}_${id}`,
      created_at: at,
      updated_at: at,
      provenance: [...doc.document.provenance, { at, action: "path-recorded", actor_id: doc.document.authorship[0]?.id ?? "story-video", source: { system: "ncp", value: doc.document.id } }],
    },
    // Other namespaces describe the whole story and stay with it; a declaration without its payload would be a false one.
    profiles: [],
    extensions: [DECLARATION],
    storytelling_moments: doc.storytelling_moments.filter((m) => moments.has(m.id)),
    payloads: { [NAMESPACE]: path },
  };
}

/** A short stable id from a string (FNV-1a), so the same path always gets the same name. */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, "0");
}
