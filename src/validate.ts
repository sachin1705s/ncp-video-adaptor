/**
 * The checks a document goes through, kept apart so each can be asked on its
 * own what it saw:
 *
 *   core    the NCP Core schema: the envelope every NCP document shares
 *   link    how the payload sits in that envelope: declared, and its scenes
 *           name Storytelling Moments the document holds
 *   shape   the story-video schema: required fields and allowed values
 *   graph   `check`: ids resolve and the story plays from its entry to an ending
 *
 * `ncp-video check` reports them in that order. The fault tests in `tools/`
 * use the separate lists to see which layer catches which kind of damage.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { NAMESPACE, check, linkProblems } from "./index.ts";
import type { VideoStory } from "./index.ts";

const isUrl = (uri: string) => /^[a-z][a-z0-9+.-]*:\/\//i.test(uri);

/**
 * What is wrong with the files a document points at; empty when nothing is.
 * This is the one check that leaves the document: every asset kept beside it
 * (not at a URL) must be there, of the size the document records and, where a
 * SHA-256 is recorded, with that hash. `folder` is where the document lives.
 * Not part of `layers`, since a document often travels without its files;
 * `ncp-video check --files` asks for it.
 */
export function fileProblems(doc: unknown, folder: string): string[] {
  const video = (doc as { payloads?: Record<string, unknown> })?.payloads?.[NAMESPACE] as VideoStory | undefined;
  const bad: string[] = [];
  for (const a of Array.isArray(video?.assets) ? video.assets : []) {
    if (typeof a?.uri !== "string" || isUrl(a.uri)) continue;
    const file = path.resolve(folder, a.uri);
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
      bad.push(`asset "${a.id}": there is no file ${a.uri}`);
      continue;
    }
    const size = fs.statSync(file).size;
    if (a.bytes != null && a.bytes !== size) bad.push(`asset "${a.id}": ${a.uri} is ${size} bytes, and the document says ${a.bytes}`);
    else if (a.sha256 && createHash("sha256").update(fs.readFileSync(file)).digest("hex") !== a.sha256) bad.push(`asset "${a.id}": ${a.uri} is not the file the document's SHA-256 was taken from`);
  }
  return bad;
}

export interface Layers {
  core: string[];
  link: string[];
  shape: string[];
  graph: string[];
}

const SCHEMAS = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), "schema");
const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);
const compile = (name: string) => ajv.compile(JSON.parse(fs.readFileSync(path.join(SCHEMAS, name), "utf8")));
let core: ReturnType<typeof compile> | undefined;
let shape: ReturnType<typeof compile> | undefined;

/**
 * Every layer's findings for a document. Each layer runs whatever the others
 * found, so a payload of the wrong shape is still walked as a graph where it
 * can be; when it cannot be walked at all, `graph` says so.
 */
export function layers(doc: unknown): Layers {
  core ??= compile("ncp-core-3.0.0-rc.1.schema.json");
  shape ??= compile("story-video-1.0.0.schema.json");
  const found: Layers = { core: [], link: [], shape: [], graph: [] };
  if (!core(doc)) for (const e of core.errors ?? []) found.core.push(`NCP Core: ${e.instancePath || "/"} ${e.message}`);
  const d = (doc ?? {}) as { payloads?: Record<string, unknown> };
  found.link = linkProblems(d);
  const video = d.payloads?.[NAMESPACE] as VideoStory | undefined;
  if (!video) return found;
  if (!shape(video)) for (const e of shape.errors ?? []) found.shape.push(`${NAMESPACE} ${e.instancePath || "/"} ${e.message}`);
  try {
    found.graph = check(video);
  } catch (e) {
    found.graph = [`the payload is too misshapen to walk: ${(e as Error).message}`];
  }
  return found;
}

/**
 * What `ncp-video check` prints: the layers in order. The graph is walked
 * only when the shape is right, since on a misshapen payload its sentences
 * repeat the schema's in other words.
 */
export function problems(doc: unknown): string[] {
  const found = layers(doc);
  return [...found.core, ...found.link, ...found.shape, ...(found.shape.length ? [] : found.graph)];
}
