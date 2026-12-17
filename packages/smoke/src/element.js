import { createSmoke } from "./engine.js";
import { optionsFromAttributes } from "./attributes.js";

// Safe to import during SSR: no DOM, no definition
const Base = typeof HTMLElement !== "undefined" ? HTMLElement : class {};

const OBSERVED = [
  "texture", "texture-half", "texture-quat", "image", "text",
  "font-family", "font-weight", "letter-spacing", "mode", "padding",
  "angle", "opacity", "detail", "core", "fade", "fade-offset", "fade-start", "fade-end", "fade-space",
  "interactive", "dpr", "admin", "color", "anchor",
];

/**
 * <makashif-smoke text="MAKASHIF" angle="90" fade fade-offset="40"></makashif-smoke>
 * Works in plain HTML, Vue, Svelte, Angular, Astro… Fills its box; give it a height.
 */
export class MakashifSmokeElement extends Base {
  static get observedAttributes() {
    return OBSERVED;
  }

  connectedCallback() {
    if (!this.style.display) this.style.display = "block";
    this._smoke = createSmoke(this, optionsFromAttributes((n) => this.getAttribute(n)));
  }

  disconnectedCallback() {
    this._smoke?.destroy();
    this._smoke = null;
  }

  attributeChangedCallback(name, previous, value) {
    const smoke = this._smoke;
    if (!smoke || previous === value) return;
    const o = optionsFromAttributes((n) => this.getAttribute(n));
    if (name === "angle") smoke.setAngle(o.angle ?? 0);
    else if (name === "opacity") smoke.setOpacity(o.opacity ?? 1);
    else if (name === "detail") smoke.setDetail(o.detail ?? 1);
    else if (name === "core") smoke.setCore(o.core ?? 0);
    else if (name.startsWith("fade")) smoke.setFade(o.fade ?? { enabled: false });
    else if (name === "color") smoke.setColor(o.color ?? null);
    else if (name === "dpr") smoke.setDpr(o.dpr ?? 1);
    else if (name === "anchor") smoke.setAnchor(o.anchor ?? null);
    else if (name === "interactive") smoke.setInteractive(o.interactive ?? true);
    else if (name === "admin") return;
    else if (name === "mode" || name === "padding") smoke.setPrep(o.prep ?? {});
    else if (name.startsWith("font") || name === "letter-spacing") smoke.setFont(o.font ?? {});
    else if (o.texture) smoke.setTexture(o.texture);
    else if (o.image) smoke.setImage(o.image);
    else if (o.text != null) smoke.setText(o.text);
  }

  /** The underlying controller — setAngle, setFade, openAdmin, … */
  get smoke() {
    return this._smoke;
  }
}

export function defineSmokeElement(tag = "makashif-smoke") {
  if (typeof customElements !== "undefined" && !customElements.get(tag)) {
    customElements.define(tag, MakashifSmokeElement);
  }
}

defineSmokeElement();
