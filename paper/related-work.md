# Related work and limitations: text for Sections 9 and 10.2

Draft text for the paper, written against the sources in `references.bib`. Citation keys are in square brackets. Two things in it still need a person to check; they are listed at the end.

## 9. Related work

**Hypervideo.** Branching video is older than the web player. HyperCafe [sawhney1996hypercafe] let a viewer move between filmed conversations in a café by following links that appeared in the picture, and named the form hypervideo. Two decades of systems followed, and Meixner's survey [meixner2017hypervideos] reviews them together with the description formats they used. Its finding on formats is blunt: "No standard specifically designed for hypervideos was found", none of the four hypervideo models it identifies "was transferred into a usable (XML-based) language", and the general multimedia languages that could express a branching presentation, SMIL and NCL, "are rarely used when authoring tools and players are implemented"; tools instead use "formats that exactly fit the needs of the tools". The SIVA Suite [meixner2010siva] is the closest of those tools to ours: an authoring system and a player for non-linear video built round a scene graph, with its own XML format and a player that logs what a viewer does.

**Authoring tools and their data models.** The same pattern holds for interactive narrative in general. Shibolet, Knoller and Koenitz [shibolet2018framework] set out to classify authoring tools because no recent mapping of them existed, and Green, Hargood and Charles [green2018contemporary] describe how each tool hides a narrative data model of its own behind its interface. The survey NCP itself starts from [kybartas2017survey] asks for a standard model so that different systems can work on the same narrative. Each tool having its own model is the problem an interchange format answers.

**Formats in use.** Twine's Twee 3 [twee3spec] is an open, documented text format for a graph of passages and links, and the nearest thing interactive fiction has to a common format. It carries text and nothing about media; Section 8 measures what a story-video document loses on a trip through it. ink compiles to a documented JSON format [inkjsonformat], but that format is a low-level program for ink's runtime, not a graph of scenes, and we do not read it. In commercial interactive video, Netflix built a tool of its own, Branch Manager, to write *Bandersnatch*, and delivered the choices to its player as a map of its own design [schuler2019bandersnatch, edelbaum2019bespoke]; neither is published as a format. That production also tracked what a viewer had chosen and let later scenes depend on it, which our format cannot express (Section 10.2).

**The closest prior format.** The BBC's Object-Based Media Schema [bbcobm] is an open JSON schema, with a validator, for branching stories in which the story, its presentation and its media are three separate layers, and media is attached to a story element only at the last one. On keeping the story graph apart from where media is kept it does what we do, and more thoroughly. It is not part of a standard for narrative meaning, and we found nothing in it that records one viewing as a document.

**Production standards.** MovieLabs' Ontology for Media Creation [movielabsomc] is an interchange standard for production, published as RDF and as JSON, with its own separation of narrative elements from assets. NCP [gerba2025ncp, ncprepo] defines a binding that carries an NCP document inside OMC, so a story-video document can travel into an OMC pipeline by that route. HLS [rfc8216] and WebVTT [webvtt] are the media formats our assets point at; we add nothing to them.

**What is new here.** Separating a story graph from media storage is not new: NCL and the BBC schema both do it, and we adopt it as a requirement. To our knowledge, no open, documented format does all three of the following:

1. it lives inside an interchange standard for authorial intent, so the same document can carry what a scene means (a Storyform, through NCP's Storytelling Moments) beside where its film is. NCP reserves a namespace for interactive narrative, `ncp-interactive:`, but publishes no schema for it; `story-video:` is a separately named extension built on NCP's extension rules and is not part of the standard;
2. it keeps the story graph separate from where the media is stored;
3. it makes a single viewing a complete document of its own: a path document validates against the same schemas and passes the same checks as the whole story, with neither the full graph nor a player present.

The third is the most distinctive. The nearest things we found are logs of viewer behaviour, such as the SIVA player's, which record a viewing but are not themselves playable, checkable stories.

## 10.2 Limitations (changes)

Remove: "interoperability not measured". Section 8 now measures it, within limits stated there.

Add:

- **No state and no conditional choices.** A choice is an edge; it cannot depend on what the viewer chose earlier. *Bandersnatch*-style stories, in which an early choice changes which options appear later, can be written only by duplicating scenes. Twine variables, conditions and links with setters are not read on import for the same reason.
- **ink is not supported.** ink's compiled JSON is a runtime program, not a graph of scenes; reading it means running or analysing it, which we leave as future work.
- **Two kinds of damage no document check sees.** The fault tests include an asset whose file is not where the document says, and two scenes that name each other's Storytelling Moment. Neither is caught, because neither can be told from the document alone.
- **Routes are counted without repeats.** A story with loops has unboundedly many viewings; `stats` counts those that pass no scene twice.
- **The second reader is ours.** `tools/reader.py` shares no code with the library, but the same people wrote it. NCP's own validator and a Twine compiler have not yet been run on these documents.
- **The join timings are on short synthetic clips**, not long or camera-shot footage.

## Still to check by hand

- The Green, Hargood and Charles sentence about tool design emerging from the narrative data model could not be found in an open copy of their 2018 paper. The paragraph above paraphrases and does not quote. Read the PDF before quoting it.
- The phrase "state tracking" for *Bandersnatch* could not be confirmed: the Variety article it is attributed to is behind a paywall. The text above describes the behaviour and does not use the phrase in quotation marks.
- Twee 3 was fully released on 27 July 2019 by the repository's commit history, not December 2019.
- The quotations from Meixner's survey were read from the published article (Sections 3.2, 5.1 and 6); check page numbers against the ACM copy when citing.
