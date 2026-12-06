// 그림 명세(JSON) → SVG. 레슨 본문의 ~~~fig 블록에서 씁니다. DOM을 쓰지 않으므로 검증기(Node)에서도 그대로 돌립니다.
//
//   { "type": "btree", "caption": "…", "levels": [[{"keys":[20]}], [{"keys":[5,12]}, {"keys":[20,31]}]], "hl": [12] }
//       위 단계부터 아래 단계 순서. 키가 k개인 내부 노드는 다음 단계의 노드 k+1개를 왼쪽부터 차례로 자식으로 가집니다.
//   { "type": "tree", "caption": "…", "root": {"t": "Hash Join", "sub": "o.customer_id = c.id", "c": [{"t": "Scan orders"}, {"t": "Scan customers"}]} }
//   { "type": "boxes", "caption": "…", "rows": [{"label": "버퍼 풀", "cells": [{"t": "P3", "sub": "pin 1", "c": "accent"}, {"t": "빈 프레임", "c": "empty", "w": 2}]}] }
//       c(색): accent | ok | warn | bad | muted | empty      w: 칸의 상대 너비(기본 1)
//   { "type": "graph", "caption": "…", "nodes": ["T1", "T2", "T3"], "edges": [["T1", "T2", "A"], ["T2", "T1", "B"]] }
//       방향 그래프. 세 번째 값은 간선 이름표(선택).
// 어느 노드·칸에나 "hl": true 를 주면 강조됩니다.

import { T } from './i18n.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const COLORS = new Set(['accent', 'ok', 'warn', 'bad', 'muted', 'empty']);

/** 글자 폭 어림: 한글·한자는 넓게, 나머지는 좁게 */
const textWidth = (s, px = 13) => [...String(s ?? '')].reduce((w, ch) => w + (/[ᄀ-￿]/.test(ch) ? px : px * 0.62), 0);
const fail = (msg) => { throw new Error('그림 명세 오류: ' + msg); };
const r1 = (n) => Math.round(n * 10) / 10;

function wrap(svg, w, h, caption) {
  return `<figure class="fig"><svg viewBox="0 0 ${r1(w)} ${r1(h)}" width="${r1(w)}" role="img" aria-label="${esc(caption || T('그림', 'Figure'))}">${svg}</svg>${caption ? `<figcaption>${esc(caption)}</figcaption>` : ''}</figure>`;
}

// ── 트리 (일반 트리와 B+Tree가 같은 배치를 씁니다) ─────────────────────
const GAP_X = 22;
const LEVEL_H = 78;

function layoutTree(root) {
  const measure = (n) => {
    n.kids = n.kids || [];
    n.kids.forEach(measure);
    n.kidsW = n.kids.reduce((s, k) => s + k.sw, 0) + GAP_X * Math.max(0, n.kids.length - 1);
    n.sw = Math.max(n.w, n.kidsW);
  };
  let depthMax = 0;
  const place = (n, left, depth) => {
    n.depth = depth;
    depthMax = Math.max(depthMax, depth);
    if (!n.kids.length) { n.x = left + n.sw / 2; return; }
    let x = left + (n.sw - n.kidsW) / 2;
    for (const k of n.kids) { place(k, x, depth + 1); x += k.sw + GAP_X; }
    n.x = (n.kids[0].x + n.kids[n.kids.length - 1].x) / 2;
  };
  measure(root);
  place(root, 12, 0);
  return { width: root.sw + 24, depthMax };
}

const walk = (n, fn) => { fn(n); n.kids.forEach((k) => walk(k, fn)); };

function treeFig(spec) {
  if (!spec.root || typeof spec.root !== 'object') fail('tree에는 root가 필요합니다');
  const conv = (n) => {
    if (!n || n.t === undefined) fail('tree 노드에는 t(글자)가 필요합니다');
    const w = Math.max(72, textWidth(n.t, 13) + 26, n.sub ? textWidth(n.sub, 10.5) + 22 : 0);
    return { t: String(n.t), sub: n.sub ? String(n.sub) : '', w, h: n.sub ? 46 : 34, hl: !!n.hl, color: COLORS.has(n.color) ? n.color : '', kids: (n.c || []).map(conv) };
  };
  const root = conv(spec.root);
  const { width, depthMax } = layoutTree(root);
  let edges = '', nodes = '';
  walk(root, (n) => {
    const y = 12 + n.depth * LEVEL_H;
    for (const k of n.kids) edges += `<line class="fg-edge" x1="${r1(n.x)}" y1="${y + n.h}" x2="${r1(k.x)}" y2="${12 + k.depth * LEVEL_H}" />`;
    nodes += `<rect class="fg-box ${n.color} ${n.hl ? 'hl' : ''}" x="${r1(n.x - n.w / 2)}" y="${y}" width="${r1(n.w)}" height="${n.h}" rx="7" />`;
    nodes += `<text class="fg-t" x="${r1(n.x)}" y="${y + (n.sub ? 19 : 22)}">${esc(n.t)}</text>`;
    if (n.sub) nodes += `<text class="fg-sub" x="${r1(n.x)}" y="${y + 35}">${esc(n.sub)}</text>`;
  });
  return wrap(edges + nodes, width, 12 + depthMax * LEVEL_H + 58, spec.caption);
}

function btreeFig(spec) {
  const levels = spec.levels;
  if (!Array.isArray(levels) || !levels.length) fail('btree에는 levels가 필요합니다');
  const hl = new Set((spec.hl || []).map(String));
  const made = levels.map((lv, i) => {
    if (!Array.isArray(lv) || !lv.length) fail(`btree ${i + 1}번째 단계가 비어 있습니다`);
    return lv.map((n) => {
      if (!n || !Array.isArray(n.keys)) fail('btree 노드에는 keys 배열이 필요합니다');
      const cells = n.keys.map((k) => ({ k: String(k), w: Math.max(34, textWidth(String(k), 13) + 18) }));
      const w = cells.reduce((s, c) => s + c.w, 0) || 34;
      return { cells, w, h: 32, kids: [], hl: !!n.hl, note: n.note ? String(n.note) : '' };
    });
  });
  for (let i = 0; i < made.length - 1; i++) {
    const need = made[i].reduce((s, n) => s + n.cells.length + 1, 0);
    if (need !== made[i + 1].length) fail(`btree ${i + 1}번째 단계의 자식 수가 맞지 않습니다: 필요 ${need}개, 다음 단계 ${made[i + 1].length}개`);
    let at = 0;
    for (const n of made[i]) { n.kids = made[i + 1].slice(at, at + n.cells.length + 1); at += n.cells.length + 1; }
  }
  if (made[0].length !== 1) fail('btree의 첫 단계(루트)는 노드가 하나여야 합니다');
  const root = made[0][0];
  const { width, depthMax } = layoutTree(root);
  let edges = '', nodes = '';
  walk(root, (n) => {
    const y = 12 + n.depth * LEVEL_H;
    const left = n.x - n.w / 2;
    // 자식으로 가는 선: 포인터 자리(키 사이의 경계)에서 출발합니다
    let px = left;
    n.kids.forEach((k, i) => {
      edges += `<line class="fg-edge" x1="${r1(px)}" y1="${y + n.h}" x2="${r1(k.x)}" y2="${12 + k.depth * LEVEL_H}" />`;
      px += n.cells[i] ? n.cells[i].w : 0;
    });
    let cx = left;
    nodes += `<rect class="fg-box ${n.hl ? 'hl' : ''}" x="${r1(left)}" y="${y}" width="${r1(n.w)}" height="${n.h}" rx="6" />`;
    n.cells.forEach((c, i) => {
      if (hl.has(c.k)) nodes += `<rect class="fg-cell-hl" x="${r1(cx + 1)}" y="${y + 1}" width="${r1(c.w - 2)}" height="${n.h - 2}" rx="5" />`;
      if (i > 0) nodes += `<line class="fg-sep" x1="${r1(cx)}" y1="${y}" x2="${r1(cx)}" y2="${y + n.h}" />`;
      nodes += `<text class="fg-t" x="${r1(cx + c.w / 2)}" y="${y + 21}">${esc(c.k)}</text>`;
      cx += c.w;
    });
    if (n.note) nodes += `<text class="fg-sub" x="${r1(n.x)}" y="${y + n.h + 14}">${esc(n.note)}</text>`;
  });
  // 리프끼리의 형제 연결
  const leaves = made[made.length - 1];
  if (spec.leafLinks !== false && made.length > 1) {
    for (let i = 0; i < leaves.length - 1; i++) {
      const a = leaves[i], b = leaves[i + 1];
      const y = 12 + a.depth * LEVEL_H + a.h / 2;
      if (b.x - b.w / 2 - (a.x + a.w / 2) > 6) edges += `<line class="fg-link" x1="${r1(a.x + a.w / 2)}" y1="${y}" x2="${r1(b.x - b.w / 2)}" y2="${y}" marker-end="url(#fg-arrow)" />`;
    }
  }
  return wrap(ARROW_DEF + edges + nodes, width, 12 + depthMax * LEVEL_H + 58, spec.caption);
}

const ARROW_DEF = '<defs><marker id="fg-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path class="fg-arrowhead" d="M 0 0 L 10 5 L 0 10 z" /></marker></defs>';

// ── 상자 줄 (페이지 구조, 버퍼 풀, 해시 버킷, 로그 레코드 등) ───────────────
function boxesFig(spec) {
  const rows = spec.rows;
  if (!Array.isArray(rows) || !rows.length) fail('boxes에는 rows가 필요합니다');
  const W = 660;
  const labelW = rows.some((r) => r.label) ? Math.min(170, Math.max(...rows.map((r) => textWidth(r.label || '', 12.5))) + 16) : 0;
  let y = 8, svg = '';
  for (const row of rows) {
    if (!Array.isArray(row.cells) || !row.cells.length) fail('boxes의 각 줄에는 cells가 필요합니다');
    const total = row.cells.reduce((s, c) => s + (Number(c.w) > 0 ? Number(c.w) : 1), 0);
    const h = row.cells.some((c) => c.sub) ? 50 : 36;
    if (row.label) svg += `<text class="fg-label" x="0" y="${y + h / 2 + 4}">${esc(row.label)}</text>`;
    let x = labelW;
    for (const c of row.cells) {
      if (c.t === undefined) fail('boxes의 칸에는 t(글자)가 필요합니다');
      const w = ((W - labelW) * (Number(c.w) > 0 ? Number(c.w) : 1)) / total;
      svg += `<rect class="fg-box ${COLORS.has(c.c) ? c.c : ''} ${c.hl ? 'hl' : ''}" x="${r1(x + 1.5)}" y="${y}" width="${r1(w - 3)}" height="${h}" rx="6" />`;
      svg += `<text class="fg-t" x="${r1(x + w / 2)}" y="${y + (c.sub ? 21 : 23)}">${esc(c.t)}</text>`;
      if (c.sub) svg += `<text class="fg-sub" x="${r1(x + w / 2)}" y="${y + 38}">${esc(c.sub)}</text>`;
      x += w;
    }
    if (row.note) { svg += `<text class="fg-note" x="${labelW + 2}" y="${y + h + 15}">${esc(row.note)}</text>`; y += 16; }
    y += h + 12;
  }
  return wrap(svg, W, y, spec.caption);
}

// ── 방향 그래프 (선행 그래프, 대기 그래프) ──────────────────────────────
function graphFig(spec) {
  const names = spec.nodes;
  if (!Array.isArray(names) || names.length < 2) fail('graph에는 nodes가 둘 이상 필요합니다');
  const n = names.length;
  const R = n === 2 ? 0 : 74 + n * 6;
  const cx = n === 2 ? 170 : R + 70, cy = n === 2 ? 60 : R + 46;
  const pos = new Map();
  names.forEach((name, i) => {
    if (n === 2) pos.set(String(name), [70 + i * 200, cy]);
    else { const a = -Math.PI / 2 + (2 * Math.PI * i) / n; pos.set(String(name), [cx + R * Math.cos(a), cy + R * Math.sin(a)]); }
  });
  const edges = spec.edges || [];
  const has = (a, b) => edges.some((e) => String(e[0]) === b && String(e[1]) === a);
  let svg = ARROW_DEF;
  for (const e of edges) {
    const a = pos.get(String(e[0])), b = pos.get(String(e[1]));
    if (!a || !b) fail(`graph 간선의 노드를 찾을 수 없습니다: ${e[0]} → ${e[1]}`);
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    const bend = has(String(e[0]), String(e[1])) ? 26 : 0; // 반대 방향 간선이 있으면 서로 휘어서 겹치지 않게
    const x1 = a[0] + ux * 26, y1 = a[1] + uy * 26, x2 = b[0] - ux * 28, y2 = b[1] - uy * 28;
    const mx = (x1 + x2) / 2 - uy * bend, my = (y1 + y2) / 2 + ux * bend;
    svg += `<path class="fg-edge" d="M ${r1(x1)} ${r1(y1)} Q ${r1(mx)} ${r1(my)} ${r1(x2)} ${r1(y2)}" marker-end="url(#fg-arrow)" />`;
    if (e[2] !== undefined) svg += `<text class="fg-elabel" x="${r1((x1 + x2) / 2 - uy * (bend * 0.5 + 11))}" y="${r1((y1 + y2) / 2 + ux * (bend * 0.5 + 11) + 4)}">${esc(e[2])}</text>`;
  }
  for (const [name, [x, y]] of pos) {
    svg += `<circle class="fg-box" cx="${r1(x)}" cy="${r1(y)}" r="24" /><text class="fg-t" x="${r1(x)}" y="${r1(y + 5)}">${esc(name)}</text>`;
  }
  return wrap(svg, n === 2 ? 340 : 2 * R + 140, n === 2 ? 120 : 2 * R + 92, spec.caption);
}

/** 명세가 잘못되면 Error를 던집니다 (검증기가 잡습니다). */
export function figureHtml(spec) {
  if (!spec || typeof spec !== 'object') fail('명세가 객체가 아닙니다');
  switch (spec.type) {
    case 'btree': return btreeFig(spec);
    case 'tree': return treeFig(spec);
    case 'boxes': return boxesFig(spec);
    case 'graph': return graphFig(spec);
    default: return fail('알 수 없는 type: ' + spec.type);
  }
}

/** ~~~fig 블록의 글자 → HTML. 화면에서는 오류를 던지지 않고 메시지로 보여 줍니다. */
export function figureFromText(text) {
  try {
    return figureHtml(JSON.parse(text));
  } catch (e) {
    return `<pre class="code"><code>${esc(e.message)}</code></pre>`;
  }
}

/** 글 속의 모든 ~~~fig 블록을 꺼냅니다 (검증기용). */
export function figureBlocks(src) {
  const out = [];
  const re = /^~~~fig[^\n]*\n([\s\S]*?)\n~~~\s*$/gm;
  let m;
  while ((m = re.exec(String(src ?? '')))) out.push(m[1]);
  return out;
}
