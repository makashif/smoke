import type { CSSProperties, ReactNode, ReactElement, HTMLAttributes } from "react";
import type { SmokeController, SmokeOptions } from "./index";

export interface SmokeProps
  extends SmokeOptions,
    Omit<HTMLAttributes<HTMLDivElement>, "onError"> {
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
  /** The controller, right after mount */
  onReady?: (smoke: SmokeController) => void;
}

export declare function Smoke(props: SmokeProps): ReactElement;
export default Smoke;
