/* "Whole cities" explorer (v2). Settings: model lift-ratio, larval site and productivity concentration, target, and the
   habitat count (the same N in every city, or density x the city's survey area). For each Africapolis agglomeration:
     N      = fixed N, or density x survey area (50 to 3,000)
     t_nn   = v_city / sqrt(N / area)                        nearest-neighbor driving minutes per habitat
     f      = 1 - exp(c0 + c1 ln L + c2 ln p+ + c3 ln(t_nn/10) + ln b_city)      route fidelity (0 to 1)
     kappa  = exp(c_T + c_L ln L + c_x x + c_xx x^2 + c_Lx x ln L + ln a_city + u_city (ln L - ln 0.5))   extra driving of the
              priority route; x = ln(t_nn/10) clamped to the fitted range; the coefficients c are fit for each surveyed
              distribution and interpolated in ln p+ between them (the nearest one's beyond them)
     r      = (10 + t_nn (1 + kappa)) / (10 + t_nn)
     h      = visits skipped by a priority route at lift-ratio L f, from synthetic surveys in the browser (Theory.Bench)
              on a grid of habitat counts, linear in L f around L x 0.93 and interpolated in log N
     s      = 1 - (1 - h) r                                   team hours saved against nearest neighbor
     team-days, nearest neighbor = mean habitats needed in random order x (10 + t_nn) / 480; priority = that x (1 - s)
   Data: window.AGGLOS (data_v2/agglos.js), window.FIT2 (data_v2/fit.js), data_v2/city/<id>.js. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const AG = window.AGGLOS || [], FIT = window.FIT2, Th = window.Theory;
  const BY_ID = new Map(AG.map(c => [c.id, c]));
  const PRESETS = { jigjiga: { pi: 0.2033, mu: 149.65, k: 0.8987, n: 743 }, semera: { pi: 0.6455, mu: 52.18, k: 0.3978, n: 484 },
                    logiya: { pi: 0.8534, mu: 44.06, k: 0.8811, n: 176 } };
  const PRESET_REF = { jigjiga: 'j', semera: 's', logiya: 'l' };
  const REF = { fj: 'Jigjiga, fixed count', fs: 'Semera, fixed count', fl: 'Logiya, fixed count',
                sj: 'Jigjiga, scaled with area', ss: 'Semera, scaled with area', sl: 'Logiya, scaled with area' };
  const BANDS = ['10-20k', '20-50k', '50-100k', '100k-1M', '1M+'];
  const S = { L: 0.35, pi: 0.2033, mu: 149.65, k: 0.8987, T: 0.5, mode: 'density', n: 743, dens: 11.25, metric: 'saving', status: 'all',
              bands: new Set(BANDS.slice(0, 4)), city: null, ref: 'sj', stretch: false };
  const pct = v => (Math.max(0, v) * 100).toFixed(0) + '%';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const fmtInt = v => Math.round(v).toLocaleString('en-US');
  const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const darkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  const isDark = () => document.documentElement.dataset.theme === 'dark' || (document.documentElement.dataset.theme !== 'light' && darkQuery && darkQuery.matches);

  // ------------------------------------------------------------------ settings
  const SLIDERS = { L: v => (+v).toFixed(2), site: v => (v * 100).toFixed(0) + '%', k: v => (+v).toFixed(2), mu: v => (+v).toFixed(0),
                    T: v => Math.round(v * 100) + '%', n: v => String(Math.round(v)), dens: v => (+v).toFixed(1) + ' per km²' };
  const presetName = () => { for (const [nm, p] of Object.entries(PRESETS)) if (Math.abs(p.pi - S.pi) < 1e-4 && Math.abs(p.mu - S.mu) < 1e-3 && Math.abs(p.k - S.k) < 1e-4) return nm; return null; };
  function showOutputs() { for (const id in SLIDERS) $(id + 'Out').textContent = SLIDERS[id]($(id).value); }
  function toControls() {
    $('L').value = S.L; $('site').value = 1 - S.pi; $('k').value = S.k; $('mu').value = S.mu; $('T').value = S.T; $('n').value = S.n; $('dens').value = S.dens;
    $('preset').value = presetName() || 'custom'; $('countMode').value = S.mode; $('metric').value = S.metric; $('status').value = S.status;
    $('stretch').checked = S.stretch;
    document.querySelectorAll('[data-band]').forEach(b => { b.checked = S.bands.has(b.dataset.band); });
    $('nRow').hidden = S.mode !== 'fixed'; $('densRow').hidden = S.mode !== 'density';
    showOutputs();
  }
  function fromControls() {
    S.L = +$('L').value; S.pi = Math.max(0, Math.min(0.95, 1 - +$('site').value)); S.k = +$('k').value; S.mu = +$('mu').value; S.T = +$('T').value;
    S.n = Math.round(+$('n').value); S.dens = +$('dens').value;
  }
  $('preset').addEventListener('change', () => {
    const p = PRESETS[$('preset').value];
    if (p) { S.pi = p.pi; S.mu = p.mu; S.k = p.k; S.n = p.n; S.ref = S.ref[0] + PRESET_REF[$('preset').value]; toControls(); }
    queue();
  });
  for (const id in SLIDERS) $(id).addEventListener('input', () => { fromControls(); showOutputs(); if (['site', 'k', 'mu'].includes(id)) $('preset').value = presetName() || 'custom'; queue(); });
  $('countMode').addEventListener('change', () => { S.mode = $('countMode').value; S.ref = (S.mode === 'fixed' ? 'f' : 's') + S.ref[1]; toControls(); queue(); });
  $('metric').addEventListener('change', () => { S.metric = $('metric').value; paint(); writeHash(); });
  $('status').addEventListener('change', () => { S.status = $('status').value; paint(); writeHash(); });
  $('stretch').addEventListener('change', () => { S.stretch = $('stretch').checked; paint(); writeHash(); });
  document.querySelectorAll('[data-band]').forEach(b => b.addEventListener('change', () => { if (b.checked) S.bands.add(b.dataset.band); else S.bands.delete(b.dataset.band); paint(); writeHash(); }));

  // ------------------------------------------------------------------ computation
  const GRID = [50, 100, 200, 400, 800, 1600, 3000];
  const benches = new Map();
  let distKey = '', M = null, R = null;
  function cityN(c) { return S.mode === 'fixed' ? S.n : Math.min(3000, Math.max(50, Math.round(S.dens * c.area))); }
  function gridFor(N) {                                     // the grid point itself, or the two around it
    if (S.mode === 'fixed') return [N];
    let i = 0;
    while (i < GRID.length - 1 && GRID[i + 1] < N) i++;
    return N <= GRID[0] ? [GRID[0]] : N >= GRID[GRID.length - 1] ? [GRID[GRID.length - 1]] : [GRID[i], GRID[i + 1]];
  }
  function atN(N, Lr0) {                                    // h at Lr0 and its slope in the route lift-ratio, random need share
    const key = [distKey, N, S.T, Lr0].join('|');
    if (benches.has(key)) return benches.get(key);
    let b = benches.get('bench|' + N);
    if (!b) { b = new Th.Bench(N, Math.max(40, Math.min(1200, Math.round(120000 / N))), 7); benches.set('bench|' + N, b); b.dk = ''; }
    if (b.dk !== distKey) { b.setModel(M); b.dk = distKey; }
    const rand = Th.meanOf(b.need('random', 0, S.T).need);
    let h0 = 0, slope = 0;
    if (Lr0 > 0) {
      const r1 = b.rhoFor(Lr0, M.rhoFor(Lr0)), l1 = b.lift(r1).mean;
      h0 = 1 - Th.meanOf(b.need('model', r1, S.T).need) / rand;
      const r2 = Math.min(0.9999, r1 + 0.03), l2 = b.lift(r2).mean;
      const h2 = 1 - Th.meanOf(b.need('model', r2, S.T).need) / rand;
      slope = l2 > l1 ? (h2 - h0) / (l2 - l1) : 0;
      h0 += slope * (Lr0 - l1);                             // to the exact Lr0
    }
    const o = { h0, slope, randShare: rand / N, Lr0 };
    benches.set(key, o);
    return o;
  }
  function interp(N, Lr) {
    const pts = gridFor(N), Lr0 = S.L * 0.93;
    const vals = pts.map(n => { const o = atN(n, Lr0); return { n, h: o.h0 + o.slope * (Lr - Lr0), rs: o.randShare }; });
    if (vals.length === 1) return vals[0];
    const w = (Math.log(N) - Math.log(vals[0].n)) / (Math.log(vals[1].n) - Math.log(vals[0].n));
    return { h: vals[0].h + w * (vals[1].h - vals[0].h), rs: vals[0].rs + w * (vals[1].rs - vals[0].rs) };
  }
  function bT(T, c) {                                       // target intercept: T30, T50, T80, linear between them
    const t = Math.min(0.8, Math.max(0.3, T));
    return t <= 0.5 ? c[0] + (c[1] - c[0]) * (t - 0.3) / 0.2 : c[1] + (c[2] - c[1]) * (t - 0.5) / 0.3;
  }
  function kCoef(pp) {                                      // kappa coefficients for share p+ (fit_v2_predictor.coef_for)
    const K = FIT.kappa, lp = Math.log(pp), xs = K.log_pplus, cs = K.coef_by_design, n = xs.length;
    if (lp <= xs[0]) return cs[0];
    if (lp >= xs[n - 1]) return cs[n - 1];
    let j = 0;
    while (j < n - 2 && lp > xs[j + 1]) j++;
    const w = (lp - xs[j]) / (xs[j + 1] - xs[j]);
    return cs[j].map((v, i) => (1 - w) * v + w * cs[j + 1][i]);
  }
  function compute() {
    const key = [S.pi, S.mu, S.k].join('|');
    if (key !== distKey) { M = Th.model(S.pi, S.mu, S.k); distKey = key; }
    const L = S.L, pp = M.pPlus, kc = kCoef(pp), fc = FIT.fidelity.coef, out = new Map(), xr = FIT.kappa.x_range;
    const lL = L > 0 ? Math.log(L) : 0, kT = bT(S.T, kc);
    for (const c of AG) {
      const p = FIT.cities[c.id];
      if (!p) continue;
      const N = cityN(c), t_nn = p[0] / Math.sqrt(N / c.area), lx = Math.min(xr[1], Math.max(xr[0], Math.log(Math.max(1e-6, t_nn / FIT.service_min))));
      let f = 1, kappa = 0, h = 0, rs = 0;
      if (L > 0) {
        f = Math.min(1, Math.max(0, 1 - Math.exp(fc[0] + fc[1] * lL + fc[2] * Math.log(pp) + fc[3] * lx + p[2])));
        kappa = Math.exp(kT + kc[3] * lL + kc[4] * lx + kc[5] * lx * lx + kc[6] * lx * lL + p[1] + p[3] * (lL - Math.log(0.5)));
      }
      const hi = interp(N, L * f);
      h = L > 0 ? Math.min(1, Math.max(0, hi.h)) : 0; rs = hi.rs;
      const r = (FIT.service_min + t_nn * (1 + kappa)) / (FIT.service_min + t_nn);
      const s = L > 0 ? 1 - (1 - h) * r : 0;
      const daysNN = rs * N * (FIT.service_min + t_nn) / 480;
      out.set(c.id, { N, saving: s, daysNN, daysRoute: daysNN * (1 - s), travel: r - 1, fidelity: f, h, t_nn });
    }
    R = { city: out, pp, G: M.G };
  }
  const quant = (s, q) => { if (!s.length) return NaN; const p = (s.length - 1) * q, lo = Math.floor(p), hi = Math.ceil(p); return s[lo] + (s[hi] - s[lo]) * (p - lo); };
  let timer = null;
  function queue() { clearTimeout(timer); $('busy').hidden = false; timer = setTimeout(() => { run(); $('busy').hidden = true; }, 60); }
  function run() { compute(); paint(); if (S.city && window.CITY2 && window.CITY2[S.city]) renderCity(window.CITY2[S.city]); writeHash(); }

  // ------------------------------------------------------------------ map
  const map = L.map('map', { preferCanvas: true, minZoom: 2, zoomSnap: 0.5 });
  map.fitBounds([[-35, -18], [37.5, 52]], { animate: false });
  const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/';
  const ATTR = 'Base map &copy; Esri, HERE, Garmin, &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, and the GIS user community';
  map.createPane('labels'); map.getPane('labels').style.zIndex = 450; map.getPane('labels').style.pointerEvents = 'none';
  let base = null, labels = null;
  function setBase() {
    if (base) map.removeLayer(base);
    if (labels) map.removeLayer(labels);
    const tone = isDark() ? 'Dark' : 'Light';
    base = L.tileLayer(`${ESRI}World_${tone}_Gray_Base/MapServer/tile/{z}/{y}/{x}`, { attribution: ATTR, maxZoom: 16 }).addTo(map);
    labels = L.tileLayer(`${ESRI}World_${tone}_Gray_Reference/MapServer/tile/{z}/{y}/{x}`, { pane: 'labels', maxZoom: 16 }).addTo(map);
  }
  setBase();
  const renderer = L.canvas({ padding: 0.5 }), layer = L.layerGroup().addTo(map), outlineLayer = L.layerGroup().addTo(map), markers = new Map();
  for (const c of [...AG].sort((a, b) => b.pop - a.pop)) {
    const mk = L.circleMarker([c.lat, c.lon], { renderer, radius: 2 + 4 * Math.max(0, Math.log(c.pop / 1e4) / Math.log(300)), weight: 1, fillOpacity: 0.9 });
    mk.on('click', () => selectCity(c.id));
    mk.bindTooltip(() => tip(c), { className: 'city-tip', direction: 'top', offset: [0, -4] });
    markers.set(c.id, mk);
  }
  const METRICS = {
    saving: { name: 'Team hours saved, priority route against nearest neighbor', fmt: pct, tick: pct, dom: () => [0, 0.6] },
    daysRoute: { name: 'Team-days to the target, priority route', fmt: v => v.toFixed(1) + ' team-days', tick: v => v.toFixed(1), dom: d => [0, quant(d.daysNN, 0.95) * 1.05] },
    daysNN: { name: 'Team-days to the target, nearest neighbor', fmt: v => v.toFixed(1) + ' team-days', tick: v => v.toFixed(1), dom: d => [0, quant(d.daysNN, 0.95) * 1.05] },
    travel: { name: 'Extra time per habitat on a priority route', fmt: v => '+' + pct(v), tick: pct, dom: () => [0, 0.6] },
    fidelity: { name: 'Route fidelity (share of the lift-ratio kept on the roads)', fmt: v => v.toFixed(2), tick: v => v.toFixed(2), dom: () => [0.6, 1] },
  };
  const val = c => { const x = R && R.city.get(c.id); return x ? x[S.metric] : null; };
  function tip(c) { const v = val(c), m = METRICS[S.metric], x = R && R.city.get(c.id); return `<b>${esc(c.name)}</b>, ${esc(c.country)}<br>${fmtInt(c.pop)} people (2020), ${c.area.toFixed(0)} km²${x ? `, ${fmtInt(x.N)} habitats` : ''}<br>${m.name}: <b>${v == null ? 'n/a' : m.fmt(v)}</b>`; }
  const visible = c => S.bands.has(c.band) && (S.status === 'all' || (S.status === 'cases' ? /indigenous cases in 2024/.test(c.status || '') : /^malaria-free/.test(c.status || '')));
  const hexRgb = h => [0, 2, 4].map(i => parseInt(h.replace('#', '').slice(i, i + 2), 16));
  function ramp(t) {
    const st = ['--seq-1', '--seq-2', '--seq-3', '--seq-4', '--seq-5'].map(n => hexRgb(css(n)));
    const x = Math.min(1, Math.max(0, t)) * 4, i = Math.min(3, Math.floor(x)), f = x - i;
    const c = st[i].map((v, j) => Math.round(v + (st[i + 1][j] - v) * f));
    return `rgb(${c[0]},${c[1]},${c[2]})`;
  }
  function paint() {
    if (!R) return;
    const shown = AG.filter(visible), m = METRICS[S.metric];
    const vals = shown.map(val).filter(v => v != null && isFinite(v)).sort((a, b) => a - b);
    const all = { daysNN: shown.map(c => R.city.get(c.id)).filter(Boolean).map(x => x.daysNN).sort((a, b) => a - b) };
    let [lo, hi] = m.dom(all);
    if (S.stretch && vals.length) { lo = quant(vals, 0.02); hi = quant(vals, 0.98); }
    if (!(hi > lo)) hi = lo + 1e-6;
    layer.clearLayers();
    const ring = css('--surface'), sel = css('--ink');
    for (const c of shown) {
      const v = val(c), mk = markers.get(c.id), on = c.id === S.city;
      mk.setStyle({ fillColor: v == null ? css('--muted') : ramp((v - lo) / (hi - lo)), color: on ? sel : ring, weight: on ? 2.5 : 0.8 });
      layer.addLayer(mk);
    }
    if (S.city && markers.has(S.city)) markers.get(S.city).bringToFront();
    $('legend').innerHTML = `<div class="cap">${esc(m.name)}, predicted for the settings above${S.stretch ? '; colors stretched' : ''}.</div>` +
      `<div class="ramp grad" style="background:linear-gradient(90deg,${[0, 0.25, 0.5, 0.75, 1].map(ramp).join(',')})"></div>` +
      `<div class="ticks">${[0, 0.25, 0.5, 0.75, 1].map(t => `<span>${m.tick(lo + t * (hi - lo))}</span>`).join('')}</div>`;
    $('mapCount').textContent = `${fmtInt(shown.length)} agglomerations shown. Median: ${vals.length ? m.fmt(quant(vals, 0.5)) : 'n/a'}; 5th to 95th percentile ${vals.length ? m.fmt(quant(vals, 0.05)) + ' to ' + m.fmt(quant(vals, 0.95)) : 'n/a'}.`;
    const byBand = BANDS.map(b => { const v = AG.filter(c => c.band === b && R.city.get(c.id)).map(c => R.city.get(c.id).saving).sort((x, y) => x - y); return `<tr><td>${b}</td><td>${fmtInt(v.length)}</td><td>${v.length ? pct(quant(v, 0.5)) : 'n/a'}</td><td>${v.length ? pct(quant(v, 0.1)) + ' to ' + pct(quant(v, 0.9)) : ''}</td></tr>`; }).join('');
    $('bandTable').innerHTML = `<thead><tr><th>Population</th><th>Agglomerations</th><th>Median hours saved</th><th>10th to 90th percentile</th></tr></thead><tbody>${byBand}</tbody>`;
  }

  // ------------------------------------------------------------------ city panel
  window.CITY2 = window.CITY2 || {};
  const load = id => window.CITY2[id] ? Promise.resolve(window.CITY2[id]) : new Promise((res, rej) => {
    const t = document.createElement('script'); t.src = `data_v2/city/${id}.js`;
    t.onload = () => (window.CITY2[id] ? res(window.CITY2[id]) : rej(new Error('empty'))); t.onerror = () => rej(new Error('missing'));
    document.head.appendChild(t);
  });
  const qt = (a, q) => { const v = a.filter(x => x != null && isFinite(x)).sort((x, y) => x - y); return v.length ? quant(v, q) : null; };
  async function selectCity(id) {
    const c = BY_ID.get(id);
    if (!c) return;
    S.city = id;
    $('cityPane').hidden = false;
    $('cityPane').innerHTML = `<div class="city-head"><h3>${esc(c.name)}</h3><button class="btn" type="button" id="closeCity">Close</button></div><p class="note">Loading…</p>`;
    $('closeCity').addEventListener('click', closeCity);
    paint(); writeHash();
    let d;
    try { d = await load(id); } catch (e) { $('cityPane').querySelector('.note').textContent = 'The results of this agglomeration could not be loaded.'; return; }
    if (S.city !== id) return;
    outlineLayer.clearLayers();
    const poly = L.polygon(d.outline, { color: css('--ink'), weight: 1.5, fillColor: css('--blue'), fillOpacity: 0.08, interactive: false }).addTo(outlineLayer);
    map.fitBounds(poly.getBounds(), { padding: [30, 30], maxZoom: 13 });
    renderCity(d);
    if (window.matchMedia && window.matchMedia('(max-width: 900px)').matches) $('cityPane').scrollIntoView({ block: 'start' });
    else $('rail').scrollTop = $('cityPane').offsetTop - 8;
  }
  function closeCity() { S.city = null; outlineLayer.clearLayers(); $('cityPane').hidden = true; $('cityPane').innerHTML = ''; paint(); writeHash(); }
  function simLink(d, x) {
    const p = new URLSearchParams({ agglo: d.id, name: d.name + ', ' + d.country });
    const nm = presetName();
    if (nm) p.set('dist', nm); else { p.set('pi', S.pi.toFixed(4)); p.set('mu', S.mu.toFixed(2)); p.set('k', S.k.toFixed(4)); }
    p.set('n', String(Math.min(1500, x.N))); p.set('skill', S.L.toFixed(2)); p.set('back', 'v2:' + hashString());
    return 'sim/index.html?' + p.toString();
  }
  function renderCity(d) {
    const x = R.city.get(d.id), r = d.sim[S.ref];
    let html = `<div class="city-head"><h3>${esc(d.name)}</h3><button class="btn" type="button" id="closeCity">Close</button></div>` +
      `<p class="facts">${esc(d.country)}; ${fmtInt(d.population)} people (Africapolis 2020); survey area ${d.area_km2.toFixed(1)} km²${d.megacity ? '; megacity' : ''}; malaria: ${esc(d.malaria_status || 'n/a')}.</p>`;
    if (x) html += `<h4 class="sub">With the settings above (predicted)</h4><dl class="kv">` +
      `<dt>Habitats in the survey</dt><dd>${fmtInt(x.N)}</dd>` +
      `<dt>Team hours saved, priority route against nearest neighbor</dt><dd>${pct(x.saving)}</dd>` +
      `<dt>Team-days to ${pct(S.T)} of the larvae: priority route, nearest neighbor</dt><dd>${x.daysRoute.toFixed(1)}, ${x.daysNN.toFixed(1)}</dd>` +
      `<dt>Driving per habitat, nearest neighbor</dt><dd>${x.t_nn.toFixed(1)} min</dd>` +
      `<dt>Extra time per habitat on a priority route</dt><dd>+${pct(x.travel)}</dd>` +
      `<dt>Route fidelity</dt><dd>${x.fidelity.toFixed(2)}</dd></dl>` +
      `<p style="margin:0 0 6px"><a class="btn primary" href="${esc(simLink(d, x))}">Simulate these settings on its outline</a></p>` +
      `<p class="note" style="margin:0 0 14px">The simulator places habitats on the roads inside the outline${d.sim_clipped ? ' (for this large city, inside a central 250 km² of it)' : ''} and plays the field days.</p>`;
    html += `<h4 class="sub">Simulated reference: model lift-ratio 0.357, 50% target</h4>` +
      `<div class="field"><span>Distribution and habitat count of the simulated surveys</span><select id="refSel">${Object.entries(REF).filter(([k2]) => d.sim[k2]).map(([k2, v]) => `<option value="${k2}"${k2 === S.ref ? ' selected' : ''}>${v}</option>`).join('')}</select></div>`;
    if (r) {
      html += `<p class="note" style="margin:0 0 4px">${r.days_nn.length} synthetic surveys of ${fmtInt(r.N)} habitats.</p><dl class="kv">` +
        `<dt>Team hours saved, priority route against nearest neighbor</dt><dd>${pct(r.saved)}</dd>` +
        `<dt>Route fidelity</dt><dd>${r.fidelity == null ? 'n/a' : r.fidelity.toFixed(2)}</dd>` +
        `<dt>Random-order test detects the ranking</dt><dd>${pct(r.detect)}</dd></dl>` +
        `<div class="chart-title">Team-days to reach half the larvae</div><div class="chart-sub">Dot: median; bar: 10th to 90th percentile.</div><div class="chart" id="cRanges"></div>` +
        `<div class="chart-title">Measured lift-ratio in each survey</div><div class="chart" id="cHist"></div>`;
    }
    html += `<p class="note">Roads in the survey area: ${d.roads.road_km_inside == null ? 'n/a' : fmtInt(d.roads.road_km_inside) + ' km'} (${d.roads.road_km_per_km2 == null ? '' : d.roads.road_km_per_km2.toFixed(1) + ' km per km²'}). Outline: Africapolis 2020 urban extent plus 100 m.</p>`;
    $('cityPane').innerHTML = html;
    $('closeCity').addEventListener('click', closeCity);
    const sel = $('refSel');
    if (sel) sel.addEventListener('change', () => { S.ref = sel.value; renderCity(d); writeHash(); });
    if (r) {
      const row = (name, color, a) => ({ name, color, lo: qt(a, 0.1), mid: qt(a, 0.5), hi: qt(a, 0.9) });
      Charts.ranges($('cRanges'), { unit: 'team-days', rows: [row('Priority route', css('--blue'), r.days_route), row('Strict score order', css('--magenta'), r.days_strict), row('Nearest neighbor', css('--orange'), r.days_nn)] });
      Charts.histogram($('cHist'), { values: r.lift, ref: 0.357, refLabel: 'true 0.357', unit: 'measured lift-ratio', fmt: v => v.toFixed(2) });
    }
  }

  // ------------------------------------------------------------------ search and address state
  const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const INDEX = AG.map(c => ({ c, key: fold(c.name + ' ' + c.country) }));
  $('citySearch').addEventListener('input', () => {
    const q = fold($('citySearch').value.trim()), list = $('cityResults');
    list.innerHTML = '';
    if (q.length < 2) return;
    const hits = INDEX.filter(e => e.key.includes(q)).sort((a, b) => b.c.pop - a.c.pop).slice(0, 12);
    for (const { c } of hits) {
      const li = document.createElement('li'), b = document.createElement('button');
      b.type = 'button'; b.textContent = `${c.name}, ${c.country} (${fmtInt(c.pop)})`;
      b.addEventListener('click', () => { list.innerHTML = ''; $('citySearch').value = ''; selectCity(c.id); });
      li.appendChild(b); list.appendChild(li);
    }
    if (!hits.length) list.innerHTML = '<li class="note" style="padding:5px 8px">No agglomeration matches.</li>';
  });
  function hashString() {
    const h = new URLSearchParams();
    if (S.city) h.set('city', S.city);
    h.set('L', S.L.toFixed(2));
    const nm = presetName();
    if (nm) h.set('dist', nm); else { h.set('pi', S.pi.toFixed(4)); h.set('mu', S.mu.toFixed(2)); h.set('k', S.k.toFixed(4)); }
    h.set('T', S.T.toFixed(2)); h.set('mode', S.mode); h.set('n', S.n); h.set('dens', S.dens.toFixed(2)); h.set('m', S.metric);
    h.set('bands', [...S.bands].join(',')); if (S.status !== 'all') h.set('s', S.status); h.set('ref', S.ref); if (S.stretch) h.set('stretch', '1');
    return h.toString();
  }
  function writeHash() { history.replaceState(null, '', '#' + hashString()); }
  function readHash() {
    const h = new URLSearchParams(location.hash.slice(1)), num = (k, lo, hi) => { const v = parseFloat(h.get(k)); return isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null; };
    const p = PRESETS[h.get('dist')];
    if (p) { S.pi = p.pi; S.mu = p.mu; S.k = p.k; }
    const v = { pi: num('pi', 0, 0.95), mu: num('mu', 10, 400), k: num('k', 0.2, 3), L: num('L', 0, 0.6), T: num('T', 0.3, 0.8), n: num('n', 50, 3000), dens: num('dens', 1, 60) };
    for (const k in v) if (v[k] != null) S[k] = v[k];
    S.L = Math.round(S.L * 100) / 100; S.T = Math.round(S.T * 20) / 20; S.n = Math.round(S.n);
    if (['fixed', 'density'].includes(h.get('mode'))) S.mode = h.get('mode');
    if (METRICS[h.get('m')]) S.metric = h.get('m');
    if (['cases', 'free'].includes(h.get('s'))) S.status = h.get('s');
    if (h.get('bands')) S.bands = new Set(h.get('bands').split(',').filter(b => BANDS.includes(b)));
    if (REF[h.get('ref')]) S.ref = h.get('ref');
    S.stretch = h.get('stretch') === '1';
    const id = +h.get('city');
    return BY_ID.has(id) ? id : null;
  }
  if (darkQuery && darkQuery.addEventListener) darkQuery.addEventListener('change', () => { setBase(); paint(); if (S.city && window.CITY2[S.city]) renderCity(window.CITY2[S.city]); });
  const start = readHash();
  toControls();
  run();
  if (start) { selectCity(start); document.getElementById('explore2').scrollIntoView(); }
  // test hook (5_site/check_explorer_v2.py sets window.EXPLORE2_TEST before this script runs): predict any setting
  if (window.EXPLORE2_TEST) window.EXPLORE2_TEST.predict = o => { Object.assign(S, o); compute(); return Object.fromEntries(R.city); };
})();
