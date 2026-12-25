# Strategy — TEA TIME, No. 7

Judge brief, in order: (1) one shopfront on a pavement, name on sign,
number at door; (2) understood in one look — the building itself says
what it sells, nothing cut off or too small; (3) an idea only this shop
could have, not a plain box; (4) bold colour, whole building in shot;
(5) finished, no real brand or person.

## The idea
The building IS the product: a giant coral teapot. Spout with steam
curls on the left, teal handle on the right, lid with a gold knob on
top — a passer-by reads "tea" before reading a word. The sign then
confirms it: TEA TIME in huge dark-teal block letters on a cream
banner, with FRESH TEA underneath. Round windows each display a
little teapot, reinforcing the trade at thumbnail size.

## Legibility choices
- Sign letters ~55px tall, dark on cream, nothing crosses them
  (v1 had bunting over the text — removed in v2 after viewing).
- Number 7 on a big gold plaque right beside the door, ~48px digit.
- One focal silhouette filling the portrait frame; spout, handle,
  trees, lamps and planters all fully inside the edges.
- Bold flat colour blocks (coral / teal / gold / cream) with a dark
  plum outline everywhere, so shapes survive downscaling.
- Pavement with slabs, curb, welcome mat, planters and lamps grounds
  the building as a street shopfront; sky, sun and clouds fill the top.

## Technique
Pure TypeScript, no dependencies: own rasterizer (ellipse, polygon,
bézier stroke, ring, rounded box), hand-drawn 5x7 block font, 2x
supersampling with box downsample, hand-rolled PNG encoder
(CRC32 + node:zlib deflate). Deterministic — same bytes every run.
600x800, ~32 KB, far under the 1 MiB / 1024x1024 gate.

Validated locally before submission.
