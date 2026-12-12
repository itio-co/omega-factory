import { DEFAULT_MODEL } from './default';
import type { Model } from './load';

/** The model the scenes are built from: the bundled YAML, or one loaded via ?yaml= / the editor. */
export let ACTIVE: Model = DEFAULT_MODEL;
export function setActive(m: Model) {
  ACTIVE = m;
}
