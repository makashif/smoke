# Prompt: add @makashif/smoke to this project

Copy everything below the line into your coding agent, in the project you want the effect in.
Fill in the three `«…»` placeholders first (or delete them and let the agent ask).

---

Add the **@makashif/smoke** hero effect to this project: cinematic WebGL smoke that streams from one side of the screen and wraps around a logo (the x.ai / Grok homepage effect). It is published on npm, has zero runtime dependencies, and works with React/Next.js, Vue, Svelte, Angular, Astro and plain HTML.

**My inputs**
- Where it goes: «e.g. the homepage hero, full viewport, behind the existing headline»
- The logo: «path to a logo file in the repo, e.g. public/logo.svg — or a wordmark to type, e.g. "MAKASHIF"»
- Look: «e.g. light from the right (default) / from the top; fade the left part of the logo into the smoke»

## Step 1 — Inspect before changing anything

1. Identify the framework, its version and router (e.g. Next.js App Router vs Pages, Nuxt, SvelteKit, Astro, Angular, plain Vite/HTML). If the repo ships its own framework docs or agent notes (e.g. `AGENTS.md`, `node_modules/next/dist/docs/`), read the relevant parts first — APIs may differ from what you remember.
2. Find the hero/section where it goes and how that section is sized and layered today.
3. Find the logo file I named. Note its format and what it looks like: transparent PNG/SVG, or a flat logo on a solid background, and whether it is light or dark.
4. Tell me in 3–5 lines what you found and what you will change, then proceed.

## Step 2 — Install

```bash
npm i @makashif/smoke
```

(Use the repo's package manager — pnpm/yarn/bun — if it has a lockfile for one.)

## Step 3 — Mount it, using the right entry for the framework

The effect **fills its container edge to edge, and the container must have a height** (e.g. `height: 100svh`). It draws on a canvas it inserts at `z-index: -1` inside the container (it sets `isolation: isolate` on the container), so existing content in that container stays on top and stays clickable. The canvas is opaque black where there is no smoke, so it replaces the section's background.

**React / Next.js** — `"use client"` is built into this entry, so it can be rendered from a Server Component:

```tsx
import { Smoke } from "@makashif/smoke/react";

<section className="relative h-svh">
  <Smoke image="/logo.svg" angle={0} fade={{ enabled: true, offset: 40, start: -0.8, end: 0.6 }} />
  {/* existing hero content stays here, above the smoke */}
</section>
```

Props are live (changing `angle`, `fade`, `text`, `image`… updates without a remount). Keep object props like `fade` stable (module constant or `useMemo`) — they are compared by value, but don't rebuild them needlessly. `onReady={(smoke) => …}` gives you the controller.

**Vue / Nuxt, Svelte / SvelteKit, Angular, Astro, plain HTML** — use the web component:

```js
import "@makashif/smoke/element"; // client-side only
```

```html
<makashif-smoke image="/logo.svg" angle="0" fade fade-offset="40" fade-start="-0.8" fade-end="0.6"
  style="display:block; height:100svh"></makashif-smoke>
```

- Vue: tell the compiler it's a custom element — `compilerOptions.isCustomElement: (tag) => tag.startsWith("makashif-")` (Vite: in the `vue()` plugin's `template.compilerOptions`; Nuxt: `vue.compilerOptions`). Import the element in a client-only place (`onMounted`, a `.client` plugin, or `<ClientOnly>`).
- Angular: add `CUSTOM_ELEMENTS_SCHEMA` to the component/module and import the element in `main.ts`.
- Astro: `<makashif-smoke …>` in markup plus `<script>import "@makashif/smoke/element";</script>` in the same component.
- SvelteKit: import the element inside `onMount` (or a `browser` guard).
- The element is SSR-safe to import, but only defines itself in the browser.

**Plain HTML / no build step:**

```html
<div data-makashif-smoke data-image="/logo.svg" data-angle="0" style="height:100vh"></div>
<script src="https://unpkg.com/@makashif/smoke"></script>
```

**Vanilla JS anywhere:** `import { createSmoke } from "@makashif/smoke"; const smoke = createSmoke("#hero", { image: "/logo.svg" });` — call `smoke.destroy()` when the element is removed (SPA route changes).

## Step 4 — The logo source

Choose one, in this order of preference for production:

| Option | Use when |
| --- | --- |
| `texture: { full, half, quat }` | Production. Pre-encoded textures exported from the admin (Step 5). Fastest start, no encoding at load |
| `image: "/logo.svg"` | You have a logo file. Encoded in the browser at load (~100–150 ms). Transparent PNG/SVG, or a flat logo on a solid background — auto-detected (`prep: { mode: "auto" \| "alpha" \| "dark" \| "light" }`), trimmed and centred |
| `text: "MAKASHIF"` | No logo file. Any loaded web font: `font: { family, weight, letterSpacing }`. `|` breaks a line |

Notes:
- The logo is drawn **white** by the shader; colour in the source is ignored. Only the shape (alpha, or luminance for flat logos) matters.
- If the source image comes from another origin, it must be served with CORS headers. Prefer files in this repo's `public/`.
- Don't pre-bake a transparency gradient into the logo — use the `fade` option instead; it dissolves the logo at render time and turns with the light direction.

## Step 5 — Tune it with the admin, then lock it in

1. Temporarily pass `admin: true` (React: `<Smoke admin … />`, element: `admin` attribute). Or leave `admin: "query"` permanently — the panel then opens only when the URL has `?smoke-admin`, and visitors never download it (it is lazy-loaded).
2. Run the dev server and open the page. In the panel (press **G** to toggle):
   - **Direction** — light from right 0°, top 90°, left 180°, bottom 270°
   - **Alpha fade** — drag the two pointers; *Axis offset* ±45 runs the fade corner to corner
   - **Logo** — try the detection mode and padding if the logo looks off
   - **Texture encoding** — leave at defaults unless asked
3. Click **↓ 3 textures** → move `logo.png`, `logoHalf.png`, `logoQuat.png` into `public/smoke/`.
4. Click **⧉ Copy config** and apply those values in code, switching the source to:
   `texture: { full: "/smoke/logo.png", half: "/smoke/logoHalf.png", quat: "/smoke/logoQuat.png" }`
5. Remove `admin: true` (or change it to `admin: "query"`).

If you, the agent, can't click through the admin yourself, use the encoder in a script or the browser console instead and tell me what you did:

```js
import { loadImage, prepareSource, encodeAll, encodePNG } from "@makashif/smoke/encoder";
const source = prepareSource(await loadImage("/logo.svg"));
for (const t of encodeAll(source)) { const png = await encodePNG(t); /* save as t.name */ }
```

Never re-save these PNGs through an image editor, `canvas.toBlob()` or an image optimizer (TinyPNG, sharp, imagemin, Next/Image). They store data in pixels whose alpha is 0; premultiplying or optimizing destroys it. Serve them as plain static files.

## Options reference

| Option | Default | Notes |
| --- | --- | --- |
| `angle` | `0` | Light direction in degrees |
| `fade` | off | `true`, or `{ enabled, offset, start, end }`. `offset` is relative to the light; `start` (transparent) and `end` (opaque) are positions along that axis, −1…1 across the screen — or across the logo with `space: "logo"` (stable on every screen size) |
| `opacity` | `1` | Logo opacity |
| `detail` | `1` | Turbulence detail 0–1: lower is calmer, smoother and cheaper (quality tiers) |
| `core` | `0` | With a `color`: how far the light's hottest core blooms to white, 0–1 |
| `interactive` | `true` | Pointer/touch stirs the smoke |
| `pauseOffscreen` | `true` | Stops rendering while scrolled away |
| `dpr` | `1` | Canvas pixel ratio 0.5–2; the effect is soft, 1 is plenty |
| `color` | blue/red | Smoke tint: any CSS colour, or linear RGB `[r, g, b]` |
| `transparent` | `false` | Alpha output instead of opaque black, so the page shows through (fixed at creation) |
| `anchor` | | Pin the logo frame to an element (e.g. an `<img>`/`<svg>` of the logo, 1200:576) instead of centring it |
| `onShow` | | First frame on screen; the canvas also gets `data-ready` |
| `admin` | `false` | `true` or `"query"` |
| `onStats` / `onError` | | `{ fps, scale }` once a second / load or WebGL failure |

Controller (from `createSmoke`, `onReady`, or `element.smoke`): `setAngle`, `setFade`, `setOpacity`, `setColor`, `setDpr`, `setAnchor`, `setText`, `setImage`, `setTexture`, `setPrep`, `setFont`, `setEncode`, `openAdmin`, `on("stats"|"logo"|"error"|"ready")`, `ready`, `destroy`. Types ship with the package.

## Constraints

- Do not change unrelated layout, copy or styles. Keep existing hero text on top of the smoke and legible — if contrast suffers, add a subtle gradient overlay in the section rather than dimming the effect.
- Don't render the effect more than once per page. On mobile it is still one full-viewport canvas; that's fine.
- Respect `prefers-reduced-motion` if the project already does elsewhere (e.g. pass `interactive={false}` or skip the component and show the logo statically).
- Don't add the package's files to any image-optimization pipeline (see Step 5).

## Step 6 — Verify before reporting back

1. Typecheck, lint and production-build the project; all must pass.
2. Load the page in a browser and confirm: the smoke renders and fades in; the logo is centred, white, at the right size and not stretched; moving the pointer leaves a trail; existing hero content is above the smoke and clickable; no console errors.
3. Check a phone-sized viewport (~390×844): the logo spans the width as a horizontal band, nothing overflows.
4. Switch browser tabs away for ~10 s and back: the smoke resumes without glitches.
5. If using textures: confirm the three files load (network tab, 200) and the effect looks the same as with `image`.

Report back: what you changed (files), which source you used and why, the final options, and anything you couldn't verify.
