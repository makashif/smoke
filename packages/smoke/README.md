# @makashif/smoke

Cinematic WebGL smoke around your logo — the x.ai hero effect, for any website.

- **Any framework** — React / Next.js, Vue, Svelte, Angular, Astro, or a plain `<script>` tag
- **Any logo** — a transparent PNG, an SVG, a flat logo on a solid background, or just type a wordmark. It is converted to the smoke texture in the browser
- **Admin built in** — tune direction, alpha fade and encoding live, then export production textures and a copy-paste config
- **Zero dependencies** — raw WebGL, ~64 KB for everything including the admin; the admin is lazy-loaded and never reaches visitors unless opened

```bash
npm i @makashif/smoke
```

## Quick start

The effect fills its container — **give the container a height**.

### React / Next.js

```tsx
import { Smoke } from "@makashif/smoke/react";

export default function Hero() {
  return (
    <section style={{ height: "100svh", background: "#000" }}>
      <Smoke text="MAKASHIF" angle={0} fade={{ enabled: true, offset: 40 }} />
    </section>
  );
}
```

It is a client component (`"use client"` is built in) and safe to import from server components. Every prop is live — change `angle`, `fade`, `text`… and the effect follows without remounting.

### Plain HTML

```html
<div data-makashif-smoke data-text="MAKASHIF" style="height: 100vh; background: #000"></div>
<script src="https://unpkg.com/@makashif/smoke"></script>
```

### Web component — Vue, Svelte, Angular, Astro, anything

```js
import "@makashif/smoke/element";
```

```html
<makashif-smoke text="MAKASHIF" angle="90" fade fade-offset="40" style="height: 100vh"></makashif-smoke>
```

Attributes are live. In Vue, tell the compiler it is a custom element (`compilerOptions.isCustomElement: tag => tag.startsWith("makashif-")`).

### Vanilla JS

```js
import { createSmoke } from "@makashif/smoke";

const smoke = createSmoke("#hero", { image: "/logo-white.png" });
smoke.setAngle(90);
```

## Your logo: three ways in

| Source    | What you pass                           | When                                                                                                |
| --------- | --------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `text`    | `"MAKASHIF"` (`\|` breaks a line)        | No logo file yet. Any installed or loaded web font, any script — shaping is the browser's           |
| `image`   | URL, `File`, `<img>`, `<canvas>`         | You have a logo. Transparent PNG, SVG, or dark-on-light / light-on-dark — detected, trimmed, centred |
| `texture` | `{ full, half, quat }` exported textures | Production: skips in-browser encoding, starts fastest                                              |

`text` and `image` are encoded at load (~100–150 ms on a laptop). For production, export the textures from the admin and switch to `texture`.

## The admin

```js
createSmoke("#hero", { image: "/logo.png", admin: true });      // always open
createSmoke("#hero", { image: "/logo.png", admin: "query" });   // only with ?smoke-admin in the URL
smoke.openAdmin();                                               // on demand
```

`<Smoke admin />` and `<makashif-smoke admin>` work the same. Press <kbd>G</kbd> to hide and show it.

- **Direction** — where the light comes from (0° right, 90° top, 180° left, 270° bottom)
- **Alpha fade** — dissolve part of the logo into the smoke. Drag the two pointers. The fade is applied at render time and *turns with the light*, so changing the direction carries it along
- **Logo** — upload an image (with auto / alpha / dark-on-light / light-on-dark detection) or type a wordmark with font, weight and spacing; padding and opacity
- **Texture encoding** — blur, flow and glow, with a live preview of the texture on the GPU. Defaults match x.ai's own asset
- **Export** — `↓ 3 textures` saves `logo.png`, `logoHalf.png`, `logoQuat.png`; `⧉ Copy config` copies the matching `createSmoke` call; `↓ Source` saves the cleaned white-on-transparent logo

The exported PNGs are written byte-for-byte: the flow field lives in pixels whose alpha is 0, which a normal `canvas.toBlob()` destroys.

## Options

| Option           | Type                                | Default    | Notes                                                                   |
| ---------------- | ----------------------------------- | ---------- | ----------------------------------------------------------------------- |
| `text`           | `string`                            | `"SMOKE"`  | Used when neither `image` nor `texture` is set                          |
| `image`          | `string \| Blob \| HTMLImageElement` |            | Any logo image                                                          |
| `texture`        | `string \| { full, half?, quat? }`   |            | Pre-encoded textures from the admin                                     |
| `font`           | `{ family, weight, letterSpacing, lineHeight, italic }` | Helvetica 700 | For `text`                                             |
| `prep`           | `{ mode, padding }`                 | `auto`, `0.19` | `mode`: `auto` \| `alpha` \| `dark` \| `light`                   |
| `angle`          | `number`                            | `0`        | Light direction in degrees                                              |
| `fade`           | `boolean \| { enabled, offset, start, end, space }` | off | `offset` is relative to the light; `start`/`end` from −1 to 1 across the screen, or across the logo with `space: "logo"` |
| `opacity`        | `number`                            | `1`        | Logo opacity                                                            |
| `detail`         | `number`                            | `1`        | Turbulence detail 0–1. Lower is calmer, smoother and cheaper: good for quality tiers |
| `core`           | `number`                            | `0`        | With a `color`: how far the hottest core of the light blooms to white, 0–1 |
| `encode`         | `{ blur, flow, gain }`              | `20, 0.16, 1.5` | Texture encoding (`text`/`image` sources)                        |
| `interactive`    | `boolean`                           | `true`     | Pointer and touch stir the smoke                                        |
| `pauseOffscreen` | `boolean`                           | `true`     | Stops rendering while scrolled away                                     |
| `dpr`            | `number`                            | `1`        | Canvas pixel ratio (0.5–2). The effect is soft — 1 is plenty            |
| `color`          | `string \| [r, g, b]`               | blue/red   | Tint for star, glow and trail: any CSS colour, or linear RGB 0–1        |
| `transparent`    | `boolean`                           | `false`    | Alpha output instead of opaque black — the page shows through. Fixed at creation |
| `anchor`         | `Element \| string \| ref`          |            | Pin the 1200×576 logo frame to an element's box (an `<img>`/`<svg>` of the same aspect), followed every frame |
| `admin`          | `boolean \| "query"`                 | `false`    | Mount the admin panel                                                   |
| `onShow`         | `(smoke) => void`                   |            | First frame on screen (the canvas also gets `data-ready`)               |
| `onStats`        | `({ fps, scale }) => void`          |            | Once a second                                                           |
| `onError`        | `(error) => void`                   |            | Load or WebGL failures                                                  |

## Controller

`createSmoke()` returns a controller (also `element.smoke` on the web component, `onReady` in React):

```ts
smoke.setAngle(90);
smoke.setFade({ enabled: true, offset: 40, start: -0.8, end: 0.6 });
smoke.setOpacity(0.9);
smoke.setColor("oklch(0.7 0.2 300)"); // null = default blue/red
smoke.setDpr(0.75);
smoke.setAnchor(document.querySelector("#logo"));
await smoke.setText("NEW NAME", { weight: 500 });
await smoke.setImage(file);
await smoke.setTexture({ full: "/smoke/logo.png", half: "/smoke/logoHalf.png", quat: "/smoke/logoQuat.png" });
smoke.on("stats", ({ fps }) => {});
smoke.on("ready", () => {}); // first frame drawn; also smoke.ready
smoke.destroy();
```

## Encoder, standalone

The texture pipeline is exported for build scripts and tools:

```js
import { loadImage, prepareSource, encodeAll, encodePNG } from "@makashif/smoke/encoder";

const source = prepareSource(await loadImage(file));        // white-on-transparent, 1200×576
for (const texture of encodeAll(source)) {
  const png = await encodePNG(texture);                     // logo.png, logoHalf.png, logoQuat.png
}
```

## Behaviour notes

- Sized from its container (a `ResizeObserver`), not the window — drop it into any box
- The canvas sits at `z-index: -1` inside the container, so your content renders on top
- Adaptive resolution keeps the frame rate up on slow GPUs, and a paused tab never reads as a slow GPU
- Respects the page being hidden or scrolled off screen
- No WebGL? It fails quietly and calls `onError`

## License

MIT © Muhammad Makashif
