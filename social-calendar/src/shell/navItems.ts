export interface NavItem { label: string; path: string }
export const NAV_ITEMS: NavItem[] = [
  { label: 'Sections', path: '/sections' },
  { label: 'Events', path: '/calendar' },   // prototype quirk: "Events" → calendar
  { label: 'Tasks', path: '/tasks' },
  { label: 'Map', path: '/map' },
  { label: 'Capture', path: '/capture' },
  { label: 'Timeline', path: '/timeline' },
  { label: 'Digest', path: '/digest' },
  { label: 'Insights', path: '/insights' },
  { label: 'Search', path: '/search' },
  { label: 'Settings', path: '/settings' },
]
