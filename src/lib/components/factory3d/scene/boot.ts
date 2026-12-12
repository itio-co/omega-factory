import { setFactoryLayout } from './layout';
import { setWorldRoutes } from './routes';
import { setWorld } from './worldData';
import { setActive } from '../../../game/model/active';
import { DEFAULT_SOURCES } from '../../../game/model/default';
import { formatIssue, load, type Issue } from '../../../game/model/load';

/**
 * Before a scene starts: ?yaml=<url> loads another YAML file on top of the bundled ones (its sections replace
 * the bundled sections of the same name). Errors are listed on screen and the bundled model is kept.
 */
export async function bootModel(): Promise<Issue[]> {
  const url = new URLSearchParams(location.search).get('yaml');
  if (!url) return [];
  let text: string;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    text = await res.text();
  } catch (err) {
    const issues: Issue[] = [
      { msg: 'could not fetch ' + url + ': ' + (err as Error).message, level: 'error' },
    ];
    showIssues(issues);
    return issues;
  }
  const { model, issues } = load([...DEFAULT_SOURCES, { name: url.split('/').pop() || url, text }]);
  if (model) {
    setActive(model);
    setWorld(model);
    setWorldRoutes(model.world);
    setFactoryLayout(model.layout);
  }
  if (issues.length) showIssues(issues);
  return issues;
}

function showIssues(issues: Issue[]) {
  const el = document.createElement('div');
  el.className = 'yaml-issues';
  el.setAttribute('role', 'alert');
  const close = document.createElement('button');
  close.textContent = '×';
  close.setAttribute('aria-label', 'Close');
  close.addEventListener('click', () => el.remove());
  const list = document.createElement('ul');
  for (const i of issues) {
    const li = document.createElement('li');
    li.className = i.level;
    li.textContent = formatIssue(i);
    list.appendChild(li);
  }
  el.append(close, list);
  document.body.appendChild(el);
}
