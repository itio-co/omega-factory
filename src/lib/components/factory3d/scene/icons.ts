const svg = (body: string) =>
  '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  body +
  '</svg>';
export const ICONS = {
  info: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><path d="M12 7.5h.01"/>'),
  palette: svg(
    '<path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.6-.8 1.6-1.6 0-1.2-1-1.6-1-2.6 0-.9.7-1.5 1.6-1.5H16a5 5 0 0 0 5-5C21 6.4 17 3 12 3z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10" cy="7" r="1.2"/><circle cx="15" cy="7.5" r="1.2"/>',
  ),
  play: svg('<path d="M7 5l12 7-12 7z"/>'),
  pause: svg('<path d="M8 5v14"/><path d="M16 5v14"/>'),
  close: svg('<path d="M6 6l12 12"/><path d="M18 6L6 18"/>'),
  check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  rotate: svg('<path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v5h-5"/>'),
  board: svg('<rect x="3" y="7" width="18" height="12" rx="3"/><path d="M8 7V4h8v3"/>'),
  globe: svg(
    '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c3 3.2 3 14.8 0 18"/><path d="M12 3c-3 3.2-3 14.8 0 18"/>',
  ),
  network: svg(
    '<circle cx="5" cy="6" r="2.2"/><circle cx="5" cy="18" r="2.2"/><circle cx="19" cy="12" r="2.6"/><path d="M7 7l10 4"/><path d="M7 17l10-4"/>',
  ),
  bolt: svg('<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>'),
  coin: svg(
    '<circle cx="12" cy="12" r="8"/><path d="M9.5 9.5h4a1.5 1.5 0 0 1 0 3h-3a1.5 1.5 0 0 0 0 3h4"/>',
  ),
  fit: svg(
    '<path d="M4 9V4h5"/><path d="M20 9V4h-5"/><path d="M4 15v5h5"/><path d="M20 15v5h-5"/>',
  ),
  tree: svg(
    '<path d="M4 5h6"/><path d="M8 5v14"/><path d="M8 12h4"/><path d="M8 19h4"/><rect x="12" y="9" width="8" height="6" rx="2"/><rect x="12" y="16" width="8" height="6" rx="2"/>',
  ),
  chevron: svg('<path d="M9 6l6 6-6 6"/>'),
  back: svg('<path d="M15 6l-6 6 6 6"/>'),
  search: svg('<circle cx="11" cy="11" r="6"/><path d="M20 20l-4-4"/>'),
  enter: svg('<path d="M5 12h12"/><path d="M13 7l5 5-5 5"/>'),
  pin: svg(
    '<path d="M12 21s-6-5.5-6-10a6 6 0 0 1 12 0c0 4.500-6 10-6 10z"/><circle cx="12" cy="11" r="2"/>',
  ),
  flag: svg('<path d="M6 21V4"/><path d="M6 5h11l-2 4 2 4H6"/>'),
  grid: svg(
    '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 12h16"/><path d="M12 4v16"/>',
  ),
  layers: svg('<path d="M12 4l9 5-9 5-9-5z"/><path d="M3 14l9 5 9-5"/>'),
  cog: svg(
    '<circle cx="12" cy="12" r="3"/><path d="M12 3v3"/><path d="M12 18v3"/><path d="M3 12h3"/><path d="M18 12h3"/><path d="M5.600 5.600l2.100 2.100"/><path d="M16.300 16.300l2.100 2.100"/><path d="M5.600 18.400l2.100-2.100"/><path d="M16.300 7.700l2.100-2.100"/>',
  ),
  crate: svg('<path d="M4 8l8-4 8 4v8l-8 4-8-4z"/><path d="M4 8l8 4 8-4"/><path d="M12 12v8"/>'),
  dock: svg(
    '<rect x="4" y="9" width="16" height="10" rx="1.500"/><path d="M9 19v-6h6v6"/><path d="M4 9l2-4h12l2 4"/>',
  ),
  building: svg(
    '<rect x="6" y="4" width="12" height="17" rx="1.500"/><path d="M10 8h.01"/><path d="M14 8h.01"/><path d="M10 12h.01"/><path d="M14 12h.01"/><path d="M10 21v-4h4v4"/>',
  ),
  factory: svg('<path d="M3 20V10l6 3V10l6 3V6h4v14z"/><path d="M7 20v-3"/><path d="M12 20v-3"/>'),
  route: svg(
    '<circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h6a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h6"/>',
  ),
  road: svg(
    '<path d="M8 3L5 21"/><path d="M16 3l3 18"/><path d="M12 5v3"/><path d="M12 11v3"/><path d="M12 17v3"/>',
  ),
  ship: svg('<path d="M3 15l2 5h14l2-5z"/><path d="M7 15V9h10v6"/><path d="M12 9V4"/>'),
  train: svg(
    '<rect x="6" y="3" width="12" height="14" rx="3"/><path d="M6 11h12"/><path d="M9 21l2-4"/><path d="M15 21l-2-4"/>',
  ),
  plane: svg(
    '<path d="M21 15l-8-4V5a1 1 0 0 0-2 0v6l-8 4v2l8-2v4l-2 1v1l3-.500 3 .500v-1l-2-1v-4l8 2z"/>',
  ),
  dot: svg('<circle cx="12" cy="12" r="3.500"/>'),
};
