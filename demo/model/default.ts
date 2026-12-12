import core from '../data/core.yaml?raw';
import factory from '../data/factory.yaml?raw';
import world from '../data/world.yaml?raw';
import { formatIssue, load, type Model, type Source } from './load';

/** The bundled demo model: core (flow kinds, cargo, systems), the factory board and the world. */
export const DEFAULT_SOURCES: Source[] = [
  { name: 'core.yaml', text: core },
  { name: 'factory.yaml', text: factory },
  { name: 'world.yaml', text: world },
];
const r = load(DEFAULT_SOURCES);
if (!r.model) throw new Error('bundled model is invalid:\n' + r.issues.map(formatIssue).join('\n'));
export const DEFAULT_MODEL: Model = r.model;
export const DEFAULT_ISSUES = r.issues;
