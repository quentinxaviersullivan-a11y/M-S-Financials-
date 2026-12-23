# Mirror closet

A wardrobe app for a smart mirror. The owner scans his clothes, sees outfit changes in the mirror, tracks what was worn and what is back in the closet, and checks how new items would work with what he owns.

## Current state

Step 1 of the build order is done: a React and TypeScript app built with Vite. No backend.

- `src/domain/`: rules as pure functions, no React or browser APIs except `storage.ts`. Tests in `tests/`.
- `src/store.ts`: the one store. `change(fn, message)` applies a pure change, saves it, and offers Undo when given a message.
- `src/outfit.ts`: outfit behavior shared by Today and the mirror.
- `src/three/`: the live 3D clothes. `wardrobe.ts` loads a garment, tints it to the piece's color and adds its weave; `studio.ts` is the light, floor and camera; `snapshot.ts` takes the pictures used in tiles, so they match the live figure.
- `src/ui/Viewer.tsx` is the figure you can turn. `Figure.tsx` chooses between live 3D, a picture and, without WebGL, the drawings in `Drawn.tsx`. three.js loads only when needed.
- `public/wear/`: the models, made by `tools/garments/`. Each type has one model; pieces differ by color. See its README before changing them.
- `src/screens/` and `src/ui/`: interface. `src/styles.css` holds every style and token.
- Routes are plain hashes: `#today`, `#closet`, `#laundry`, `#shop`, `#history`, `#mirror`.
- `prototype/index.html`: the original single-file prototype, kept for reference. Its saved data (`mirror-closet-v1`) is converted to `mirror-closet-v2` on first load.

Run `npm test` and `npm run build` before committing.

Not real yet:
- The mirror shows a mannequin, not the owner. Clothes are models of each type in the piece's color, not the owner's own garments.
- Only color is read from a photo. The name is suggested from color and type; the owner picks the type.
- Shop items in the sample closet are invented. There are no store listings.
- Data lives in one browser. Tabs sync with each other; devices do not.

## Design rules

- Minimalist, elegant and intuitive, at the level of Apple's own apps.
- The clothes are the only color. The interface is ink, white and one gray. Orange is only for warnings.
- One filled button per view or card. Details and rare actions go in a sheet.
- Act on the thing itself: drag the figure to turn it, tap a garment to move in and change it. Every gesture also has a visible button.
- Anything that changes the closet can be undone. No confirmation dialogs.
- Mirror ground is pure black, since black pixels are what reflect behind two-way glass.
- System font on Apple devices, Inter elsewhere. Light and dark, 44 px targets, reduced motion respected.

## Rules

- Slots: outer (optional), top, bottom, shoes.
- Dressiness: 1 casual, 2 smart casual, 3 dressy.
- Two pieces pair when dressiness differs by at most 1, and either one is a neutral color or their hues are close (under 35 degrees) or opposite (over 140 degrees). See `neutral()` and `pair()`.
- An outfit is top + bottom + shoes, with every pair matching. Shop scores count the outfits a new item completes.
- Near-duplicate: same type and a close color. See `near()`, in `src/domain/matching.ts`.
- Goes to the wash after: tops 1 wear, bottoms 3, layers 12, shoes never. See `WASH_AFTER`. A piece worn in two outfits on one day counts once.
- "Restocked" was read as "washed and back in the closet", plus stock counts for basics. The owner has not confirmed this reading.

## Proposed stack (confirm with the owner first)

- React front end (done)
- Supabase for Postgres, sign-in, private photo storage and live sync between phone and mirror
- A server-side function for every paid API call, so keys never reach the browser

## Build order

1. Done: port to React, with the matching rules in a tested module.
2. Supabase tables for items, wears, outfits, basics and shop candidates. Row-level security on all of them. Phone and mirror stay in sync.
3. Scanning: remove the background, then use a vision model to suggest name, type, color and dressiness. The owner confirms before saving.
4. Try-on proof: about 10 real garments on one full-body photo of the owner. Stop and review quality with him before buying mirror hardware.
5. Shopping: paste a link or photo, score it, then try it on.
6. Mirror: portrait display behind two-way glass, Raspberry Pi in kiosk mode, camera. The owner has a 3D printer available for mounts.
7. RFID laundry tags only if tapping becomes annoying. Long-range readers can be expensive.

## Try-on notes (checked December 2026; verify before use)

- Candidates: Google `virtual-try-on-001` (about $0.06 an image) and FASHN (about $0.075 an image).
- FASHN was reported to require a monthly plan to buy API credits from the week of January 4, 2027.
- Results are still images that take time to generate, not a live overlay. Design the mirror for that.
- Cache each result by body photo + garment set, so no image is paid for twice.

## Privacy

- Body photos stay in private storage behind short-lived signed links. Never commit them.
- The camera is off by default, takes a photo only on a deliberate action, and gets a physical shutter.
- Keep secrets in `.env`, which is ignored by git.

## Next

Confirm Supabase and the meaning of "restocked" with the owner, then do step 2.
