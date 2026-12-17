import * as api from "./index.js";
import { mountAll } from "./auto.js";
import { MakashifSmokeElement, defineSmokeElement } from "./element.js";
import { mountAdmin } from "./gui.js";

const MakashifSmoke = { ...api, mountAll, mountAdmin, MakashifSmokeElement, defineSmokeElement };
if (typeof window !== "undefined") window.MakashifSmoke = MakashifSmoke;
export default MakashifSmoke;
