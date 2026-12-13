// Rounds-vs-croupiers scatter plot of a floor's saved solutions (plain SVG).
//
//   scatterPlot({ solutions, par, current, fresh, others, friends, state, onPick }) -> element
//   solutionList({ solutions, current, fresh, onPick, onDelete })                   -> element
//
// solutions: [{ croupiers, rounds, at }] (the save's list, indexes are passed
//            back to onPick / onDelete)
// par:       { croupiers, rounds } or null
// current:   index of the solution loaded in the editor, or -1
// height, width: drawing size in SVG units (it scales to the container's width;
//            width defaults to a narrower drawing on phones)
// fresh:     index of the solution just found, or -1 (freshIsNew: false when
//            it was already saved)
// others:    optional [{ croupiers, rounds, count }]: everyone's scores (each
//            player's frontier points), drawn as a kernel-density background
//            heatmap clipped to everyone's frontier, with a dashed staircase
//            for that frontier
// frontier:  optional [{ croupiers, rounds }]: everyone's Pareto frontier
//            without the full heatmap (signed-out snapshot); ignored when
//            `others` is non-empty
// friends:   optional [{ uid?, name, colour?, points: [{ croupiers, rounds }] }]:
//            each friend's frontier, a coloured staircase labelled with their
//            nickname; clicking a friend in the legend highlights their line
//            and prefers selecting points along it
// state:     optional { friend, zoom } object kept across async redraws
import { h, s } from './dom.js';
import { frontierOf } from '../score.js';
import { colourFriends } from '../online.js';

const M = { l: 48, r: 18, t: 18, b: 42 };
let nextPlotId = 0;

const HEAT_STOPS = [
  [0.00, 36, 115, 82, 0],
  [0.04, 42, 128, 86, 0.03],
  [0.25, 62, 156, 98, 0.18],
  [0.55, 204, 162, 58, 0.31],
  [0.80, 244, 202, 86, 0.41],
  [1.00, 255, 240, 182, 0.50],
];
const HEAT_LUT = (() => {
  const lut = new Uint8ClampedArray(256 * 4);
  for (let i = 1; i < 256; i++) {
    const u = i / 255;
    let k = 0;
    while (k + 2 < HEAT_STOPS.length && HEAT_STOPS[k + 1][0] < u) k++;
    const [u0, r0, g0, b0, a0] = HEAT_STOPS[k];
    const [u1, r1, g1, b1, a1] = HEAT_STOPS[k + 1];
    const t = u1 > u0 ? (u - u0) / (u1 - u0) : 0;
    lut[i * 4] = Math.round(r0 + (r1 - r0) * t);
    lut[i * 4 + 1] = Math.round(g0 + (g1 - g0) * t);
    lut[i * 4 + 2] = Math.round(b0 + (b1 - b0) * t);
    lut[i * 4 + 3] = Math.round((a0 + (a1 - a0) * t) * 255);
  }
  return lut;
})();

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const scoreText = (p) => `${plural(p.croupiers, 'croupier')} · ${plural(p.rounds, 'round')}`;
// A score against par: { cls, text, title } (✓ at par, −2 under, +1 over),
// or null without both. The classes are coloured in style.css.
export function parMark(v, parV) {
  if (!Number.isFinite(v) || !Number.isFinite(parV)) return null;
  const d = v - parV;
  if (d === 0) return { cls: 'ts-at', text: '✓', title: 'At par' };
  return d < 0 ? { cls: 'ts-under', text: `−${-d}`, title: `${-d} under par` } : { cls: 'ts-over', text: `+${d}`, title: `${d} over par` };
}
export function dateText(t) {
  if (!t) return '';
  const d = new Date(t);
  return `${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}, ${d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;
}

function ticksFor(lo, hi, target) {
  const span = Math.max(hi - lo, 1);
  const base = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, span / (target + 1)))));
  let step = base * 20;
  for (const m of [1, 2, 5, 10, 20]) {
    const s = m * base;
    const first = Math.ceil((lo - 1e-9) / s) * s;
    const last = Math.floor((hi + 1e-9) / s) * s;
    if (last < first || Math.round((last - first) / s) + 1 <= target + 1) { step = s; break; }
  }
  const ticks = [];
  for (let v = Math.ceil((lo - 1e-9) / step) * step; v <= hi + 1e-9; v += step) ticks.push(v);
  return ticks;
}

// Multimodal adaptive KDE for everyone's scores:
// 1. Fit a regularized diagonal-covariance Gaussian Mixture Model via EM
//    (seeded deterministically with weighted D² / k-means++ and selected over
//    K = 1..min(M, 8) by BIC). Each component learns its own horizontal and
//    vertical spread (aspect ratio), comparing assignments via full Gaussian
//    log-density (Mahalanobis distance + log-area penalty) and regularizing
//    variances with an integer-quantization floor + conjugate prior so exact
//    integer columns or singletons never collapse.
// 2. Convert each component's spread into a within-mode KDE bandwidth and
//    blend across each score's soft responsibilities, refined with bounded
//    Abramson sharpening so dense cores stay crisp while loose clusters merge.
function fitDiagonalGMM(others, counts, totalPlayers, baseRx, baseRy, minPxX, minPxY) {
  const M_N = others.length;
  const qx2 = Math.max(0.55, minPxX * 0.65) ** 2;
  const qy2 = Math.max(0.55, minPxY * 0.65) ** 2;
  const nu0 = 1.5;
  const priorVx = (mx) => Math.max(qx2, (Math.max(0.75, baseRx * (mx + 2), minPxX)) ** 2);
  const priorVy = (my) => Math.max(qy2, (Math.max(0.75, baseRy * (my + 4), minPxY)) ** 2);

  // Normalized coordinates used only to spread initial seeds across modes.
  const u = others.map((o) => Math.log(o.croupiers + 2) / 0.15);
  const v = others.map((o) => Math.log(o.rounds + 4) / 0.12);
  const maxK = Math.min(M_N, 8);
  const nBic = Math.min(totalPlayers, 4 * M_N + 8);
  const bicScale = nBic / totalPlayers;

  let bestModel = null, bestBic = -Infinity;
  for (let K = 1; K <= maxK; K++) {
    // Deterministic farthest-first / weighted D² seeding.
    const seeds = [];
    let first = 0;
    for (let i = 1; i < M_N; i++) {
      if (counts[i] > counts[first] || (counts[i] === counts[first] &&
        (others[i].croupiers < others[first].croupiers ||
         (others[i].croupiers === others[first].croupiers && others[i].rounds < others[first].rounds)))) first = i;
    }
    seeds.push(first);
    const minD2 = new Float64Array(M_N).fill(Infinity);
    while (seeds.length < K) {
      const sIdx = seeds[seeds.length - 1];
      let pick = -1, pickScore = -1;
      for (let i = 0; i < M_N; i++) {
        const d2 = (u[i] - u[sIdx]) ** 2 + (v[i] - v[sIdx]) ** 2;
        if (d2 < minD2[i]) minD2[i] = d2;
        const score = minD2[i] * (counts[i] ** 0.35);
        if (score > pickScore) { pickScore = score; pick = i; }
      }
      if (pick < 0 || pickScore <= 0) break;
      seeds.push(pick);
    }
    const kAct = seeds.length;
    const pi = new Float64Array(kAct).fill(1 / kAct);
    const mux = Float64Array.from(seeds, (i) => others[i].croupiers);
    const muy = Float64Array.from(seeds, (i) => others[i].rounds);
    const vx = Float64Array.from(seeds, (i) => priorVx(others[i].croupiers));
    const vy = Float64Array.from(seeds, (i) => priorVy(others[i].rounds));
    const resp = new Float64Array(M_N * kAct);
    const logP = new Float64Array(kAct);

    let ll = -Infinity;
    for (let it = 0; it < 18; it++) {
      // E-step: full diagonal Gaussian log-density (Mahalanobis + area penalty).
      let nextLl = 0;
      for (let i = 0; i < M_N; i++) {
        const xi = others[i].croupiers, yi = others[i].rounds;
        let maxLp = -Infinity;
        for (let k = 0; k < kAct; k++) {
          const lp = Math.log(pi[k]) - 0.5 * Math.log(vx[k] * vy[k]) -
            0.5 * (((xi - mux[k]) ** 2) / vx[k] + ((yi - muy[k]) ** 2) / vy[k]);
          logP[k] = lp;
          if (lp > maxLp) maxLp = lp;
        }
        let sumExp = 0;
        for (let k = 0; k < kAct; k++) sumExp += Math.exp(logP[k] - maxLp);
        const logNorm = maxLp + Math.log(sumExp);
        nextLl += counts[i] * (logNorm - Math.log(2 * Math.PI));
        const base = i * kAct;
        for (let k = 0; k < kAct; k++) resp[base + k] = Math.exp(logP[k] - logNorm);
      }
      // M-step with weak conjugate variance prior + quantization floor.
      for (let k = 0; k < kAct; k++) {
        let nk = 0, sx = 0, sy = 0;
        for (let i = 0; i < M_N; i++) {
          const w = resp[i * kAct + k] * counts[i];
          nk += w; sx += w * others[i].croupiers; sy += w * others[i].rounds;
        }
        pi[k] = (nk + 0.15) / (totalPlayers + 0.15 * kAct);
        if (nk > 1e-9) { mux[k] = sx / nk; muy[k] = sy / nk; }
        let dx2 = 0, dy2 = 0;
        for (let i = 0; i < M_N; i++) {
          const w = resp[i * kAct + k] * counts[i];
          dx2 += w * (others[i].croupiers - mux[k]) ** 2;
          dy2 += w * (others[i].rounds - muy[k]) ** 2;
        }
        // Sheppard's +1/12 continuity term accounts for integer rounding.
        vx[k] = Math.max(qx2, (nu0 * priorVx(mux[k]) + dx2 + nk / 12) / (nu0 + nk));
        vy[k] = Math.max(qy2, (nu0 * priorVy(muy[k]) + dy2 + nk / 12) / (nu0 + nk));
      }
      if (Math.abs(nextLl - ll) < 1e-4) { ll = nextLl; break; }
      ll = nextLl;
    }

    const params = 5 * kAct - 1;
    const bic = ll * bicScale - 0.5 * params * Math.log(Math.max(nBic, 2));
    if (bic > bestBic) {
      bestBic = bic;
      bestModel = { K: kAct, mux, muy, vx, vy, resp };
    }
  }
  return bestModel;
}

function buildHeatModel(others, pts, pw, ph, minSpan) {
  if (!others.length) return { render: null, hiX: -Infinity, hiY: -Infinity };
  const M_N = others.length;
  const counts = others.map((o) => o.count ?? 1);
  const totalPlayers = counts.reduce((s, c) => s + c, 0);

  const valsX = pts.map((p) => p.croupiers), valsY = pts.map((p) => p.rounds);
  const rawSpanX = valsX.length ? Math.max(minSpan, Math.max(...valsX) - Math.min(...valsX)) : minSpan;
  const rawSpanY = valsY.length ? Math.max(minSpan, Math.max(...valsY) - Math.min(...valsY)) : minSpan;
  const minPxX = rawSpanX * (5.0 / pw), minPxY = rawSpanY * (5.5 / ph);

  let baseRx = 0.075, baseRy = 0.065;
  if (totalPlayers <= 1 && pts.length >= 2) {
    const mx = valsX.reduce((s, x) => s + x, 0) / valsX.length;
    const my = valsY.reduce((s, y) => s + y, 0) / valsY.length;
    const sdx = Math.sqrt(valsX.reduce((s, x) => s + (x - mx) ** 2, 0) / valsX.length);
    const sdy = Math.sqrt(valsY.reduce((s, y) => s + (y - my) ** 2, 0) / valsY.length);
    baseRx = Math.max(0.06, Math.min(0.13, (sdx / (mx + 2)) * 0.45));
    baseRy = Math.max(0.05, Math.min(0.12, (sdy / (my + 4)) * 0.45));
  }

  const sx0 = new Float64Array(M_N), sy0 = new Float64Array(M_N);
  const loneOutlier = new Uint8Array(M_N);
  if (M_N === 1) {
    const nScale = Math.max(totalPlayers, 2) ** (-1 / 12);
    sx0[0] = Math.max(0.72, baseRx * nScale * (others[0].croupiers + 2), minPxX);
    sy0[0] = Math.max(0.72, baseRy * nScale * (others[0].rounds + 4), minPxY);
  } else {
    const gmm = fitDiagonalGMM(others, counts, totalPlayers, baseRx, baseRy, minPxX, minPxY);
    const { K, vx, vy, resp } = gmm;
    const hx = new Float64Array(K), hy = new Float64Array(K), mCells = new Float64Array(K), nMass = new Float64Array(K);
    for (let k = 0; k < K; k++) {
      let mk = 0, nk = 0;
      for (let i = 0; i < M_N; i++) {
        const g = resp[i * K + k];
        mk += g; nk += g * counts[i];
      }
      mCells[k] = mk; nMass[k] = nk;
      // Within-cluster KDE smoothing factor: 1.0 on singleton modes; shrinks
      // as distinct cells fill out a mode so convolving points doesn't
      // double-count the cluster's own spread.
      const kFactor = mk <= 1.25 ? 1.0 : Math.max(0.5, 0.95 * (mk ** -0.22));
      hx[k] = Math.sqrt(vx[k]) * kFactor;
      hy[k] = Math.sqrt(vy[k]) * kFactor;
    }
    for (let i = 0; i < M_N; i++) {
      let bx = 0, by = 0, domK = 0, domG = -1;
      for (let k = 0; k < K; k++) {
        const g = resp[i * K + k];
        bx += g * hx[k];
        by += g * hy[k];
        if (g > domG) { domG = g; domK = k; }
      }
      if (domG > 0.85 && mCells[domK] < 1.2 && nMass[domK] < 1.3 && counts[i] === 1) {
        loneOutlier[i] = 1;
        bx = Math.min(bx, rawSpanX * 0.055);
        by = Math.min(by, rawSpanY * 0.065);
      }
      sx0[i] = Math.max(0.7, bx, minPxX);
      sy0[i] = Math.max(0.7, by, minPxY);
    }
  }

  // Abramson local refinement around the responsibility-blended bandwidths.
  const pilotD = new Float64Array(M_N);
  let logGeo = 0;
  for (let i = 0; i < M_N; i++) {
    let p = 0;
    for (let j = 0; j < M_N; j++) {
      const dx = (others[i].croupiers - others[j].croupiers) / sx0[j];
      const dy = (others[i].rounds - others[j].rounds) / sy0[j];
      p += (counts[j] / (sx0[j] * sy0[j])) * Math.exp(-0.5 * (dx * dx + dy * dy));
    }
    pilotD[i] = Math.max(p, 1e-12);
    logGeo += counts[i] * Math.log(pilotD[i]);
  }
  const geoMean = Math.exp(logGeo / totalPlayers);

  const sx = new Float64Array(M_N), sy = new Float64Array(M_N);
  let logArea = 0;
  for (let i = 0; i < M_N; i++) {
    const hiClamp = loneOutlier[i] ? 1.0 : 1.3;
    const lam = Math.max(0.72, Math.min(hiClamp, (pilotD[i] / geoMean) ** -0.35));
    sx[i] = Math.max(0.68, sx0[i] * lam, minPxX);
    sy[i] = Math.max(0.68, sy0[i] * lam, minPxY);
    logArea += counts[i] * Math.log(sx[i] * sy[i]);
  }
  const refArea = Math.exp(logArea / totalPlayers);
  const wPeak = new Float64Array(M_N);
  const inv2Sx2 = new Float64Array(M_N), inv2Sy2 = new Float64Array(M_N);
  for (let i = 0; i < M_N; i++) {
    const areaMod = Math.max(0.55, Math.min(1.5, (refArea / (sx[i] * sy[i])) ** 0.35));
    wPeak[i] = counts[i] * areaMod;
    inv2Sx2[i] = 0.5 / (sx[i] * sx[i]);
    inv2Sy2[i] = 0.5 / (sy[i] * sy[i]);
  }

  let maxD = 0;
  const localD = new Float64Array(M_N);
  for (let i = 0; i < M_N; i++) {
    let d = 0;
    for (let j = 0; j < M_N; j++) {
      const dx = others[i].croupiers - others[j].croupiers;
      const dy = others[i].rounds - others[j].rounds;
      d += wPeak[j] * Math.exp(-(dx * dx * inv2Sx2[j] + dy * dy * inv2Sy2[j]));
    }
    localD[i] = d;
    if (d > maxD) maxD = d;
  }
  const logDenom = Math.log1p(Math.max(maxD, 5) * 2.5);
  const fadeThresh = (Math.exp(0.12 * logDenom) - 1) / 2.5;
  let hiX = -Infinity, hiY = -Infinity;
  for (let i = 0; i < M_N; i++) {
    const k = localD[i] > fadeThresh ? Math.min(2.9, Math.sqrt(2 * Math.log(localD[i] / fadeThresh))) : 0;
    hiX = Math.max(hiX, others[i].croupiers + k * sx[i]);
    hiY = Math.max(hiY, others[i].rounds + k * sy[i]);
  }

  const cw = Math.max(96, Math.round(pw / 2)), ch = Math.max(60, Math.round(ph / 2));
  const canvas = document.createElement('canvas');
  canvas.width = cw; canvas.height = ch;
  const ctx2d = canvas.getContext?.('2d');
  if (!ctx2d) return { render: null, hiX, hiY };
  const img = ctx2d.createImageData(cw, ch);
  const field = new Float32Array(cw * ch);
  const wx = new Float32Array(cw);
  const render = (vRect) => {
    field.fill(0);
    const spanX = vRect.x1 - vRect.x0, spanY = vRect.y1 - vRect.y0;
    for (let j = 0; j < M_N; j++) {
      const o = others[j], radX = sx[j] * 3.3, radY = sy[j] * 3.3;
      if (o.croupiers + radX < vRect.x0 || o.croupiers - radX > vRect.x1 || o.rounds + radY < vRect.y0 || o.rounds - radY > vRect.y1) continue;
      const w = wPeak[j], i2x = inv2Sx2[j], i2y = inv2Sy2[j];
      const ix0 = Math.max(0, Math.floor(((o.croupiers - radX - vRect.x0) / spanX) * cw));
      const ix1 = Math.min(cw - 1, Math.ceil(((o.croupiers + radX - vRect.x0) / spanX) * cw));
      const iy0 = Math.max(0, Math.floor(((vRect.y1 - (o.rounds + radY)) / spanY) * ch));
      const iy1 = Math.min(ch - 1, Math.ceil(((vRect.y1 - (o.rounds - radY)) / spanY) * ch));
      for (let ix = ix0; ix <= ix1; ix++) {
        const dx = vRect.x0 + ((ix + 0.5) / cw) * spanX - o.croupiers;
        wx[ix] = w * Math.exp(-dx * dx * i2x);
      }
      for (let iy = iy0; iy <= iy1; iy++) {
        const dy = vRect.y1 - ((iy + 0.5) / ch) * spanY - o.rounds;
        const wy = Math.exp(-dy * dy * i2y);
        const row = iy * cw;
        for (let ix = ix0; ix <= ix1; ix++) field[row + ix] += wy * wx[ix];
      }
    }
    const data = img.data;
    for (let i = 0; i < field.length; i++) {
      const idx = field[i] > 0 ? Math.min(255, (Math.log1p(field[i] * 2.5) / logDenom * 255) | 0) * 4 : 0;
      const p = i * 4;
      data[p] = HEAT_LUT[idx];
      data[p + 1] = HEAT_LUT[idx + 1];
      data[p + 2] = HEAT_LUT[idx + 2];
      data[p + 3] = HEAT_LUT[idx + 3];
    }
    ctx2d.putImageData(img, 0, 0);
    return canvas.toDataURL();
  };
  return { render, hiX, hiY };
}

// Integer axis bounds leaving small pixel margins around point markers and
// containing the apparent upper/right extent of the heatmap without snapping
// endpoints out to distant coarse tick multiples.
function axisBounds(values, heatHi, plotPx, minSpan) {
  const pLo = Math.min(...values), pHi = Math.max(...values);
  const appHi = Math.max(pHi, Number.isFinite(heatHi) ? heatHi : pHi);
  const fLo = 16 / plotPx, fHi = 20 / plotPx;
  const estSpan = Math.max(minSpan, appHi - pLo) / Math.max(0.4, 1 - fLo - fHi);
  let lo = Math.max(0, Math.floor(pLo - Math.max(1, estSpan * fLo)));
  let hi = Math.ceil(Math.max(appHi, pHi + Math.max(1, estSpan * fHi)));
  while (hi - lo < minSpan) { hi++; if (hi - lo < minSpan && lo > 0) lo--; }
  return { lo, hi };
}

export function scatterPlot({
  solutions, par = null, current = -1, fresh = -1, freshIsNew = true, others = [], frontier = [], friends = [], onPick, height = 300, width, state = {},
}) {
  // A narrower drawing on phones, so the text isn't scaled down to nothing.
  const W = width ?? (window.innerWidth < 640 ? 360 : 520);
  const H = width || window.innerWidth >= 640 ? height : Math.round(height * 0.85);
  const pw = W - M.l - M.r, ph = H - M.t - M.b;
  friends = colourFriends(friends).filter((f) => f.points?.length);
  const fKey = (f, n) => f.uid ?? `${n}:${f.name ?? ''}`;
  const getActive = () => (friends.some((f, n) => fKey(f, n) === state.friend) ? state.friend : null);

  const validSols = solutions.filter((p) => !p.broken);
  const hasPar = par?.croupiers != null && par?.rounds != null;
  const isPar = (p) => hasPar && p.croupiers === par.croupiers && p.rounds === par.rounds;
  const overallPoints = others.length ? others : frontier;
  const pts = [...validSols, ...(hasPar ? [par] : []), ...overallPoints, ...friends.flatMap((f) => f.points)];

  const heat = buildHeatModel(others, pts, pw, ph, 4);
  const heatRender = heat.render;
  const baseX = axisBounds(pts.length ? pts.map((p) => p.croupiers) : [1], heat.hiX, pw, 4);
  const baseY = axisBounds(pts.length ? pts.map((p) => p.rounds) : [10], heat.hiY, ph, 4);
  const fullSpanX = baseX.hi - baseX.lo, fullSpanY = baseY.hi - baseY.lo;
  const minSpanX = Math.min(2, fullSpanX), minSpanY = Math.min(2, fullSpanY);
  const clampView = (v) => {
    const w = Math.min(fullSpanX, Math.max(minSpanX, v.x1 - v.x0));
    const h = Math.min(fullSpanY, Math.max(minSpanY, v.y1 - v.y0));
    const x0 = Math.max(baseX.lo, Math.min(baseX.hi - w, v.x0));
    const y0 = Math.max(baseY.lo, Math.min(baseY.hi - h, v.y0));
    return { x0, x1: x0 + w, y0, y1: y0 + h };
  };
  let view = state.zoom ? clampView(state.zoom) : { x0: baseX.lo, x1: baseX.hi, y0: baseY.lo, y1: baseY.hi };
  const isZoomed = () => (view.x1 - view.x0) < fullSpanX - 1e-6 || (view.y1 - view.y0) < fullSpanY - 1e-6;
  const atMinZoom = () => (view.x1 - view.x0) <= minSpanX + 1e-6 && (view.y1 - view.y0) <= minSpanY + 1e-6;

  const front = frontierOf(solutions);
  const plotId = ++nextPlotId;
  const clipId = `sc-clip-${plotId}`, frontClipId = `sc-front-clip-${plotId}`;

  const tip = h('div', { class: 'sc-tip hidden', role: 'tooltip' });
  const frontClipPath = s('path');
  const defs = s('defs', {},
    s('clipPath', { id: clipId }, s('rect', { x: M.l, y: M.t, width: pw, height: ph })),
    s('clipPath', { id: frontClipId }, frontClipPath));
  const axesG = s('g', { class: 'sc-axes' });
  const clippedG = s('g', { class: 'sc-clip', 'clip-path': `url(#${clipId})` });
  const boxRect = s('rect', { class: 'sc-box hidden' });
  const svg = s('svg', { class: 'sc-svg', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Your solutions: rounds against croupiers' },
    defs, axesG, clippedG, boxRect);

  const keepFocus = (e) => e.preventDefault();
  const zoomInBtn = h('button', { type: 'button', title: 'Zoom in', 'aria-label': 'Zoom in', onmousedown: keepFocus, onclick: () => zoomAtSvg(M.l + pw / 2, M.t + ph / 2, 1 / 1.4) }, '+');
  const zoomOutBtn = h('button', { type: 'button', title: 'Zoom out', 'aria-label': 'Zoom out', onmousedown: keepFocus, onclick: () => zoomAtSvg(M.l + pw / 2, M.t + ph / 2, 1.4) }, '−');
  const zoomFitBtn = h('button', { type: 'button', title: 'Reset zoom', 'aria-label': 'Reset zoom', onmousedown: keepFocus, onclick: resetZoom }, '⤢');
  const zoomBar = h('div', { class: 'sc-zoom' }, zoomInBtn, zoomOutBtn, zoomFitBtn);

  const friendBtns = friends.map((f, n) => {
    const key = fKey(f, n);
    return {
      key,
      el: h('button', {
        type: 'button', class: 'lg-friend-row', style: `--fc:${f.colour}`,
        title: `Click to highlight ${f.name ?? 'Friend'}'s frontier`,
        onclick: () => {
          state.friend = getActive() === key ? null : key;
          syncControls();
          renderPlot();
        },
      }, h('i', { class: 'lg-friend', style: { color: f.colour } }), f.name ?? 'Friend'),
    };
  });

  const legend = h('div', { class: 'sc-legend' },
    h('span', {}, h('i', { class: 'lg-dot front' }), 'your frontier'),
    h('span', {}, h('i', { class: 'lg-dot beaten' }), 'beaten'),
    current >= 0 ? h('span', {}, h('i', { class: 'lg-dot ring' }), 'loaded now') : null,
    par ? h('span', {}, h('i', { class: 'lg-par' }), 'par') : null,
    others.length ? h('span', {}, h('i', { class: 'lg-heat' }), 'everyone\'s scores') : null,
    overallPoints.length ? h('span', {}, h('i', { class: 'lg-overall' }), 'everyone\'s frontier') : null,
    friendBtns.map((b) => b.el));

  const wrap = h('div', { class: 'scatter' }, svg, zoomBar, tip, legend);

  let drag = null;
  let suppressClick = false;
  const pointers = new Map();

  function hoverTip(el, content, { tap = false } = {}) {
    const show = () => {
      if (drag?.active) return;
      tip.replaceChildren(...content().flat().filter(Boolean));
      tip.classList.remove('hidden');
      const wr = wrap.getBoundingClientRect(), er = el.getBoundingClientRect();
      const cx = er.left + er.width / 2 - wr.left, top = er.top - wr.top;
      const tw = tip.offsetWidth;
      tip.style.left = `${Math.max(4, Math.min(wr.width - tw - 4, cx - tw / 2))}px`;
      const above = top - tip.offsetHeight - 6;
      tip.style.top = `${above >= 0 ? above : er.bottom - wr.top + 6}px`;
    };
    const hide = () => tip.classList.add('hidden');
    el.addEventListener('pointerenter', show);
    el.addEventListener('pointerleave', hide);
    el.addEventListener('focus', show);
    el.addEventListener('blur', hide);
    if (tap) el.addEventListener('click', (e) => { if (!suppressClick) { e.stopPropagation(); show(); } });
  }

  function syncControls() {
    const active = getActive();
    for (const b of friendBtns) {
      const on = b.key === active;
      b.el.classList.toggle('on', on);
      b.el.setAttribute('aria-pressed', String(on));
    }
    const z = isZoomed();
    svg.classList.toggle('zoomed', z);
    svg.classList.toggle('sc-focus-friend', active !== null);
    svg.style.touchAction = z ? 'none' : 'pan-y';
    zoomInBtn.disabled = atMinZoom();
    zoomOutBtn.disabled = !z;
    zoomFitBtn.classList.toggle('hidden', !z);
  }

  function setView(next) {
    const clamped = clampView(next);
    const changed = Math.abs(clamped.x0 - view.x0) > 1e-7 || Math.abs(clamped.x1 - view.x1) > 1e-7 ||
      Math.abs(clamped.y0 - view.y0) > 1e-7 || Math.abs(clamped.y1 - view.y1) > 1e-7;
    if (!changed) return false;
    view = clamped;
    state.zoom = isZoomed() ? { ...view } : null;
    syncControls();
    renderPlot();
    return true;
  }

  function resetZoom() {
    setView({ x0: baseX.lo, x1: baseX.hi, y0: baseY.lo, y1: baseY.hi });
  }

  function zoomAtSvg(sx, sy, factor) {
    const cx = Math.max(M.l, Math.min(M.l + pw, sx));
    const cy = Math.max(M.t, Math.min(M.t + ph, sy));
    const fx = (cx - M.l) / pw, fy = (M.t + ph - cy) / ph;
    const vx = view.x0 + fx * (view.x1 - view.x0), vy = view.y0 + fy * (view.y1 - view.y0);
    const nw = (view.x1 - view.x0) * factor, nh = (view.y1 - view.y0) * factor;
    return setView({ x0: vx - fx * nw, x1: vx + (1 - fx) * nw, y0: vy - fy * nh, y1: vy + (1 - fy) * nh });
  }

  function panBySvg(dx, dy) {
    const dvx = -(dx / pw) * (view.x1 - view.x0);
    const dvy = (dy / ph) * (view.y1 - view.y0);
    return setView({ x0: view.x0 + dvx, x1: view.x1 + dvx, y0: view.y0 + dvy, y1: view.y1 + dvy });
  }

  function svgPt(clientX, clientY) {
    const m = svg.getScreenCTM();
    if (!m) return { x: M.l + pw / 2, y: M.t + ph / 2 };
    return new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
  }

  function renderPlot() {
    tip.classList.add('hidden');
    const X = (v) => M.l + ((v - view.x0) / (view.x1 - view.x0)) * pw;
    const Y = (v) => M.t + ph - ((v - view.y0) / (view.y1 - view.y0)) * ph;
    const stairInfo = (best) => {
      const yTop = Math.min(M.t - 4, Y(best[0].rounds));
      const xRight = Math.max(M.l + pw + 4, X(best[best.length - 1].croupiers));
      let d = `M${X(best[0].croupiers)} ${yTop} V${Y(best[0].rounds)}`;
      for (let i = 1; i < best.length; i++) d += ` H${X(best[i].croupiers)} V${Y(best[i].rounds)}`;
      return { d: `${d} H${xRight}`, yTop };
    };

    // grid and ticks
    axesG.replaceChildren();
    for (const v of ticksFor(view.x0, view.x1, 8)) {
      axesG.append(s('line', { class: 'sc-grid', x1: X(v), x2: X(v), y1: M.t, y2: M.t + ph }),
        s('text', { class: 'sc-tick', x: X(v), y: M.t + ph + 15, 'text-anchor': 'middle' }, String(v)));
    }
    for (const v of ticksFor(view.y0, view.y1, 5)) {
      axesG.append(s('line', { class: 'sc-grid', x1: M.l, x2: M.l + pw, y1: Y(v), y2: Y(v) }),
        s('text', { class: 'sc-tick', x: M.l - 7, y: Y(v) + 3.5, 'text-anchor': 'end' }, String(v)));
    }
    axesG.append(
      s('path', { class: 'sc-axis', d: `M${M.l} ${M.t} V${M.t + ph} H${M.l + pw}` }),
      s('text', { class: 'sc-label', x: M.l + pw / 2, y: H - 6, 'text-anchor': 'middle' }, 'Croupiers'),
      s('text', { class: 'sc-label', transform: `translate(13 ${M.t + ph / 2}) rotate(-90)`, 'text-anchor': 'middle' }, 'Rounds'),
      s('text', { class: 'sc-better', x: M.l + 8, y: M.t + ph - 8 }, '↙ better'));

    clippedG.replaceChildren();
    const activeKey = getActive();

    // other players: kernel-density heatmap clipped to everyone's frontier, and
    // a dashed staircase through the scores nobody has beaten on both axes
    if (overallPoints.length) {
      const best = [...frontierOf(overallPoints)].map((i) => overallPoints[i]).sort((a, b) => a.croupiers - b.croupiers);
      const { d, yTop } = stairInfo(best);
      if (others.length) {
        frontClipPath.setAttribute('d', `${d} V${yTop} Z`);
        const url = heatRender?.(view);
        if (url) {
          clippedG.append(s('g', { class: 'sc-heat', 'clip-path': `url(#${frontClipId})` },
            s('image', { class: 'sc-heat-img', x: M.l, y: M.t, width: pw, height: ph, preserveAspectRatio: 'none', href: url })));
        }
      }
      clippedG.append(s('path', { class: 'sc-overall', d }));
    }

    // friends: prepare each friend's frontier and screen coordinates
    const solScores = new Set(validSols.map((p) => `${p.croupiers},${p.rounds}`));
    const friendsByScore = new Map();
    const friendData = friends.map((f, n) => {
      const key = fKey(f, n);
      const best = [...frontierOf(f.points)].map((i) => f.points[i]).sort((a, b) => a.croupiers - b.croupiers);
      for (const p of best) {
        const sk = `${p.croupiers},${p.rounds}`;
        if (!friendsByScore.has(sk)) friendsByScore.set(sk, []);
        friendsByScore.get(sk).push({ name: f.name ?? 'Friend', colour: f.colour, key });
      }
      return { f, key, colour: f.colour, best, active: key === activeKey };
    });
    const allFriendCoords = friendData.flatMap((fd) => fd.best.map((p) => [X(p.croupiers), Y(p.rounds), fd.key]));

    const labelSpots = [];
    const buildFriendGroup = (fd) => {
      const { f, best, colour, active } = fd;
      const { d } = stairInfo(best);
      const vis = best.find((p) => p.croupiers >= view.x0 && p.croupiers <= view.x1 && p.rounds >= view.y0 && p.rounds <= view.y1) ?? best[0];
      const lx = Math.min(M.l + pw - 42, Math.max(M.l + 4, X(vis.croupiers) + 6));
      let ly = Y(vis.rounds) - 6, step = -12;
      while (labelSpots.some(([ox, oy]) => Math.abs(ox - lx) < 48 && Math.abs(oy - ly) < 11)) {
        ly += step;
        if (ly < M.t + 9) { ly = Y(vis.rounds) + 14; step = 12; }
      }
      labelSpots.push([lx, ly]);
      return s('g', { class: `sc-friends${active ? ' active' : ''}` },
        active ? s('path', { class: 'sc-friend-halo', d }) : null,
        s('path', { class: 'sc-friend', d, stroke: colour }),
        best.map((p) => {
          const cx = X(p.croupiers), cy = Y(p.rounds), sk = `${p.croupiers},${p.rounds}`;
          let hitR = active ? 12 : 9;
          if (!active) {
            for (const [ox, oy, ok] of allFriendCoords) {
              if (ok === fd.key) continue;
              const dist = Math.hypot(ox - cx, oy - cy);
              if (dist > 1.5) hitR = Math.max(4.5, Math.min(hitR, dist * 0.5));
            }
          }
          const also = (friendsByScore.get(sk) ?? []).filter((x) => x.key !== fd.key);
          const node = s('g', { class: 'sc-friend-node', tabindex: 0, role: 'img', 'aria-label': `${f.name ?? 'Friend'}: ${scoreText(p)}` },
            !active && solScores.has(sk) ? s('circle', { class: 'sc-friend-tie', cx, cy, r: 9, stroke: colour }) : null,
            s('circle', { class: 'sc-friend-pt', cx, cy, r: active ? 5.5 : 4, fill: colour }),
            s('circle', { class: 'sc-friend-hit', cx, cy, r: hitR }));
          hoverTip(node, () => [
            h('b', { style: { color: colour } }, f.name ?? 'Friend'),
            h('div', {}, scoreText(p)),
            isPar(p) || solScores.has(sk) || also.length ? h('div', { class: 'sc-tip-tags' },
              isPar(p) ? h('span', { class: 'sc-tag' }, 'par') : null,
              solScores.has(sk) ? h('span', { class: 'sc-tag front' }, 'matches yours') : null,
              also.map((a) => h('span', { class: 'sc-tag', style: { borderColor: a.colour, color: a.colour } }, `also ${a.name}`))) : null,
          ], { tap: true });
          return node;
        }),
        s('text', { class: 'sc-friend-t', x: lx, y: ly, fill: colour }, f.name ?? 'Friend'));
    };

    // Place the highlighted friend's label spot first so it isn't displaced,
    // then build unhighlighted friends behind your frontier and the
    // highlighted friend on top of everything.
    const activeFd = friendData.find((fd) => fd.active) ?? null;
    const activeGroup = activeFd ? buildFriendGroup(activeFd) : null;
    for (const fd of friendData) if (!fd.active) clippedG.append(buildFriendGroup(fd));

    // frontier: a staircase through the unbeaten points, shading what they beat
    const fpts = [...front].map((i) => solutions[i])
      .filter((p, i, a) => a.findIndex((q) => q.croupiers === p.croupiers && q.rounds === p.rounds) === i)
      .sort((a, b) => a.croupiers - b.croupiers);
    if (fpts.length) {
      const { d, yTop } = stairInfo(fpts);
      clippedG.append(
        s('path', { class: 'sc-beaten', d: `${d} V${yTop} Z` }),
        s('path', { class: 'sc-front', d }));
    }

    // points; machines with the same score are spread out side by side
    const groups = new Map();
    solutions.forEach((p, i) => {
      if (p.broken) return;
      const k = `${p.croupiers},${p.rounds}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(i);
    });
    const colW = pw / (view.x1 - view.x0);
    const order = solutions.map((_, i) => i).filter((i) => !solutions[i].broken).sort((a, b) => (front.has(a) - front.has(b)) || ((a === current) - (b === current)));
    const layer = s('g', { class: 'sc-points' });
    const pos = new Map();
    for (const idx of groups.values()) {
      const step = idx.length > 1 ? Math.min(13, (colW * 0.7) / (idx.length - 1)) : 0;
      idx.forEach((i, j) => pos.set(i, [X(solutions[i].croupiers) + (j - (idx.length - 1) / 2) * step, Y(solutions[i].rounds)]));
      if (idx.length > 1) {
        const [x0] = pos.get(idx[idx.length - 1]);
        layer.append(s('text', { class: 'sc-count', x: x0 + 9, y: Y(solutions[idx[0]].rounds) - 8 }, `×${idx.length}`));
      }
    }
    for (const i of order) {
      const p = solutions[i];
      const [x, y] = pos.get(i);
      const sk = `${p.croupiers},${p.rounds}`;
      const cls = ['sc-pt', front.has(i) ? 'front' : 'beaten', i === current ? 'current' : '', i === fresh ? 'fresh' : ''].filter(Boolean).join(' ');
      const same = groups.get(sk).length;
      const dotR = front.has(i) ? 6.5 : 5;
      let hitR = 12;
      if (activeKey === null) {
        for (const [fx, fy] of allFriendCoords) {
          const dist = Math.hypot(fx - x, fy - y);
          if (dist > 1.5) hitR = Math.max(dotR, Math.min(hitR, dist * 0.55));
        }
      }
      const tiedFriends = friendsByScore.get(sk) ?? [];
      const pt = s('g', { class: cls, 'data-index': i, tabindex: 0, role: 'button', 'aria-label': `${scoreText(p)}. Load this solution.` },
        i === fresh ? s('circle', { class: 'sc-halo', cx: x, cy: y, r: 13 }) : null,
        i === current ? s('circle', { class: 'sc-ring', cx: x, cy: y, r: 10 }) : null,
        s('circle', { class: 'sc-dot', cx: x, cy: y, r: dotR }),
        s('circle', { class: 'sc-hit', cx: x, cy: y, r: hitR }),
        i === fresh ? s('text', { class: 'sc-fresh-t', x, y: y - 16, 'text-anchor': 'middle' }, freshIsNew ? 'new' : 'this one') : null);
      hoverTip(pt, () => [
        h('b', {}, scoreText(p)),
        p.at ? h('div', { class: 'muted' }, `found ${dateText(p.at)}`) : null,
        h('div', { class: 'sc-tip-tags' },
          front.has(i) ? h('span', { class: 'sc-tag front' }, 'frontier') : h('span', { class: 'sc-tag' }, 'beaten'),
          i === current ? h('span', { class: 'sc-tag cur' }, 'loaded') : null,
          isPar(p) ? h('span', { class: 'sc-tag' }, 'par') : null,
          same > 1 ? h('span', { class: 'sc-tag' }, `1 of ${same} with this score`) : null,
          tiedFriends.map((tf) => h('span', { class: 'sc-tag', style: { borderColor: tf.colour, color: tf.colour } }, tf.name))),
        onPick ? h('div', { class: 'muted small' }, 'Click to load it') : null,
      ]);
      if (onPick) {
        pt.addEventListener('click', () => { if (!suppressClick) onPick(i); });
        pt.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); onPick(i); } });
      }
      layer.append(pt);
    }
    clippedG.append(layer);

    if (hasPar) {
      const px = X(par.croupiers), py = Y(par.rounds);
      const right = px + 68 <= M.l + pw, below = py + 21 <= M.t + ph;
      clippedG.append(s('g', { class: 'sc-par' },
        s('rect', { class: 'sc-par-mark', x: px - 8, y: py - 8, width: 16, height: 16, transform: `rotate(45 ${px} ${py})` }),
        s('text', { class: 'sc-par-t', x: right ? px + 12 : px - 12, y: below ? py + 19 : py - 11, 'text-anchor': right ? 'start' : 'end' }, `par ${par.croupiers}/${par.rounds}`)));
    }

    if (activeGroup) clippedG.append(activeGroup);
  }

  // Wheel / trackpad pinch zooms around the pointer.
  svg.addEventListener('wheel', (e) => {
    const factor = Math.exp(Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY), 100) * 0.0025);
    if (factor > 1 && !isZoomed()) return;
    if (factor < 1 && atMinZoom()) return;
    const p = svgPt(e.clientX, e.clientY);
    if (zoomAtSvg(p.x, p.y, factor)) e.preventDefault();
  }, { passive: false });

  svg.addEventListener('dblclick', (e) => {
    if (e.target.closest?.('.sc-pt, .sc-friend-node')) return;
    const p = svgPt(e.clientX, e.clientY);
    zoomAtSvg(p.x, p.y, 1 / 1.6);
  });

  const pinchInfo = () => {
    const [[ax, ay], [bx, by]] = [...pointers.values()];
    return { mx: (ax + bx) / 2, my: (ay + by) / 2, dist: Math.max(1, Math.hypot(ax - bx, ay - by)) };
  };

  svg.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return;
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 2) {
      boxRect.classList.add('hidden');
      svg.classList.remove('panning');
      for (const id of pointers.keys()) { try { svg.setPointerCapture(id); } catch { /* ignore */ } }
      drag = { mode: 'pinch', active: true, ...pinchInfo() };
      return;
    }
    if (pointers.size > 2) return;
    const zoomed = isZoomed();
    if (e.pointerType !== 'mouse' && !zoomed) return;
    const mode = e.pointerType === 'mouse' && (e.shiftKey || !zoomed) && e.button === 0 ? 'box' : 'pan';
    const startSvg = svgPt(e.clientX, e.clientY);
    drag = {
      mode, id: e.pointerId, active: e.button === 1, x0: e.clientX, y0: e.clientY,
      lastSvg: startSvg, startSvg, slop: e.pointerType === 'touch' ? 10 : 6,
    };
    if (drag.active) { try { svg.setPointerCapture(e.pointerId); } catch { /* ignore */ } }
  });

  svg.addEventListener('pointermove', (e) => {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (!drag) return;
    if (drag.mode === 'pinch') {
      if (pointers.size < 2) return;
      const p = pinchInfo();
      const prevMid = svgPt(drag.mx, drag.my), nextMid = svgPt(p.mx, p.my);
      zoomAtSvg(nextMid.x, nextMid.y, drag.dist / p.dist);
      panBySvg(nextMid.x - prevMid.x, nextMid.y - prevMid.y);
      Object.assign(drag, p);
      return;
    }
    if (e.pointerId !== drag.id) return;
    if (!drag.active) {
      if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) <= drag.slop) return;
      drag.active = true;
      tip.classList.add('hidden');
      try { svg.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    }
    const cur = svgPt(e.clientX, e.clientY);
    if (drag.mode === 'pan') {
      svg.classList.add('panning');
      panBySvg(cur.x - drag.lastSvg.x, cur.y - drag.lastSvg.y);
      drag.lastSvg = svgPt(e.clientX, e.clientY);
    } else if (drag.mode === 'box') {
      const clampX = (x) => Math.max(M.l, Math.min(M.l + pw, x));
      const clampY = (y) => Math.max(M.t, Math.min(M.t + ph, y));
      const x1 = clampX(drag.startSvg.x), y1 = clampY(drag.startSvg.y);
      const x2 = clampX(cur.x), y2 = clampY(cur.y);
      boxRect.setAttribute('x', Math.min(x1, x2));
      boxRect.setAttribute('y', Math.min(y1, y2));
      boxRect.setAttribute('width', Math.abs(x2 - x1));
      boxRect.setAttribute('height', Math.abs(y2 - y1));
      boxRect.classList.remove('hidden');
    }
  });

  const endPointer = (e) => {
    pointers.delete(e.pointerId);
    if (!drag) return;
    if (drag.mode === 'pinch') {
      if (pointers.size < 2) {
        suppressClick = true;
        requestAnimationFrame(() => { suppressClick = false; });
        drag = null;
      }
      return;
    }
    if (e.pointerId !== drag.id) return;
    const wasActive = drag.active;
    if (wasActive && drag.mode === 'box') {
      boxRect.classList.add('hidden');
      const cur = svgPt(e.clientX, e.clientY);
      const clampX = (x) => Math.max(M.l, Math.min(M.l + pw, x));
      const clampY = (y) => Math.max(M.t, Math.min(M.t + ph, y));
      const sx0 = Math.min(clampX(drag.startSvg.x), clampX(cur.x));
      const sx1 = Math.max(clampX(drag.startSvg.x), clampX(cur.x));
      const sy0 = Math.min(clampY(drag.startSvg.y), clampY(cur.y));
      const sy1 = Math.max(clampY(drag.startSvg.y), clampY(cur.y));
      if (sx1 - sx0 >= 10 && sy1 - sy0 >= 10) {
        const spanX = view.x1 - view.x0, spanY = view.y1 - view.y0;
        setView({
          x0: view.x0 + ((sx0 - M.l) / pw) * spanX,
          x1: view.x0 + ((sx1 - M.l) / pw) * spanX,
          y0: view.y0 + ((M.t + ph - sy1) / ph) * spanY,
          y1: view.y0 + ((M.t + ph - sy0) / ph) * spanY,
        });
      }
    }
    svg.classList.remove('panning');
    drag = null;
    if (wasActive) {
      suppressClick = true;
      requestAnimationFrame(() => { suppressClick = false; });
    }
  };
  svg.addEventListener('pointerup', endPointer);
  svg.addEventListener('pointercancel', endPointer);

  syncControls();
  renderPlot();
  return wrap;
}

// The saved solutions as rows (best croupiers first), each with load and delete.
export function solutionList({ solutions, current = -1, fresh = -1, onPick, onDelete }) {
  const front = frontierOf(solutions);
  const idx = solutions.map((_, i) => i).sort((a, b) => solutions[a].croupiers - solutions[b].croupiers || solutions[a].rounds - solutions[b].rounds || (solutions[a].at ?? 0) - (solutions[b].at ?? 0));
  return h('ol', { class: 'sol-list' }, idx.map((i) => {
    const p = solutions[i];
    return h('li', { class: `sol-row${i === current ? ' current' : ''}`, 'data-index': i },
      h('i', { class: `lg-dot ${p.broken ? 'broken' : front.has(i) ? 'front' : 'beaten'}${i === current ? ' ring' : ''}` }),
      h('button', { class: 'sol-load', title: 'Load this solution into the editor', onclick: () => onPick(i) },
        p.broken
          ? h('span', { class: 'sol-score broken' }, `${p.croupiers} croupiers · no longer clears the floor`)
          : h('span', { class: 'sol-score' }, h('b', {}, String(p.croupiers)), ' croupiers · ', h('b', {}, String(p.rounds)), ' rounds'),
        h('span', { class: 'sol-date' }, dateText(p.at))),
      i === current ? h('span', { class: 'sc-tag cur' }, 'loaded') : null,
      i === fresh ? h('span', { class: 'sc-tag new' }, 'new') : null,
      h('button', { class: 'sol-del', title: 'Delete this solution', 'aria-label': `Delete the ${scoreText(p)} solution`, onclick: () => onDelete(i) }, '×'));
  }));
}
