export type ThemeId = 'nuri' | 'diorama' | 'skylab';
export type Theme = {
  id: ThemeId;
  name: string;
  sun: { color: string; intensity: number };
  hemi: { sky: string; ground: string; intensity: number };
  colors: Record<string, string>;
};

// A bright, clean logistics-yard look (snowy pale ground, white buildings with blue structural trim, slate and steel).
const nuri: Theme = {
  id: 'nuri',
  name: 'Yard',
  sun: { color: '#ffffff', intensity: 2.7 },
  hemi: { sky: '#f4f7ff', ground: '#c7d0e2', intensity: 1.35 },
  colors: {
    bg: '#eef1f6',
    slab: '#f6f7fa',
    slabSide: '#dde2ea',
    floor: '#ffffff',
    grid: '#eef1f6',
    planeA: '#fbfcfd',
    planeB: '#f5f7fa',
    planeC: '#eff2f7',
    corridor: '#e4e8ef',
    gridLine: '#d8dde7',
    route: '#6b7488',
    dark: '#4b5875',
    light: '#ffffff',
    metal: '#c3cad6',
    glass: '#cfe0ff',
    accent: '#2f55e6',
    glow: '#ff9a3d',
    a1: '#2f55e6',
    a2: '#5b7bff',
    a3: '#e9edf3',
    leaf: '#9db8a0',
    trunk: '#8a7a66',
    ring: '#2f55e6',
    modeRoad: '#d9791f',
    modeSea: '#1f56c4',
    modeRail: '#7b3fd1',
    modeAir: '#e63a6a',
    ore: '#c08457',
    ingot: '#7d96ff',
    plate: '#8aa0b8',
    gear: '#9a85b8',
    frame: '#3dbf8a',
    ocean: '#c9dcf2',
    landA: '#f7f8fb',
    landB: '#eaf1ec',
    landC: '#f3efe8',
    landD: '#eceff7',
    border: '#2f55e6',
    regionLine: '#b8c2d6',
    hl: '#2f55e6',
    atmos: '#e3ecff',
  },
};

// Guideline look: off-white ground, 2–3 main colours, one bright accent.
const diorama: Theme = {
  id: 'diorama',
  name: 'Diorama',
  sun: { color: '#fff2dc', intensity: 2.6 },
  hemi: { sky: '#fdfbf3', ground: '#bfb89c', intensity: 1.05 },
  colors: {
    bg: '#ece8dc',
    slab: '#e2ddca',
    slabSide: '#cfc8af',
    floor: '#f6f3ea',
    grid: '#e6e1d0',
    planeA: '#f7f4ea',
    planeB: '#f1eedf',
    planeC: '#ebe7d5',
    corridor: '#dcd6c0',
    gridLine: '#cfc8ac',
    route: '#cdc8b4',
    dark: '#5b634f',
    light: '#faf7ee',
    metal: '#8c948a',
    glass: '#9fc4bb',
    accent: '#e9a93b',
    glow: '#f39a3d',
    a1: '#7d8a69',
    a2: '#6f9a9c',
    a3: '#b9875a',
    leaf: '#8fa77a',
    trunk: '#8a7458',
    ring: '#e9a93b',
    modeRoad: '#8a5a3a',
    modeSea: '#2f5f9a',
    modeRail: '#7a4fa0',
    modeAir: '#e0662f',
    ore: '#b98450',
    ingot: '#6f9a9c',
    plate: '#7895ab',
    gear: '#9a85b8',
    frame: '#6f9a78',
    ocean: '#a8c9c5',
    landA: '#e6dfc6',
    landB: '#d6dcb9',
    landC: '#eadbbb',
    landD: '#cdd9c8',
    border: '#7d8a69',
    regionLine: '#a89f80',
    hl: '#e9a93b',
    atmos: '#fff1c9',
  },
};

// Our own bright pastel "Sky Lab" look (inspired by friendly 3D learning boards; own palette).
const skylab: Theme = {
  id: 'skylab',
  name: 'Sky Lab',
  sun: { color: '#ffffff', intensity: 2.3 },
  hemi: { sky: '#eef8ff', ground: '#b9d3e3', intensity: 1.3 },
  colors: {
    bg: '#e4f2fb',
    slab: '#ffffff',
    slabSide: '#d3e6f3',
    floor: '#f5fbff',
    grid: '#e4f0f8',
    planeA: '#f6fbff',
    planeB: '#ebf6fd',
    planeC: '#e0f1fb',
    corridor: '#cde2f0',
    gridLine: '#b9d5e8',
    route: '#d2e2ee',
    dark: '#3f5b75',
    light: '#ffffff',
    metal: '#a9bccb',
    glass: '#9edcf6',
    accent: '#ff7f66',
    glow: '#ffb15c',
    a1: '#78c0ee',
    a2: '#6ccfae',
    a3: '#b39cf2',
    leaf: '#7fd6b2',
    trunk: '#c9a98a',
    ring: '#ff7f66',
    modeRoad: '#d9791f',
    modeSea: '#1f56c4',
    modeRail: '#7b3fd1',
    modeAir: '#e63a6a',
    ore: '#f3a67c',
    ingot: '#78c0ee',
    plate: '#8eb2ff',
    gear: '#b39cf2',
    frame: '#6ccfae',
    ocean: '#8fcdf2',
    landA: '#fbfdff',
    landB: '#e5f6ec',
    landC: '#fff0e3',
    landD: '#ece6ff',
    border: '#5f9cc6',
    regionLine: '#9bc3df',
    hl: '#ff7f66',
    atmos: '#c7e8ff',
  },
};

export const THEMES: Record<ThemeId, Theme> = { nuri, diorama, skylab };
const isTheme = (v: string | null): v is ThemeId =>
  v === 'nuri' || v === 'diorama' || v === 'skylab';
const KEY = 'omega-demo-theme';
export function loadThemeId(): ThemeId {
  const q = new URLSearchParams(location.search).get('theme');
  if (isTheme(q)) return q;
  try {
    const saved = localStorage.getItem(KEY);
    if (isTheme(saved)) return saved;
  } catch {
    /* storage blocked */
  }
  return 'nuri';
}
export function saveThemeId(id: ThemeId) {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    /* storage blocked */
  }
}
