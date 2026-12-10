/* Where the simulator finds the outline road files (one per Africapolis agglomeration, 624 MB in all, too large
   for this site): on the published site, a separate GitHub Pages site; when the page is opened locally, ../data/roads_v2/. */
window.ROADS_V2_BASE = window.ROADS_V2_BASE ||
  (location.hostname.endsWith('github.io') ? 'https://gladcolor.github.io/lift-ratio-africa-roads/data/roads_v2/' : '../data/roads_v2/');
