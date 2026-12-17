#!/usr/bin/env python3
"""A second reader of story-video documents, written apart from the library.

It shares no code with src/ and uses nothing outside Python's standard
library. It reads a document twice over:

  as a Core-only tool would: the story's title and its Storytelling Moments,
  never opening the payload;

  as a story-video reader: the scenes, what follows what, and every route
  from the entry to an ending that passes no scene twice, worked out from
  `entry`, `nodes` and `edges` alone.

    python3 tools/reader.py story.ncp.json [more.json ...]

Prints one JSON object per document. `eval/run.ts` compares its counts with
the TypeScript library's.
"""
import json
import sys

NAMESPACE = "story-video:"


def core_view(doc):
    """What a tool that knows only NCP Core can say about the document."""
    return {
        "ncp_version": doc.get("ncp_version"),
        "title": doc.get("story", {}).get("title"),
        "moments": len(doc.get("storytelling_moments", [])),
        "first_moment": (doc.get("storytelling_moments") or [{}])[0].get("summary"),
        "declared": [e["namespace"] for e in doc.get("extensions", [])] + [p["namespace"] for p in doc.get("profiles", [])],
    }


def story_view(doc):
    """The graph, read from entry, nodes and edges."""
    if NAMESPACE not in [e["namespace"] for e in doc.get("extensions", [])]:
        return None
    story = doc["payloads"][NAMESPACE]
    seconds = {a["id"]: a.get("seconds", 0) for a in story["assets"] if a["kind"] == "video"}
    length = {n["id"]: seconds.get(n.get("video"), 0) for n in story["nodes"]}
    endings = {n["id"] for n in story["nodes"] if n.get("ending")}

    # A scene with a cut goes straight on; otherwise its choices are its ways on.
    ways = {n["id"]: [] for n in story["nodes"]}
    for e in story["edges"]:
        ways[e["from"]].append(e)
    for node, out in ways.items():
        cuts = [e for e in out if e["kind"] == "cut"]
        ways[node] = cuts[:1] if cuts else [e for e in out if e["kind"] == "choice"]

    # Walk with an explicit stack, so a long story cannot overrun Python's recursion limit.
    routes = []
    stack = [(story["entry"], (story["entry"],))]
    while stack:
        node, route = stack.pop()
        if node in endings:
            routes.append(route)
            continue
        for e in reversed(ways[node]):
            if e["to"] not in route:
                stack.append((e["to"], route + (e["to"],)))

    total = sum(length.values())
    route_seconds = [sum(length[n] for n in r) for r in routes]
    return {
        "scenes": len(story["nodes"]),
        "decisions": sum(1 for out in ways.values() if len(out) > 1),
        "endings": len(endings),
        "seconds": round(total, 3),
        "routes": len(routes),
        "endings_reached": len({r[-1] for r in routes}),
        "shortest_route": min(len(r) for r in routes),
        "longest_route": max(len(r) for r in routes),
        "least_seconds": round(min(route_seconds), 3),
        "most_seconds": round(max(route_seconds), 3),
        "route_list": [">".join(r) for r in routes],
    }


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    for name in sys.argv[1:]:
        with open(name, encoding="utf-8") as f:
            doc = json.load(f)
        print(json.dumps({"file": name, "core": core_view(doc), "story": story_view(doc)}))
