// The croupiers' portraits: a head and shoulders at a round table in the
// croupier's family colour, one person for each kind. Used on the floor
// (board.js), in the inspector and the help panel (portrait), and in the
// palette, the picker and other lists (token). Everything is drawn inside the disc
// (radius 17, centred on 0,0) without clipping or filters, which are slow to
// paint on a floor full of croupiers.
import { s } from './dom.js';
import { infoFor, chipLabel, toolOf } from './croupiers.js';

const mini = (x, y, r = 0, pip = '#c0293f', w = 5.4, h = 7.4) =>
  `<g transform="translate(${x},${y}) rotate(${r})"><rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx=".8" fill="#fdf8ec" stroke="#1a1408" stroke-width=".5"/><path d="M0,-1.6 1.3,0 0,1.6 -1.3,0Z" fill="${pip}"/></g>`;
const B = '#16181d', RD = '#c0293f';

// skin, hair colour, hair, extra, what they hold (drawn over the waistcoat),
// hands [x, y]
const CAST = {
  pass: ['#e9b991', '#3b2413', 'short', '', mini(10, 6.5, 14) + '<path d="M1.5,11h4.5M4.2,9.2 6.2,11 4.2,12.8" fill="none" stroke="#f2c14e" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>', [[7.6, 9.5], [-8, 13]]],
  duplicate: ['#8d5a3b', '#17100c', 'curly', 'earring', mini(-9.2, 6, -10) + mini(9.2, 6, 10), [[-7.4, 9.6], [7.4, 9.6]]],
  sort: ['#f0c9a6', '#a8a39a', 'bun', 'glasses', mini(-5, 9.5, 0, RD, 4.6, 5) + mini(0, 8.4, 0, RD, 4.6, 7.4) + mini(5, 7.2, 0, RD, 4.6, 9.8), [[-8.6, 11], [8.8, 11]]],
  cut: ['#f0c9a6', '#8a2f1a', 'slick', 'moustache', mini(-7.6, 9.6, -16) + mini(-6.6, 8.6, -16) + mini(7.6, 7, 16) + mini(6.6, 6, 16) + '<path d="M0,3.4V14" stroke="#f4ecd8" stroke-width=".9" stroke-dasharray="1.7 1.3"/>', [[-10, 11.8], [10, 9.6]]],
  riffle: ['#c98f63', '#20140d', 'bob', '', [0, 1, 2, 3].map((i) => mini(-6.6 + i * 1.5, 7.4 + i * 1.3, -34, RD) + mini(6.6 - i * 1.5, 8 + i * 1.3, 34, B)).join(''), [[-9.6, 9.6], [9.6, 9.6]]],
  straight: ['#e9b991', '#d8b45a', 'short', 'visor', mini(-6.6, 11, 0, B) + mini(-2.2, 9, 0, RD) + mini(2.2, 7, 0, B) + mini(6.6, 5, 0, RD), [[-9.4, 13], [9.8, 8]]],
  flush: ['#6f4229', '#120c08', 'bald', 'beard', mini(-4.6, 8.6, -18) + mini(0, 7.8, 0) + mini(4.6, 8.6, 18), [[-6.4, 12], [6.4, 12]]],
  kind: ['#f0c9a6', '#7a4a22', 'bun', '', mini(-5.4, 8.4) + mini(5.4, 8.4) + '<path d="M-1.6,7.6h3.2M-1.6,9.6h3.2" stroke="#f2c14e" stroke-width="1.1" stroke-linecap="round"/>', [[-8.6, 11], [8.6, 11]]],
  set: ['#c98f63', '#4a4440', 'short', 'glasses', mini(-4.8, 8.6, -6) + mini(-2, 8.6, 4) + mini(8.2, 9.4, 22, B), [[-7.8, 11.4], [10, 12]]],
  suits: ['#8d5a3b', '#17100c', 'bob', 'earring', mini(-7, 8.6, -12, RD) + mini(-2.4, 7.8, -4, B) + mini(2.4, 7.8, 4, RD) + mini(7, 8.6, 12, B), [[-9.4, 12], [9.4, 12]]],
  burn: ['#e9b991', '#8a2f1a', 'curly', '', mini(7.4, 8.2, 12) + '<path d="M7.4,-1.2c2.4,2.2 3.6,3.8 2.4,6 -.8,1.4 -3.6,1.4 -4.4,0 -.8,-1.6 .4,-2.2 .6,-3.4 .8,.4 1,.8 1.2,1.4 .5,-1.2 .6,-2.4 .2,-4Z" fill="#ff9d3c" stroke="#a03a10" stroke-width=".4"/>', [[6, 11.6], [-8, 13]]],
  hand: ['#f0c9a6', '#1d1712', 'slick', '', [-2, -1, 0, 1, 2].map((i) => mini(i * 2.8, 7.4 + Math.abs(i) * .7, i * 14, i % 2 ? B : RD)).join(''), [[0, 12.4]]],
  deal: ['#6f4229', '#120c08', 'short', 'visor', mini(-9.6, 4.6, -30) + mini(-3.4, 8, -10, B) + mini(9, 4.4, 34) + mini(4, 8, 14, B), [[0, 12], [6.6, 9.6]]],
  gather: ['#e9b991', '#c9c2b6', 'bald', 'moustache', [0, 1, 2, 3].map((i) => mini(0, 10.6 - i * 1.3, i % 2 ? 5 : -4, i % 2 ? B : RD, 7.4, 6)).join(''), [[-5, 9.4], [5, 9.4]]],
  war: ['#c98f63', '#17100c', 'slick', 'beard', mini(-2.4, 7.4, 36, RD, 5.4, 11) + mini(2.4, 7.4, -36, B, 5.4, 11) + '<path d="M0,-1.4 .7,.8 3,.2 1.4,2 3,3.6 .8,3.2 0,5.2 -.8,3.2 -3,3.6 -1.4,2 -3,.2 -.7,.8Z" fill="#f2c14e" transform="translate(0,3.6) scale(.8)"/>', [[-6.4, 11.8], [6.4, 11.8]]],
  shoe: ['#f0c9a6', '#5a3a1c', 'bob', 'visor', mini(8.2, 9.8, 74, RD) + '<path d="M-9,13.5 -9,6.6 2,4.4 7,9 7,13.5Z" fill="#2a1a0c" stroke="#f2c14e" stroke-width=".8" stroke-linejoin="round"/><path d="M-6.6,8.4 1,6.8" stroke="#8a6420" stroke-width="1"/>', [[-8.4, 6.8]]],
};

const HAIR = {
  short: (c) => `<path d="M-5.6,-4.4C-6.6,-11.4 -2.6,-12.8 1,-12.4 5,-12 6.4,-8.6 5.6,-4.4 5,-7 4,-8.4 2,-8.4 -1,-8 -4.4,-8.8 -5.6,-4.4Z" fill="${c}"/>`,
  slick: (c) => `<path d="M-5.7,-4C-7,-10.6 -3.4,-12.6 .4,-12.6 4.6,-12.4 6.6,-9.6 5.7,-4 5.2,-7 4.4,-9 3,-9.8 0,-8.8 -3.6,-9.4 -5,-7Z" fill="${c}"/><path d="M-2.4,-12 1.6,-9.6" stroke="#fff" stroke-opacity=".35" stroke-width=".6"/>`,
  bun: (c) => `<circle cy="-13" r="2.7" fill="${c}"/><path d="M-5.8,-3.4C-7,-10.6 -3,-12 0,-12 3,-12 7,-10.6 5.8,-3.4 5,-7 2.6,-8.8 0,-8.8 -2.6,-8.8 -5,-7 -5.8,-3.4Z" fill="${c}"/>`,
  bob: (c) => `<path d="M-6.8,1C-8.4,-9 -4.6,-12.6 0,-12.6 4.6,-12.6 8.4,-9 6.8,1 5.6,1.4 4.8,1 4.8,1L5,-5.6C2,-6 -1,-7 -2.4,-9 -3,-7 -4,-6 -5,-5.4L-4.8,1C-4.8,1 -5.6,1.4 -6.8,1Z" fill="${c}"/>`,
  curly: (c) => `<g fill="${c}">${[[-5.4, -6.4, 2.4], [-4, -9.6, 2.7], [-.6, -11, 2.9], [3, -10, 2.8], [5.4, -7, 2.4]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')}</g>`,
  bald: (c) => `<path d="M-5.6,-2.6C-6.8,-5 -6.4,-7 -5.4,-8 -5,-6 -5,-4.4 -5.6,-2.6ZM5.6,-2.6C6.8,-5 6.4,-7 5.4,-8 5,-6 5,-4.4 5.6,-2.6Z" fill="${c}"/><path d="M-2.4,-9.4C-1,-10.4 .6,-10.4 1.8,-9.8" stroke="#fff" stroke-opacity=".5" stroke-width=".8" fill="none" stroke-linecap="round"/>`,
};
const EXTRA = {
  glasses: () => '<g fill="rgba(255,255,255,.25)" stroke="#2a2118" stroke-width=".6"><circle cx="-2.2" cy="-4.4" r="1.7"/><circle cx="2.2" cy="-4.4" r="1.7"/><path d="M-.5,-4.4H.5"/></g>',
  moustache: (c) => `<path d="M0,-2.3C1.6,-3 3.4,-1.8 4.2,-2.6 3.8,-.6 1.4,-.6 0,-1.4 -1.4,-.6 -3.8,-.6 -4.2,-2.6 -3.4,-1.8 -1.6,-3 0,-2.3Z" fill="${c}"/>`,
  beard: (c) => `<path d="M-5.2,-3.6C-5.2,2 -2.4,3.6 0,3.6 2.4,3.6 5.2,2 5.2,-3.6 4.2,-2 2.4,-2.4 0,-2.4 -2.4,-2.4 -4.2,-2 -5.2,-3.6Z" fill="${c}"/><path d="M-1.4,-.4Q0,.4 1.4,-.4" stroke="#f0c9a6" stroke-width=".7" fill="none"/>`,
  visor: () => '<path d="M-6.4,-7.4C-3,-9.6 3,-9.6 6.4,-7.4 7,-6.4 6.8,-5.8 6.4,-5.6 3,-7.2 -3,-7.2 -6.4,-5.6 -6.8,-5.8 -7,-6.4 -6.4,-7.4Z" fill="#2f9d63" stroke="#0d3a22" stroke-width=".5"/>',
  earring: () => '<circle cx="-5.6" cy="-1.6" r=".9" fill="#f2c14e"/><circle cx="5.6" cy="-1.6" r=".9" fill="#f2c14e"/>',
};

// `look`: [x, y], which way the head and eyes turn. `prop`: with the cards
// they hold (left out on the floor, where they would only be busy).
function bustHtml(fn, look, prop) {
  const [skin, hair, style, extra, art, hands] = CAST[fn] ?? CAST.pass;
  const [lx, ly] = look;
  return `<path d="M-13.9,8.3C-11.5,5.6 -8,5 -4,4L4,4C8,5 11.5,5.6 13.9,8.3A16.2,16.2 0 0 1 -13.9,8.3Z" fill="#f7f1e2"/>
<path d="M-8.5,13.79C-8.3,9 -7,6.6 -4.6,4.8L0,13 4.6,4.8C7,6.6 8.3,9 8.5,13.79A16.2,16.2 0 0 1 -8.5,13.79Z" fill="#1b1a22"/>
<path d="M-2.4,0H2.4V4.6Q0,7 -2.4,4.6Z" fill="${skin}"/><path d="M-2.4,2Q0,4.2 2.4,2V3.4Q0,5.4 -2.4,3.4Z" fill="#000" fill-opacity=".18"/>
<g transform="translate(${(lx * 0.8).toFixed(2)},${(ly * 0.5).toFixed(2)})">
<ellipse cy="-4.6" rx="5.5" ry="6.4" fill="${skin}"/>
${HAIR[style](hair)}
<g fill="#1d1510"><circle cx="${(-2.2 + lx).toFixed(2)}" cy="${(-4.4 + ly).toFixed(2)}" r=".85"/><circle cx="${(2.2 + lx).toFixed(2)}" cy="${(-4.4 + ly).toFixed(2)}" r=".85"/></g>
${extra === 'beard' ? '' : '<path d="M-1.6,-.6Q0,.5 1.6,-.6" stroke="#7a3a2a" stroke-width=".7" fill="none" stroke-linecap="round"/>'}${extra ? EXTRA[extra](hair) : ''}
</g>
<path d="M0,5.6 -3.2,3.8V7.4ZM0,5.6 3.2,3.8V7.4Z" fill="#c0293f"/>
${prop ? `<g transform="translate(0,-2.6)">${art}${hands.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2" fill="${skin}" stroke="#3a2416" stroke-width=".4"/>`).join('')}</g>` : ''}`;
}

// The bust for a cell, as an SVG group. Each drawing is parsed once and then
// copied: the floor is drawn afresh whenever the pointer moves over it.
const drawn = new Map();
export function bust(cell, { side = null, prop = false } = {}) {
  const fn = toolOf(cell), key = `${fn}|${side}|${prop}`;
  let g = drawn.get(key);
  if (!g) {
    const a = side === null ? 0 : (side * Math.PI) / 3;
    const look = side === null ? [0, 0] : [Math.cos(a) * 1.2, Math.sin(a) * 1];
    g = s('g', { class: 'bust', html: bustHtml(fn, look, prop) });
    drawn.set(key, g);
  }
  return g.cloneNode(true);
}

// The same person drawn simply, to be told by their hair, hat or beard when
// the floor is drawn small (board.js, .far): no eyes, no hands.
export function farBust(cell) {
  const fn = toolOf(cell), key = `${fn}|far`;
  if (!drawn.has(key)) {
    const [skin, hair, style, extra] = CAST[fn] ?? CAST.pass;
    drawn.set(key, s('g', { class: 'far-bust', transform: 'translate(0,-6.5) scale(1.5)', html:
      `<path d="M-13.5,9.5C-12,5.4 -8,4.6 -4,3.6H4C8,4.6 12,5.4 13.5,9.5Z" fill="#f7f1e2"/><path d="M-3,1H3V4.4L0,6.6 -3,4.4Z" fill="${skin}"/>
<ellipse cy="-4.6" rx="5.7" ry="6.4" fill="${skin}"/>${HAIR[style](hair)}${['visor', 'beard', 'moustache'].includes(extra) ? EXTRA[extra](hair) : ''}` }));
  }
  return drawn.get(key).cloneNode(true);
}

// A croupier's table top, in its family's colour.
const longHex = (c) => (c.length === 4 ? `#${[...c.slice(1)].map((x) => x + x).join('')}` : c);
const mix = (hex, to, k) => `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - k) + parseInt(to.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('')}`;
export function tableColours(family) {
  const c = longHex(family);
  return { fill: mix(c, '#000000', 0.12), stroke: mix(c, '#ffffff', 0.38) };
}

// A little copy of what stands on the floor, for a list, a button or a drag:
// a croupier at their table, a player's or a desk, or (`text`, `family`) a
// plain round table with a word on it.
export function token(cell, { cls = '', text = null, family = infoFor(cell ?? {})?.family ?? '#555' } = {}) {
  const top = (attrs) => s('circle', { r: 32, 'stroke-width': 2.8, ...attrs });
  const word = (t, y, fill, size) => s('text', { class: 'token-t', y, fill, 'font-size': size, 'text-anchor': 'middle' }, t);
  return s('svg', { class: `token ${cls}`.trim(), viewBox: '-34 -34 68 68', 'aria-hidden': 'true' },
    ...(text !== null ? [top(tableColours(family)), word(text, 6, '#fff', 17)]
      : cell.kind === 'source' ? [top({ class: 'table src' }), s('rect', { x: -10, y: -23, width: 20, height: 27, rx: 3, fill: '#8c1d33', stroke: '#fdf8ec', 'stroke-width': 3 }), word(chipLabel(cell), 19, '#fdf8ec', 13)]
        : cell.kind === 'payout' ? [top({ class: 'table desk' }), word('$', 2, '#3d2b06', 25), word(chipLabel(cell), 19, '#3d2b06', 13)]
          : [top(tableColours(family)), s('g', { transform: 'translate(0,-7) scale(1.35)' }, bust(cell)), s('g', { class: 'token-plate' }, plate(cell, 0))]));
}

// A croupier's name plate: its short label on its family's colour.
export function plate(cell, y = 10.6) {
  const label = chipLabel(cell), w = plateWidth(label);
  return s('g', { class: 'plate', transform: `translate(0,${y})` },
    s('rect', { x: -w / 2, y: -5.8, width: w, height: 11.6, rx: 3, fill: infoFor(cell)?.family ?? '#555' }),
    s('text', { class: 'chip-t', y: 3.3, 'text-anchor': 'middle' }, label));
}
const plateWidth = (label) => Math.max(23, [...label].reduce((w, ch) => w + (ch === '·' ? 3 : ch === 'I' || ch === '1' ? 4.4 : ch === 'W' || ch === 'M' ? 8.4 : 6.5), 7));

// The portrait on its own, for a panel: the table close to, what they hold
// too, and the plate.
export function portrait(cell, cls = '') {
  return s('svg', { class: `portrait ${cls}`.trim(), viewBox: '-19 -19 38 40', 'aria-hidden': 'true' },
    s('circle', { r: 17.2, ...tableColours(infoFor(cell)?.family ?? '#555'), 'stroke-width': 1.4 }), bust(cell, { prop: true }), plate(cell, 14.5));
}
