import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

// A smoke test for the demo board with a stub DOM and a stub WebGL renderer: no browser needed.
class Fake {
  style: Record<string, string> = {};
  children: Fake[] = [];
  dataset: Record<string, string> = {};
  listeners: Record<string, ((e: unknown) => void)[]> = {};
  classList = { add() {}, remove() {}, toggle() {}, contains: () => false };
  clientWidth = 400;
  clientHeight = 800;
  hidden = false;
  innerHTML = '';
  textContent = '';
  className = '';
  onclick: unknown = null;
  tabIndex = 0;
  addEventListener(t: string, f: (e: unknown) => void) {
    (this.listeners[t] ??= []).push(f);
  }
  fire(t: string, e: Record<string, unknown> = {}) {
    for (const f of this.listeners[t] ?? []) f({ preventDefault() {}, pointerId: 1, ...e });
  }
  appendChild(c: Fake) {
    this.children.push(c);
    return c;
  }
  remove() {}
  append(...c: Fake[]) {
    this.children.push(...c);
  }
  querySelector() {
    return new Fake();
  }
  querySelectorAll() {
    return [] as Fake[];
  }
  setAttribute() {}
  setPointerCapture() {}
  prepend() {}
  insertBefore() {}
  closest() {
    return null;
  }
  scrollIntoView() {}
  firstChild = null;
  offsetWidth = 0;
  removeEventListener() {}
  getRootNode() {
    return { addEventListener() {}, removeEventListener() {} };
  }
  getContext() {
    return {};
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 400, height: 800 };
  }
}
vi.mock('three', async (orig) => {
  const t = await orig<typeof import('three')>();
  class StubRenderer {
    domElement = Object.assign(new Fake(), {
      ownerDocument: { addEventListener() {}, removeEventListener() {} },
    });
    info = { autoReset: true, reset() {}, render: { calls: 0, triangles: 0 } };
    renders = 0;
    shadowMap = { enabled: false, type: 0 };
    setPixelRatio() {}
    setSize() {}
    getPixelRatio() {
      return 1;
    }
    render() {
      this.renders++;
    }
  }
  return { ...t, WebGLRenderer: StubRenderer };
});

describe('board smoke test', () => {
  it('builds the board with docks and storage and animates stock without throwing', async () => {
    const frames: ((t: number) => void)[] = [];
    const body = new Fake();
    vi.stubGlobal('document', {
      body,
      hidden: false,
      baseURI: 'http://x/',
      createElement: () => new Fake(),
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener() {},
    });
    vi.stubGlobal('window', { devicePixelRatio: 2 });
    vi.stubGlobal('location', { search: '?theme=skylab', href: 'http://x/' });
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
      },
    );
    vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => frames.push(f));
    const { startBoard } = await import('../../demo/board');
    const container = new Fake();
    startBoard(container as unknown as HTMLElement);
    let now = 1000;
    for (let i = 0; i < 900; i++) {
      now += 16;
      for (const f of frames.splice(0)) f(now);
    }
    expect(container.innerHTML).toBe('');
    expect(container.children.length).toBeGreaterThan(0);
  });
});
