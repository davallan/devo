# Bible Graph Future Idea: Canonical Verse Co-Mention Edges

## Problem Observed
In the upstream Theographic Bible Metadata dataset, many major biblical figures and places have sparse or missing `events` / `locations` tags despite rich verse-level tagging:

- **Daniel (`daniel_975`, 37 refs):** No family, birth/death, or group links; only 1 attached event (`Prophecies of Daniel`), whose `locations` array is empty.
- **Babylon (`babylon_151`, 176 refs):** `0` events attached—only 3 explicit edges total (`Jehoiachin` died, `Zedekiah` died, `Babel` anchor site).
- **Overall dataset sparsity (1,750 nodes):**
  - **178 nodes** have `0` explicit edges (e.g., Pharaoh of the Exodus, Mordecai, Beersheba, Gilgal, Shiloh, Gilead, Gibeah, Lebanon).
  - **352 nodes** have only `1` explicit edge (e.g., Daniel, Jeremiah, Nebuchadnezzar, Balaam, Zion, Edom, Euphrates).

## Canonical Solution (Zero Hand-Edits)
Derive a distinct, clearly labeled **`co-mentioned`** (verse co-occurrence) edge kind in `scripts/build-bible-graph.mjs` strictly from Theographic's canonical `references` arrays (entities tagged in the exact same Scripture verse).

### Example: Daniel (`daniel_975`) Exact Same-Verse Co-Mentions
- **Places:** Babylon (`Dan 2:24`, `Dan 7:1` — 2 verses), Jerusalem (2), Persia (1), Judea (1)
- **People:** Belshazzar (3), Nebuchadnezzar (2), Cyrus (2), Shadrach (2), Meshach (2), Azariah (2), Noah & Job (2 — `Ezek 14:14, 20`)

## Design Notes for Implementation Later
1. **Stay strictly canonical:** Only link pairs that co-occur in Theographic's verbatim `references` (optionally storing shared verse count as edge weight/label, e.g., `"Mentioned together in 2 verses"`).
2. **Prevent hairballs:**
   - Require a minimum threshold (e.g., `>= 2` shared exact verses, or `>= 1` fallback only for `deg === 0` nodes).
   - Exclude ultra-generic/ubiquitous hubs (e.g., `god_1324`, `israel_*`) from generating co-mention edges, and/or cap top-K strongest co-mentions per node (ranked by shared verse count or PMI/Jaccard score).
   - Skip adding a co-mention edge when an explicit edge (`fam`, `bio`, `gm`, `ep`, `el`, `loc`) already exists between the pair.
3. **Visual & UI clarity:**
   - Differentiate `co` edges visually on the canvas (lighter weight/subtle styling, optional toggle in Graph filters if helpful) and group them under a separate **"Mentioned Together"** section in the inspector so they are never confused with explicit family, biographical, or event participation links.
