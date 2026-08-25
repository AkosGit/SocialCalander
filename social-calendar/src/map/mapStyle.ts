/**
 * D-M8-1: M8 builds against MapLibre GL with Carto's keyless `dark-matter`
 * vector style, not the prototype's Leaflet + CSS-invert page. This is where
 * that ruling lives.
 */
export const MAP_STYLE_URL = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json'

/**
 * Not decorative: Carto and OpenStreetMap both require this attribution to be
 * shown alongside the tiles. A later reader must not drop it.
 */
export const MAP_ATTRIBUTION = '© OpenStreetMap contributors © CARTO'
