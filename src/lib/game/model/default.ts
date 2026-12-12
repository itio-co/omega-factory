import core from '../packs/core.yaml?raw';
import parts from '../packs/parts.yaml?raw';
import factory from '../packs/factory.yaml?raw';
import views from '../packs/views.yaml?raw';
import world from '../packs/world.yaml?raw';
import { formatIssue, load, type Model, type Source } from './load';

/** The bundled model: parts (BOM, bought-in Void), core (flow kinds, cargo, systems), the factory board and the world. */
export const DEFAULT_SOURCES: Source[] = [
  { name: 'parts.yaml', text: parts },
  { name: 'core.yaml', text: core },
  { name: 'factory.yaml', text: factory },
  { name: 'world.yaml', text: world },
  { name: 'views.yaml', text: views },
];
const r = load(DEFAULT_SOURCES);
if (!r.model) throw new Error('bundled model is invalid:\n' + r.issues.map(formatIssue).join('\n'));
export const DEFAULT_MODEL: Model = r.model;
export const DEFAULT_ISSUES = r.issues;
