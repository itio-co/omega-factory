export type ThemeId = 'diorama' | 'skylab';
export type Theme = {
  id: ThemeId;
  name: string;
  sun: { color: string; intensity: number };
  hemi: { sky: string; ground: string; intensity: number };
  colors: Record<string, string>;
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

export const THEMES: Record<ThemeId, Theme> = { diorama, skylab };
const KEY = 'omega-demo-theme';
export function loadThemeId(): ThemeId {
  const q = new URLSearchParams(location.search).get('theme');
  if (q === 'diorama' || q === 'skylab') return q;
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'diorama' || saved === 'skylab') return saved;
  } catch {
    /* storage blocked */
  }
  return 'diorama';
}
export function saveThemeId(id: ThemeId) {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    /* storage blocked */
  }
}
