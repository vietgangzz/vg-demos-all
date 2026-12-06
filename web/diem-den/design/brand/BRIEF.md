# CardMap — logo & artwork, v2 (vector)

Hand-built SVG, no raster, no stock or third-party marks. Replaces the v1 generated PNGs.

- `src/assets/brand/cardmap-mark.svg` — app mark. Jade square, white map pin with a payment-card cut-out (white stripe, coral chip). One shape reads as location + card, legible at 24px. 1.1 KB.
- `src/assets/brand/cardmap-touch-180.png` — apple-touch-icon, rendered from the mark (`rsvg-convert -w 180`).
- `src/assets/brand/cardmap-scene.svg` — flat neighborhood scene (noodle shop, fuel, grocery, electronics) linked by a dotted jade route ending in a card pin, plus a review note. 720×440, palette = design tokens only. 4 KB.

Rules: use the mark as the only logo; use the scene in secondary surfaces (login, empty state, community note), never as a banner above the map. Colors must come from `src/tokens.css`.
