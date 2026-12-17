/**
 * Script-tag usage: <div data-makashif-smoke data-text="MAKASHIF"></div>
 * Every element with data-makashif-smoke is mounted on load.
 */
import { createSmoke } from "./engine.js";
import { optionsFromAttributes } from "./attributes.js";
import "./element.js";

export function mountAll(root = document) {
  return [...root.querySelectorAll("[data-makashif-smoke]")]
    .filter((el) => !el.__makashifSmoke)
    .map((el) => {
      const camel = (n) => n.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      el.__makashifSmoke = createSmoke(el, optionsFromAttributes((n) => el.dataset[camel(n)] ?? null));
      return el.__makashifSmoke;
    });
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => mountAll(), { once: true });
  } else {
    mountAll();
  }
}
