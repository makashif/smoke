import type { SmokeController } from "./index";

export declare class MakashifSmokeElement extends HTMLElement {
  readonly smoke: SmokeController | null;
}
export declare function defineSmokeElement(tag?: string): void;

declare global {
  interface HTMLElementTagNameMap {
    "makashif-smoke": MakashifSmokeElement;
  }
}
