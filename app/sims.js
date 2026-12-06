// 시뮬레이터의 계산 부분. 화면을 모릅니다: 설정값을 받아 "장면(frame)" 목록을 돌려줍니다. Node에서도 그대로 돌아갑니다.
//   run(values, L) → frames        L(ko, en)은 지금 언어의 글자를 고르는 함수
//   frame = { note: 설명, figs: [그림 명세(app/figures.js)…], line: 의사코드 줄(0부터) 또는 줄 배열, stats: [[이름, 값], …] }
// 알고리즘의 규칙은 원리 트랙의 레슨과 같습니다(예: B+Tree는 "작으면 왼쪽, 크거나 같으면 오른쪽").

export class SimError extends Error {
  constructor(ko, en) { super(ko); this.ko = ko; this.en = en; }
}
const fmt = (n) => Number(n).toLocaleString('en-US');
const pl = (n, word, shown = fmt(n)) => `${shown} ${n === 1 ? word : word + 's'}`; // English: 1 page, 2 pages
const parseInts = (text, max, L) => {
  const list = String(text ?? '').split(/[\s,]+/).filter(Boolean).map(Number);
  if (!list.length || list.some((k) => !Number.isInteger(k) || k < 0 || k > 9999)) throw new SimError('0 이상의 정수를 쉼표나 공백으로 나눠 적으세요.', 'Enter non-negative integers separated by commas or spaces.');
  if (list.length > max) throw new SimError(`값은 ${max}개까지만 넣을 수 있습니다.`, `Use at most ${max} values.`);
  return list;
};
const intIn = (v, min, max, ko, en) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new SimError(`${ko}: ${fmt(min)} ~ ${fmt(max)} 사이의 정수여야 합니다.`, `${en}: must be an integer from ${fmt(min)} to ${fmt(max)}.`);
  return n;
};

// ── 1. B+Tree: 넣기와 쪼개기 ────────────────────────────────────
function btreeSim({ max, keys, find }, L) {
  const M = intIn(max, 3, 5, '노드의 최대 키 수', 'Max keys per node');
  const list = parseInts(keys, 40, L);
  let root = { leaf: true, keys: [], kids: [] };
  const frames = [];
  const fig = (hlKeys = [], hlNodes = new Set()) => {
    const levels = [];
    let level = [root];
    while (level.length) {
      levels.push(level.map((n) => ({ keys: [...n.keys], hl: hlNodes.has(n) })));
      level = level.flatMap((n) => n.kids);
    }
    return { type: 'btree', levels, hl: hlKeys };
  };
  const height = () => { let h = 1, n = root; while (!n.leaf) { n = n.kids[0]; h++; } return h; };
  const descend = (k) => {
    const path = [];
    const seen = new Set([root]);
    let n = root;
    while (!n.leaf) {
      let i = 0;
      while (i < n.keys.length && k >= n.keys[i]) i++;
      path.push([n, i]);
      n = n.kids[i];
      seen.add(n);
    }
    return { leaf: n, path, seen };
  };

  frames.push({ note: L(`빈 트리에서 시작합니다. 노드 하나에 키는 최대 ${M}개입니다. 넣을 키: ${list.join(', ')}`, `We start with an empty tree. A node holds at most ${M} keys. Keys to insert: ${list.join(', ')}`), figs: [fig()], line: [] });

  for (const k of list) {
    const { leaf, path, seen } = descend(k);
    if (leaf.keys.includes(k)) {
      frames.push({ note: L(`${k}는 이미 트리에 있으므로 건너뜁니다.`, `${k} is already in the tree, so we skip it.`), figs: [fig([k], seen)], line: 0 });
      continue;
    }
    if (path.length) frames.push({ note: L(`${k}를 넣을 리프를 찾습니다. 루트부터 구분 키와 비교해 "작으면 왼쪽, 크거나 같으면 오른쪽"으로 내려갑니다. 강조된 노드가 지나간 길입니다.`, `Find the leaf for ${k}. From the root, compare with the separator keys: smaller goes left, greater or equal goes right. The highlighted nodes are the path.`), figs: [fig([], seen)], line: 0 });
    leaf.keys.push(k);
    leaf.keys.sort((a, b) => a - b);
    if (leaf.keys.length <= M) {
      frames.push({ note: L(`리프에 자리가 있습니다. ${k}를 정렬된 자리에 넣고 끝납니다.`, `The leaf has room. Put ${k} in its sorted position. Done.`), figs: [fig([k], new Set([leaf]))], line: 1 });
      continue;
    }
    frames.push({ note: L(`${k}를 넣었더니 리프의 키가 ${leaf.keys.length}개가 되어 넘쳤습니다(최대 ${M}개). 쪼개야 합니다.`, `After inserting ${k} the leaf has ${leaf.keys.length} keys, more than the maximum of ${M}. It must split.`), figs: [fig([k], new Set([leaf]))], line: [1, 2] });

    const mid = Math.floor(leaf.keys.length / 2);
    const right = { leaf: true, keys: leaf.keys.splice(mid), kids: [] };
    let child = leaf, newChild = right, upKey = right.keys[0];
    let pending = {
      ko: `리프를 [${leaf.keys.join(', ')}] 와 [${right.keys.join(', ')}] 로 나누고, 오른쪽 리프의 첫 키 ${upKey}를 부모에 복사합니다(copy up). ${upKey}는 리프에도 그대로 남습니다.`,
      en: `Split the leaf into [${leaf.keys.join(', ')}] and [${right.keys.join(', ')}], and copy the first key of the right leaf, ${upKey}, up to the parent. ${upKey} also stays in the leaf.`,
      line: [3, 4], hl: [upKey],
    };
    for (;;) {
      if (!path.length) {
        root = { leaf: false, keys: [upKey], kids: [child, newChild] };
        frames.push({ note: L(`${pending.ko} 쪼개진 것이 루트였으므로 새 루트를 만듭니다. 트리의 높이가 ${height()}이 됩니다.`, `${pending.en} The node that split was the root, so we create a new root. The tree height is now ${height()}.`), figs: [fig(pending.hl, new Set([root]))], line: [...pending.line, 7] });
        break;
      }
      const [p, i] = path.pop();
      p.keys.splice(i, 0, upKey);
      p.kids.splice(i + 1, 0, newChild);
      const over = p.keys.length > M;
      frames.push({ note: L(pending.ko + (over ? ` 그런데 부모의 키가 ${p.keys.length}개가 되어 부모도 넘쳤습니다.` : ''), pending.en + (over ? ` But now the parent has ${p.keys.length} keys, so the parent overflows too.` : '')), figs: [fig(pending.hl, new Set([p]))], line: over ? [...pending.line, 5] : pending.line });
      if (!over) break;
      const m = Math.floor(p.keys.length / 2);
      const up = p.keys[m];
      const r = { leaf: false, keys: p.keys.splice(m + 1), kids: p.kids.splice(m + 1) };
      p.keys.pop();
      child = p; newChild = r; upKey = up;
      pending = {
        ko: `내부 노드를 [${p.keys.join(', ')}] 와 [${r.keys.join(', ')}] 로 나누고, 가운데 키 ${up}을 위로 옮깁니다(push up). ${up}은 아래에 남지 않습니다.`,
        en: `Split the internal node into [${p.keys.join(', ')}] and [${r.keys.join(', ')}], and push the middle key ${up} up. ${up} does not stay below.`,
        line: [5, 6], hl: [up],
      };
    }
  }

  const leaves = (() => { let n = 0; const walk = (x) => (x.leaf ? n++ : x.kids.forEach(walk)); walk(root); return n; })();
  const stats = [[L('높이', 'Height'), height()], [L('리프 수', 'Leaves'), leaves], [L('키 수', 'Keys'), new Set(list).size]];
  frames.push({ note: L(`모든 키를 넣었습니다. 높이 ${height()}, 리프 ${leaves}장입니다. 리프끼리 점선으로 이어져 있어 범위 검색은 옆으로 읽으면 됩니다.`, `All keys are inserted. Height ${height()}, ${leaves} leaves. The leaves are linked (dashed arrows), so a range scan just reads sideways.`), figs: [fig()], line: [], stats });

  const target = String(find ?? '').trim();
  if (target) {
    const k = Number(target);
    if (!Number.isInteger(k)) throw new SimError('찾을 키는 정수여야 합니다.', 'The search key must be an integer.');
    const { leaf, seen } = descend(k);
    const found = leaf.keys.includes(k);
    frames.push({ note: L(`${k} 찾기: 루트에서 리프까지 ${seen.size}개 노드를 읽습니다(높이와 같음). ${found ? '리프에서 찾았습니다.' : '리프에 없으므로 이 키는 없습니다.'}`, `Search for ${k}: we read ${seen.size} nodes from the root to a leaf (equal to the height). ${found ? 'The key is in the leaf.' : 'It is not in the leaf, so the key does not exist.'}`), figs: [fig(found ? [k] : [], seen)], line: 0, stats });
  }
  return frames;
}

// ── 2. 버퍼 풀: LRU와 Clock ─────────────────────────────────────
const LRU_CODE = [
  'on request(page):',
  '  if page is in the buffer pool:        # hit',
  '      update its last-used time',
  '  else if there is a free frame:        # miss',
  '      read the page into the free frame',
  '  else:                                 # miss, pool is full',
  '      victim = frame with the oldest last-used time',
  '      evict victim, read the page into that frame',
];
const CLOCK_CODE = [
  'on request(page):',
  '  if page is in the buffer pool:        # hit',
  '      ref[page] = 1',
  '  else if there is a free frame:        # miss',
  '      read the page into it, ref = 1',
  '  else:                                 # miss, pool is full',
  '      while ref[hand] == 1:             # second chance',
  '          ref[hand] = 0; hand = next',
  '      evict the frame at hand, read the page, ref = 1; hand = next',
];

function bufferSim({ frames: nf, policy, seq }, L) {
  const n = intIn(nf, 2, 6, '프레임 수', 'Number of frames');
  const reqs = String(seq ?? '').trim().split(/[\s,]+/).filter(Boolean);
  if (!reqs.length || reqs.length > 30) throw new SimError('요청은 1~30개를 공백으로 나눠 적으세요. 예: A B C A D', 'Enter 1 to 30 page requests separated by spaces, for example: A B C A D');
  const clock = policy === 'clock';
  const slots = Array(n).fill(null), ref = Array(n).fill(0), last = Array(n).fill(0);
  let hand = 0, hits = 0, misses = 0;
  const frames = [];
  const fig = (t, mark = {}) => ({
    type: 'boxes',
    rows: [
      { label: L('요청', 'Requests'), cells: reqs.map((r, i) => ({ t: r, c: i < t ? 'muted' : i === t ? 'accent' : '', hl: i === t })) },
      {
        label: L('프레임', 'Frames'),
        cells: slots.map((p, i) => ({
          t: p ?? '—',
          sub: p == null ? L('비어 있음', 'free') : clock ? `ref ${ref[i]}${i === hand ? L(' · 바늘', ' · hand') : ''}` : L(`마지막 사용 ${last[i]}`, `last used ${last[i]}`),
          c: p == null ? 'empty' : i === mark.hit ? 'ok' : i === mark.loaded ? 'warn' : '',
          hl: clock && i === hand,
        })),
      },
    ],
  });
  const stats = () => [['hit', hits], ['miss', misses]];
  frames.push({ note: L(`프레임 ${n}개짜리 버퍼 풀이 비어 있습니다. 정책은 ${clock ? 'Clock' : 'LRU'}입니다.`, `The buffer pool has ${n} empty frames. The policy is ${clock ? 'Clock' : 'LRU'}.`), figs: [fig(-1)], line: 0, stats: stats() });

  reqs.forEach((p, t) => {
    const time = t + 1;
    const idx = slots.indexOf(p);
    if (idx >= 0) {
      hits++;
      last[idx] = time;
      ref[idx] = 1;
      frames.push({ note: L(`${p} 요청: 이미 버퍼 풀에 있습니다. hit. ${clock ? '참조 비트를 1로 둡니다.' : '마지막 사용 시각만 고칩니다.'}`, `Request ${p}: it is already in the pool. Hit. ${clock ? 'Set its reference bit to 1.' : 'Only its last-used time changes.'}`), figs: [fig(t, { hit: idx })], line: [1, 2], stats: stats() });
      return;
    }
    misses++;
    const free = slots.indexOf(null);
    if (free >= 0) {
      slots[free] = p; last[free] = time; ref[free] = 1;
      frames.push({ note: L(`${p} 요청: 버퍼 풀에 없습니다. miss. 빈 프레임이 있으므로 디스크에서 읽어 거기에 넣습니다.`, `Request ${p}: not in the pool. Miss. There is a free frame, so we read the page from disk into it.`), figs: [fig(t, { loaded: free })], line: [3, 4], stats: stats() });
      return;
    }
    if (clock) {
      const passed = [];
      while (ref[hand] === 1) { ref[hand] = 0; passed.push(slots[hand]); hand = (hand + 1) % n; }
      const victim = hand, old = slots[victim];
      slots[victim] = p; ref[victim] = 1; last[victim] = time;
      hand = (victim + 1) % n;
      frames.push({ note: L(`${p} 요청: miss, 그리고 빈 프레임이 없습니다. ${passed.length ? `바늘이 ${passed.join(', ')}의 참조 비트를 1에서 0으로 내리고 지나갑니다(한 번 더 기회). ` : ''}참조 비트가 0인 ${old}를 내쫓고 그 자리에 ${p}를 넣습니다.`, `Request ${p}: miss, and no frame is free. ${passed.length ? `The hand clears the reference bit of ${passed.join(', ')} from 1 to 0 and moves on (a second chance). ` : ''}It evicts ${old}, whose bit is 0, and loads ${p} there.`), figs: [fig(t, { loaded: victim })], line: passed.length ? [5, 6, 7, 8] : [5, 8], stats: stats() });
    } else {
      let victim = 0;
      for (let i = 1; i < n; i++) if (last[i] < last[victim]) victim = i;
      const old = slots[victim];
      slots[victim] = p; last[victim] = time;
      frames.push({ note: L(`${p} 요청: miss, 그리고 빈 프레임이 없습니다. 가장 오래 쓰이지 않은 ${old}를 내쫓고 그 자리에 ${p}를 넣습니다.`, `Request ${p}: miss, and no frame is free. Evict ${old}, the least recently used page, and load ${p} there.`), figs: [fig(t, { loaded: victim })], line: [5, 6, 7], stats: stats() });
    }
  });
  frames.push({ note: L(`끝. 요청 ${reqs.length}번 중 hit ${hits}번, miss ${misses}번입니다. 정책을 바꿔 같은 요청을 다시 돌려 보세요. Clock은 LRU의 근사라서 결과가 다를 수 있습니다.`, `Done. Out of ${reqs.length} requests: ${hits} hits and ${misses} misses. Change the policy and run the same requests again. Clock only approximates LRU, so the result can differ.`), figs: [fig(reqs.length)], line: [], stats: stats() });
  return frames;
}

// ── 3. 외부 병합 정렬 ──────────────────────────────────────────
function sortSim({ n, b }, L) {
  const N = intIn(n, 1, 1000000, 'N (데이터 페이지 수)', 'N (data pages)');
  const B = intIn(b, 3, 10000, 'B (버퍼 페이지 수)', 'B (buffer pages)');
  const pg = L('쪽', 'p');
  const group = (sizes) => {
    const out = [];
    for (const s of sizes) { const g = out[out.length - 1]; if (g && g.size === s) g.count++; else out.push({ size: s, count: 1 }); }
    return out;
  };
  const row = (label, sizes, color) => ({ label, cells: group(sizes).map((g) => ({ t: g.count > 1 ? `${fmt(g.size)}${pg} × ${fmt(g.count)}` : `${fmt(g.size)}${pg}`, w: Math.max(g.size * g.count, N * 0.16), c: color })) });
  const rows = [{ label: L('입력', 'Input'), cells: [{ t: L(`${fmt(N)}쪽 (정렬 안 됨)`, `${pl(N, 'page')} (unsorted)`), c: 'muted' }] }];
  const frames = [{ note: L(`데이터 ${fmt(N)}쪽을 버퍼 ${fmt(B)}쪽으로 정렬합니다. 메모리에 한 번에 올릴 수 있는 것은 ${fmt(B)}쪽뿐입니다.`, `Sort ${pl(N, 'page')} of data with ${fmt(B)} buffer pages. Only ${fmt(B)} pages fit in memory at a time.`), figs: [{ type: 'boxes', rows: [...rows] }], line: 0 }];

  let runs = Array(Math.floor(N / B)).fill(B);
  if (N % B) runs.push(N % B);
  let passes = 1;
  rows.push(row(L('패스 0', 'Pass 0'), runs, 'accent'));
  frames.push({ note: L(`패스 0: ${fmt(B)}쪽씩 읽어 메모리에서 정렬하고 디스크에 씁니다. 런이 ⌈${fmt(N)} ÷ ${fmt(B)}⌉ = ${fmt(runs.length)}개 생깁니다.`, `Pass 0: read ${fmt(B)} pages at a time, sort them in memory and write them out. This makes ⌈${fmt(N)} ÷ ${fmt(B)}⌉ = ${pl(runs.length, 'run')}.`), figs: [{ type: 'boxes', rows: [...rows] }], line: 1 });
  while (runs.length > 1) {
    const before = runs.length;
    const next = [];
    for (let i = 0; i < runs.length; i += B - 1) next.push(runs.slice(i, i + B - 1).reduce((s, x) => s + x, 0));
    runs = next;
    rows.push(row(L(`패스 ${passes}`, `Pass ${passes}`), runs, runs.length === 1 ? 'ok' : 'accent'));
    frames.push({ note: L(`패스 ${passes}: 런을 한 번에 B − 1 = ${fmt(B - 1)}개씩 합칩니다(버퍼 한 쪽은 결과를 쓰는 데 필요). 런이 ${fmt(before)}개에서 ${fmt(runs.length)}개로 줄어듭니다.`, `Pass ${passes}: merge B − 1 = ${fmt(B - 1)} runs at a time (one buffer page is needed for output). The number of runs drops from ${fmt(before)} to ${fmt(runs.length)}.`), figs: [{ type: 'boxes', rows: [...rows] }], line: [2, 3] });
    passes++;
  }
  const io = 2 * N * passes;
  frames.push({ note: L(`정렬이 끝났습니다. 패스는 모두 ${passes}번이고, 패스마다 모든 쪽을 한 번 읽고 한 번 쓰므로 총 I/O는 2 × ${fmt(N)} × ${passes} = ${fmt(io)}입니다. B를 늘려서 패스가 어떻게 줄어드는지 보세요.`, `The sort is finished. ${passes === 1 ? 'There is 1 pass' : `There are ${passes} passes`}, and each pass reads and writes every page once, so the total is 2 × ${fmt(N)} × ${passes} = ${fmt(io)} I/Os. Increase B and watch the number of passes drop.`), figs: [{ type: 'boxes', rows: [...rows] }], line: 4, stats: [[L('패스', 'Passes'), passes], [L('총 I/O', 'Total I/O'), fmt(io)]] });
  return frames;
}

// ── 4. 확장 가능 해싱 ──────────────────────────────────────────
function hashSim({ cap, keys }, L) {
  const C = intIn(cap, 1, 4, '버킷 크기', 'Bucket capacity');
  const list = parseInts(keys, 30, L);
  let gd = 1;
  const buckets = [{ name: 'A', ld: 1, keys: [] }, { name: 'B', ld: 1, keys: [] }];
  let dir = [buckets[0], buckets[1]];
  const bin = (i, bits) => i.toString(2).padStart(bits, '0');
  const frames = [];
  const fig = (changed = new Set(), at = -1) => ({
    type: 'boxes',
    rows: [
      { label: L(`디렉터리 (전역 깊이 ${gd})`, `Directory (global depth ${gd})`), cells: dir.map((b, i) => ({ t: bin(i, gd), sub: `→ ${b.name}`, c: changed.has(b) ? 'accent' : '', hl: i === at })) },
      { label: L('버킷', 'Buckets'), cells: buckets.map((b) => ({ t: `${b.name}: ${b.keys.join(', ') || L('비어 있음', 'empty')}`, sub: L(`지역 깊이 ${b.ld}`, `local depth ${b.ld}`), c: changed.has(b) ? 'accent' : '', w: 1 + b.keys.length * 0.35 })) },
    ],
  });
  frames.push({ note: L(`버킷 하나에 키 ${C}개까지 들어갑니다. 단순화를 위해 해시값은 키 자체이고, 자리는 키의 이진수 아래쪽 비트로 정합니다. 처음에는 전역 깊이 1, 버킷 둘입니다.`, `A bucket holds up to ${C} keys. To keep it simple the hash value is the key itself, and the slot comes from the low bits of the key in binary. We start with global depth 1 and two buckets.`), figs: [fig()], line: [] });

  for (const k of list) {
    let idx = k & ((1 << gd) - 1);
    let b = dir[idx];
    const where = () => L(`${k}는 이진수로 ${k.toString(2)}, 아래 ${gd}비트는 ${bin(idx, gd)}이므로 버킷 ${b.name}입니다.`, `${k} is ${k.toString(2)} in binary. Its low ${gd} bit(s) are ${bin(idx, gd)}, so it belongs to bucket ${b.name}.`);
    if (b.keys.includes(k)) { frames.push({ note: L(`${k}는 이미 있습니다. 건너뜁니다.`, `${k} is already stored. Skip.`), figs: [fig(new Set([b]), idx)], line: 0 }); continue; }
    if (b.keys.length < C) {
      b.keys.push(k);
      frames.push({ note: `${where()} ${L('자리가 있으므로 넣습니다.', 'There is room, so we put it there.')}`, figs: [fig(new Set([b]), idx)], line: [0, 1] });
      continue;
    }
    frames.push({ note: `${where()} ${L(`그런데 버킷 ${b.name}가 꽉 찼습니다.`, `But bucket ${b.name} is full.`)}`, figs: [fig(new Set([b]), idx)], line: [0, 2] });
    let guard = 0;
    while (b.keys.length >= C) {
      if (++guard > 6) throw new SimError('같은 버킷으로만 가는 키가 너무 많아 더 쪼갤 수 없습니다. 키를 바꾸거나 버킷 크기를 늘리세요.', 'Too many keys fall into the same bucket to split further. Change the keys or use a larger bucket.');
      if (b.ld === gd) {
        if (gd >= 4) throw new SimError('디렉터리가 16칸을 넘습니다. 키를 줄이거나 버킷 크기를 늘리세요.', 'The directory would exceed 16 entries. Use fewer keys or a larger bucket.');
        dir = dir.concat(dir);
        gd++;
        frames.push({ note: L(`버킷 ${b.name}의 지역 깊이(${b.ld})가 전역 깊이와 같아서, 구분할 비트가 하나 더 필요합니다. 디렉터리를 두 배(${dir.length}칸)로 늘립니다. 버킷은 아직 그대로이고, 새 칸들은 같은 버킷을 가리킵니다.`, `The local depth of bucket ${b.name} (${b.ld}) equals the global depth, so we need one more bit. Double the directory to ${dir.length} entries. The buckets do not change yet, and the new entries point to the same buckets.`), figs: [fig(new Set([b]))], line: [3, 4] });
      }
      const bit = 1 << b.ld;
      b.ld++;
      const nb = { name: String.fromCharCode(65 + buckets.length), ld: b.ld, keys: [] };
      buckets.push(nb);
      const stay = [];
      for (const x of b.keys) ((x & bit) ? nb.keys : stay).push(x);
      b.keys = stay;
      dir.forEach((d, i) => { if (d === b && (i & bit)) dir[i] = nb; });
      frames.push({ note: L(`버킷 ${b.name}만 둘로 쪼갭니다. 아래에서 ${b.ld}번째 비트가 0인 키는 ${b.name}에 남고, 1인 키는 새 버킷 ${nb.name}로 갑니다. 두 버킷의 지역 깊이는 ${b.ld}가 됩니다. 다른 버킷은 건드리지 않습니다.`, `Split only bucket ${b.name}. Keys whose bit ${b.ld} (counting from the low end) is 0 stay in ${b.name}, and keys whose bit is 1 move to the new bucket ${nb.name}. Both now have local depth ${b.ld}. No other bucket is touched.`), figs: [fig(new Set([b, nb]))], line: [5, 6] });
      idx = k & ((1 << gd) - 1);
      b = dir[idx];
    }
    b.keys.push(k);
    frames.push({ note: L(`다시 시도: ${k}의 아래 ${gd}비트는 ${bin(idx, gd)}, 버킷 ${b.name}에 자리가 생겼으므로 넣습니다.`, `Retry: the low ${gd} bits of ${k} are ${bin(idx, gd)}. Bucket ${b.name} now has room, so we put it there.`), figs: [fig(new Set([b]), idx)], line: 7 });
  }
  frames.push({ note: L(`끝. 전역 깊이 ${gd}, 디렉터리 ${dir.length}칸, 버킷 ${buckets.length}개입니다. 지역 깊이가 전역 깊이보다 작은 버킷은 디렉터리 여러 칸이 함께 가리킵니다.`, `Done. Global depth ${gd}, ${dir.length} directory entries, ${buckets.length} buckets. A bucket whose local depth is smaller than the global depth is shared by several directory entries.`), figs: [fig()], line: [], stats: [[L('전역 깊이', 'Global depth'), gd], [L('버킷 수', 'Buckets'), buckets.length]] });
  return frames;
}

// ── 5. 스케줄의 직렬 가능성 (선행 그래프) ─────────────────────────
function scheduleSim({ schedule }, L) {
  const ops = [];
  const re = /([RW])\s*(\d+)\s*\(\s*([A-Za-z]\w*)\s*\)/gi;
  let m;
  while ((m = re.exec(String(schedule ?? '')))) ops.push({ op: m[1].toUpperCase(), t: 'T' + m[2], n: m[2], obj: m[3].toUpperCase() });
  const txns = [...new Set(ops.map((o) => o.t))].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  if (ops.length < 2 || txns.length < 2) throw new SimError('연산을 R1(A) W2(A) 처럼 적으세요. 트랜잭션이 둘 이상 있어야 합니다.', 'Write operations like R1(A) W2(A). There must be at least two transactions.');
  if (ops.length > 16 || txns.length > 5) throw new SimError('연산은 16개, 트랜잭션은 5개까지입니다.', 'Use at most 16 operations and 5 transactions.');
  const name = (o) => `${o.op}${o.n}(${o.obj})`;
  const edges = [];
  const sched = (hi = []) => ({ type: 'boxes', rows: [{ label: L('스케줄', 'Schedule'), cells: ops.map((o, i) => ({ t: name(o), c: hi.includes(i) ? 'warn' : '', hl: hi.includes(i) })) }] });
  const graph = () => ({ type: 'graph', nodes: txns, edges: edges.map((e) => [e.from, e.to, e.objs.join(',')]) });
  const frames = [{ note: L(`트랜잭션마다 노드를 하나 둡니다. 이제 연산 쌍을 앞에서부터 살펴 충돌을 찾습니다. 충돌 = 서로 다른 트랜잭션 · 같은 객체 · 둘 중 하나 이상이 쓰기.`, `Draw one node per transaction. Now we go through pairs of operations and look for conflicts. A conflict means: different transactions, the same object, and at least one write.`), figs: [sched(), graph()], line: 0 }];

  for (let j = 0; j < ops.length; j++) {
    for (let i = 0; i < j; i++) {
      const a = ops[i], b = ops[j];
      if (a.t === b.t || a.obj !== b.obj || (a.op === 'R' && b.op === 'R')) continue;
      const e = edges.find((x) => x.from === a.t && x.to === b.t);
      if (e) { if (!e.objs.includes(a.obj)) e.objs.push(a.obj); continue; }
      edges.push({ from: a.t, to: b.t, objs: [a.obj] });
      frames.push({ note: L(`${name(a)} 와 ${name(b)} 가 충돌합니다. ${name(a)} 가 먼저이므로 간선 ${a.t} → ${b.t} 를 긋습니다.`, `${name(a)} and ${name(b)} conflict. ${name(a)} comes first, so we add the edge ${a.t} → ${b.t}.`), figs: [sched([i, j]), graph()], line: [1, 2, 3] });
    }
  }

  // 사이클 찾기
  const out = new Map(txns.map((t) => [t, edges.filter((e) => e.from === t).map((e) => e.to)]));
  let cycle = null;
  const state = new Map();
  const dfs = (t, path) => {
    state.set(t, 1);
    for (const nx of out.get(t)) {
      if (cycle) return;
      if (state.get(nx) === 1) { cycle = [...path.slice(path.indexOf(nx)), nx]; return; }
      if (!state.get(nx)) dfs(nx, [...path, nx]);
    }
    state.set(t, 2);
  };
  for (const t of txns) if (!state.get(t) && !cycle) dfs(t, [t]);

  if (cycle) {
    frames.push({ note: L(`간선은 ${edges.length}개입니다. ${cycle.join(' → ')} 사이클이 있으므로 이 스케줄은 충돌 직렬 가능하지 않습니다. 어느 트랜잭션을 맨 앞에 세워도 자기보다 먼저여야 하는 트랜잭션이 생깁니다.`, `There are ${edges.length} edge(s). The graph has the cycle ${cycle.join(' → ')}, so this schedule is NOT conflict serializable. Whichever transaction you put first, another one must come before it.`), figs: [sched(), graph()], line: 4, stats: [[L('간선', 'Edges'), edges.length], [L('판정', 'Result'), L('직렬 가능하지 않음', 'not serializable')]] });
  } else {
    const orders = [];
    const build = (done) => {
      if (orders.length >= 6) return;
      if (done.length === txns.length) { orders.push(done.join(', ')); return; }
      for (const t of txns) if (!done.includes(t) && edges.every((e) => e.to !== t || done.includes(e.from))) build([...done, t]);
    };
    build([]);
    frames.push({ note: L(`간선은 ${edges.length}개이고 사이클이 없습니다. 충돌 직렬 가능합니다. 화살표를 거스르지 않는 순서가 같은 결과를 내는 직렬 순서입니다: ${orders.join(' / ')}`, `There are ${edges.length} edge(s) and no cycle. The schedule is conflict serializable. Any order that does not go against an arrow is an equivalent serial order: ${orders.join(' / ')}`), figs: [sched(), graph()], line: 5, stats: [[L('간선', 'Edges'), edges.length], [L('판정', 'Result'), L('충돌 직렬 가능', 'conflict serializable')]] });
  }
  return frames;
}

// ── 6. ARIES 복구 ─────────────────────────────────────────────
// pages: 쪽 → [값의 이름, 디스크에 있는 값, 디스크의 pageLSN]
const ARIES_PRESETS = {
  a: {
    pages: { P1: ['A', 5, 0], P2: ['B', 2, 20], P3: ['C', 7, 0] },
    log: [
      { lsn: 10, t: 'T1', page: 'P1', before: 5, after: 6 },
      { lsn: 20, t: 'T2', page: 'P2', before: 1, after: 2 },
      { lsn: 30, t: 'T1', page: 'P3', before: 7, after: 8 },
      { lsn: 40, ckpt: { att: ['T1', 'T2'], dpt: { P1: 10, P2: 20, P3: 30 } } },
      { lsn: 50, t: 'T1', commit: true },
      { lsn: 60, t: 'T3', page: 'P1', before: 6, after: 9 },
      { lsn: 70, t: 'T2', page: 'P3', before: 8, after: 0 },
      { lsn: 80, t: 'T3', commit: true },
    ],
  },
  b: {
    pages: { P5: ['X', 2, 10], P3: ['Y', 5, 0], P7: ['Z', 9, 0] },
    log: [
      { lsn: 10, t: 'T1', page: 'P5', before: 1, after: 2 },
      { lsn: 20, t: 'T2', page: 'P3', before: 5, after: 6 },
      { lsn: 30, t: 'T1', commit: true },
      { lsn: 35, ckpt: { att: ['T2'], dpt: { P3: 20 } } },
      { lsn: 40, t: 'T3', page: 'P5', before: 2, after: 3 },
      { lsn: 50, t: 'T2', page: 'P7', before: 9, after: 8 },
      { lsn: 60, t: 'T3', commit: true },
    ],
  },
};

function ariesSim({ preset }, L) {
  const P = ARIES_PRESETS[preset] || ARIES_PRESETS.a;
  const log = P.log.map((r) => ({ ...r }));
  const mem = new Map(Object.entries(P.pages).map(([page, [name, val, lsn]]) => [page, { name, val, lsn }]));
  let att = new Set(), dpt = new Map();
  let losers = null;
  const frames = [];
  const desc = (r) => (r.ckpt ? 'CKPT' : r.commit ? `${r.t} ${L('커밋', 'commit')}` : r.clr ? `CLR ${r.t} ↩${r.undo}` : `${r.t} ${r.page}`);
  const fig = (cur = -1, changed = null) => ({
    type: 'boxes',
    rows: [
      { label: L('로그', 'Log'), cells: log.map((r) => ({ t: String(r.lsn), sub: desc(r), c: r.clr ? 'warn' : r.ckpt ? 'muted' : losers ? (losers.has(r.t) ? 'bad' : 'ok') : '', hl: r.lsn === cur })) },
      { label: L('활성 트랜잭션', 'Active transactions'), cells: att.size ? [...att].sort().map((t) => ({ t })) : [{ t: L('없음', 'none'), c: 'empty' }] },
      { label: L('더티 페이지', 'Dirty pages'), cells: dpt.size ? [...dpt].map(([page, rec]) => ({ t: page, sub: `recLSN ${rec}` })) : [{ t: L('없음', 'none'), c: 'empty' }] },
      { label: L('페이지의 값', 'Page contents'), cells: [...mem].map(([page, v]) => ({ t: `${v.name} = ${v.val}`, sub: `${page} · pageLSN ${v.lsn}`, c: page === changed ? 'accent' : '' })) },
    ],
  });

  frames.push({ note: L('장애 직후입니다. 메모리는 모두 사라졌고, 디스크에 남은 것은 로그와 "그때까지 내려간" 페이지뿐입니다. 맨 아래 줄이 디스크의 페이지 상태입니다.', 'Right after the crash. Memory is gone. Only the log and the pages that had reached disk are left. The bottom row shows the pages on disk.'), figs: [fig()], line: [] });

  // 1. 분석
  let start = 0;
  for (let i = 0; i < log.length; i++) if (log[i].ckpt) start = i;
  if (log[start].ckpt) {
    att = new Set(log[start].ckpt.att);
    dpt = new Map(Object.entries(log[start].ckpt.dpt));
    frames.push({ note: L(`분석 단계: 마지막 체크포인트(LSN ${log[start].lsn})에 적힌 두 표를 읽어 출발점으로 삼습니다.`, `Analysis: start from the two tables stored in the last checkpoint (LSN ${log[start].lsn}).`), figs: [fig(log[start].lsn)], line: 0 });
  }
  for (let i = log[start].ckpt ? start + 1 : start; i < log.length; i++) {
    const r = log[i];
    if (r.commit) {
      att.delete(r.t);
      frames.push({ note: L(`LSN ${r.lsn}: ${r.t}가 커밋했습니다. 활성 트랜잭션 표에서 뺍니다.`, `LSN ${r.lsn}: ${r.t} committed. Remove it from the active transaction table.`), figs: [fig(r.lsn)], line: 2 });
    } else if (r.page) {
      att.add(r.t);
      const added = !dpt.has(r.page);
      if (added) dpt.set(r.page, r.lsn);
      frames.push({ note: L(`LSN ${r.lsn}: ${r.t}가 ${r.page}를 고쳤습니다. ${r.t}를 활성 표에 둡니다. ${added ? `${r.page}는 더티 페이지 표에 없었으므로 recLSN ${r.lsn}으로 추가합니다.` : `${r.page}는 이미 더티 페이지 표에 있으므로 그대로 둡니다.`}`, `LSN ${r.lsn}: ${r.t} updated ${r.page}. Keep ${r.t} in the active table. ${added ? `${r.page} was not in the dirty page table, so add it with recLSN ${r.lsn}.` : `${r.page} is already in the dirty page table, so nothing changes there.`}`), figs: [fig(r.lsn)], line: 1 });
    }
  }
  losers = new Set(att);
  const all = [...new Set(log.filter((r) => r.t).map((r) => r.t))].sort();
  const winners = all.filter((t) => !losers.has(t));
  frames.push({ note: L(`분석 끝. 끝까지 활성으로 남은 ${[...losers].join(', ') || '(없음)'}이 패자(커밋하지 못함), ${winners.join(', ') || '(없음)'}이 승자입니다. 로그에서 초록은 승자, 빨강은 패자의 레코드입니다.`, `Analysis is done. ${[...losers].join(', ') || '(none)'} stayed active to the end, so it is the loser (it never committed). ${winners.join(', ') || '(none)'} are the winners. In the log, green records belong to winners and red ones to losers.`), figs: [fig()], line: 2 });

  // 2. redo
  const redoFrom = dpt.size ? Math.min(...dpt.values()) : null;
  if (redoFrom !== null) {
    frames.push({ note: L(`redo 단계: 더티 페이지 표에서 가장 작은 recLSN인 ${redoFrom}부터 시작합니다. 그보다 앞선 변경은 이미 디스크에 있습니다. 승자·패자를 가리지 않고 역사를 그대로 반복합니다.`, `Redo: start at ${redoFrom}, the smallest recLSN in the dirty page table. Everything before it is already on disk. Redo repeats history for winners and losers alike.`), figs: [fig(redoFrom)], line: 3 });
    for (const r of log.filter((x) => x.page && !x.clr && x.lsn >= redoFrom)) {
      const pg = mem.get(r.page);
      let ko, en, applied = false;
      if (!dpt.has(r.page)) { ko = `${r.page}가 더티 페이지 표에 없으므로 건너뜁니다.`; en = `${r.page} is not in the dirty page table, so skip it.`; }
      else if (r.lsn < dpt.get(r.page)) { ko = `LSN이 ${r.page}의 recLSN ${dpt.get(r.page)}보다 작으므로 이미 디스크에 있습니다. 건너뜁니다.`; en = `Its LSN is below the recLSN ${dpt.get(r.page)} of ${r.page}, so the change is already on disk. Skip it.`; }
      else if (pg.lsn >= r.lsn) { ko = `디스크의 pageLSN ${pg.lsn}이 ${r.lsn} 이상이므로 이미 반영되어 있습니다. 건너뜁니다.`; en = `The pageLSN on disk (${pg.lsn}) is not below ${r.lsn}, so the change is already there. Skip it.`; }
      else { pg.val = r.after; pg.lsn = r.lsn; applied = true; ko = `다시 적용합니다: ${pg.name} = ${r.after}, pageLSN = ${r.lsn}.${losers.has(r.t) ? ' 패자의 변경이지만 redo는 가리지 않습니다.' : ''}`; en = `Apply it again: ${pg.name} = ${r.after}, pageLSN = ${r.lsn}.${losers.has(r.t) ? ' It belongs to a loser, but redo does not care.' : ''}`; }
      frames.push({ note: `LSN ${r.lsn} (${r.t}, ${r.page}): ${L(ko, en)}`, figs: [fig(r.lsn, applied ? r.page : null)], line: applied ? [3, 5] : [3, 4] });
    }
    frames.push({ note: L('redo 끝. 페이지의 값이 장애 직전의 메모리 상태와 똑같아졌습니다. 패자의 변경도 아직 들어 있습니다.', 'Redo is done. The pages now look exactly as they did in memory just before the crash. The losers\' changes are still there.'), figs: [fig()], line: 3 });
  }

  // 3. undo
  let next = log[log.length - 1].lsn + 10;
  const toUndo = log.filter((r) => r.page && !r.clr && losers.has(r.t)).sort((a, b) => b.lsn - a.lsn);
  if (toUndo.length) frames.push({ note: L(`undo 단계: 패자 ${[...losers].join(', ')}의 변경을 로그의 뒤에서부터 되돌립니다.`, `Undo: roll back the changes of the loser ${[...losers].join(', ')}, newest first.`), figs: [fig()], line: 6 });
  for (const r of toUndo) {
    const pg = mem.get(r.page);
    pg.val = r.before;
    pg.lsn = next;
    log.push({ lsn: next, t: r.t, clr: true, undo: r.lsn });
    frames.push({ note: L(`LSN ${r.lsn}을 되돌립니다: ${pg.name}를 ${r.after}에서 ${r.before}로. 그리고 보상 로그 레코드(CLR, LSN ${next})를 씁니다. 복구 중에 또 죽어도 이 undo를 두 번 하지 않게 됩니다.`, `Undo LSN ${r.lsn}: set ${pg.name} back from ${r.after} to ${r.before}. Then write a compensation log record (CLR, LSN ${next}). If we crash again during recovery, this undo will not be repeated.`), figs: [fig(next, r.page)], line: [6, 7] });
    next += 10;
  }
  att = new Set();
  frames.push({ note: L(`복구 끝. ${[...mem.values()].map((v) => `${v.name} = ${v.val}`).join(', ')}. 커밋된 트랜잭션의 변경은 모두 남았고, 커밋하지 못한 트랜잭션의 변경은 하나도 남지 않았습니다.`, `Recovery is complete. ${[...mem.values()].map((v) => `${v.name} = ${v.val}`).join(', ')}. Every change of a committed transaction survived, and no change of an uncommitted transaction is left.`), figs: [fig()], line: [], stats: [[L('redo 시작', 'Redo starts at'), redoFrom ?? '—'], [L('되돌린 변경', 'Updates undone'), toUndo.length]] });
  return frames;
}

// ── 7. 조인 비용 계산기 ────────────────────────────────────────
const JOIN_CODE = [
  'simple nested loop (R outer)    M + m × N',
  'simple nested loop (S outer)    N + n × M',
  'block nested loop  (R outer)    M + ceil(M / (B − 2)) × N',
  'block nested loop  (S outer)    N + ceil(N / (B − 2)) × M',
  'index nested loop  (R outer)    M + m × C',
  'sort-merge                      sort(R) + sort(S) + M + N',
  'Grace hash                      3 × (M + N)',
];

function joinSim(v, L) {
  const M = intIn(v.M, 1, 1e7, 'M', 'M'), m = intIn(v.m, 1, 1e9, 'm', 'm');
  const N = intIn(v.N, 1, 1e7, 'N', 'N'), n = intIn(v.n, 1, 1e9, 'n', 'n');
  const B = intIn(v.B, 3, 1e6, 'B', 'B'), C = intIn(v.C, 1, 100, 'C', 'C');
  const passes = (pages) => { let runs = Math.ceil(pages / B), p = 1; while (runs > 1) { runs = Math.ceil(runs / (B - 1)); p++; } return p; };
  const sortR = 2 * M * passes(M), sortS = 2 * N * passes(N);
  const rows = [
    [L('단순 중첩 루프 (R outer)', 'Simple NL (R outer)'), M + m * N, `${fmt(M)} + ${fmt(m)} × ${fmt(N)}`, L('outer의 행마다 inner 전체를 다시 읽습니다.', 'For every row of the outer table, scan the whole inner table.')],
    [L('단순 중첩 루프 (S outer)', 'Simple NL (S outer)'), N + n * M, `${fmt(N)} + ${fmt(n)} × ${fmt(M)}`, L('작은 테이블을 outer에 두면 반복 횟수가 줄어듭니다.', 'With the smaller table as the outer, there are fewer repetitions.')],
    [L('블록 중첩 루프 (R outer)', 'Block NL (R outer)'), M + Math.ceil(M / (B - 2)) * N, `${fmt(M)} + ⌈${fmt(M)} ÷ ${fmt(B - 2)}⌉ × ${fmt(N)}`, L('outer를 B − 2쪽씩 메모리에 올리고, 덩어리마다 inner를 한 번 읽습니다.', 'Load B − 2 pages of the outer at a time, and scan the inner once per chunk.')],
    [L('블록 중첩 루프 (S outer)', 'Block NL (S outer)'), N + Math.ceil(N / (B - 2)) * M, `${fmt(N)} + ⌈${fmt(N)} ÷ ${fmt(B - 2)}⌉ × ${fmt(M)}`, L('덩어리 수가 적은 쪽을 outer에 둡니다.', 'Put the table with fewer chunks on the outer side.')],
    [L('인덱스 중첩 루프 (R outer)', 'Index NL (R outer)'), M + m * C, `${fmt(M)} + ${fmt(m)} × ${fmt(C)}`, L('outer의 행마다 inner의 인덱스를 한 번 찾습니다. outer의 행이 적을수록 유리합니다.', 'For every outer row, probe the index on the inner table once. It wins when the outer side has few rows.')],
    [L('정렬 병합', 'Sort-merge'), sortR + sortS + M + N, `${fmt(sortR)} + ${fmt(sortS)} + ${fmt(M)} + ${fmt(N)}`, L(`R 정렬 ${passes(M)}패스, S 정렬 ${passes(N)}패스, 그리고 양쪽을 한 번씩 훑어 맞춥니다.`, `Sort R in ${passes(M)} pass(es), sort S in ${passes(N)} pass(es), then scan both once to merge.`)],
    [L('그레이스 해시', 'Grace hash'), 3 * (M + N), `3 × (${fmt(M)} + ${fmt(N)})`, L('양쪽을 읽어 파티션으로 쓰고, 다시 읽어 조인합니다.', 'Read both tables, write them out as partitions, then read them again to join.')],
  ];
  const frames = [];
  const fig = (upto, final) => {
    const shown = rows.slice(0, upto + 1);
    const lo = Math.min(...shown.map((r) => r[1])), hi = Math.max(...shown.map((r) => r[1]));
    return { type: 'boxes', rows: shown.map((r, i) => ({ label: r[0], cells: [{ t: fmt(r[1]), sub: r[2], c: final ? (r[1] === lo ? 'ok' : r[1] === hi ? 'bad' : '') : i === upto ? 'accent' : '' }] })) };
  };
  frames.push({ note: L(`R은 ${fmt(M)}쪽 ${fmt(m)}행, S는 ${fmt(N)}쪽 ${fmt(n)}행, 버퍼는 ${fmt(B)}쪽입니다. 결과를 쓰는 비용은 빼고, 알고리즘마다 페이지 I/O를 셉니다.`, `R has ${fmt(M)} pages and ${fmt(m)} rows. S has ${fmt(N)} pages and ${fmt(n)} rows. There are ${fmt(B)} buffer pages. We count page I/Os for each algorithm and leave out the cost of writing the result.`), figs: [], line: [] });
  rows.forEach((r, i) => frames.push({ note: `${r[0]}: ${r[2]} = ${fmt(r[1])}. ${r[3]}`, figs: [fig(i, false)], line: i }));
  const sorted = [...rows].sort((a, b) => a[1] - b[1]);
  const ratio = Math.round(sorted[sorted.length - 1][1] / sorted[0][1]);
  frames.push({ note: L(`가장 싼 것은 ${sorted[0][0]} (${fmt(sorted[0][1])}), 가장 비싼 것은 ${sorted[sorted.length - 1][0]} (${fmt(sorted[sorted.length - 1][1])})입니다. 약 ${fmt(ratio)}배 차이입니다. 해시 테이블이 메모리에 다 들어가면 해시 조인은 M + N = ${fmt(M + N)}까지 내려갑니다.`, `The cheapest is ${sorted[0][0]} (${fmt(sorted[0][1])}) and the most expensive is ${sorted[sorted.length - 1][0]} (${fmt(sorted[sorted.length - 1][1])}), about ${fmt(ratio)} times more. If the hash table fits in memory, a hash join costs only M + N = ${fmt(M + N)}.`), figs: [fig(rows.length - 1, true)], line: [], stats: [[L('가장 쌈', 'Cheapest'), fmt(sorted[0][1])], [L('가장 비쌈', 'Most expensive'), fmt(sorted[sorted.length - 1][1])]] });
  return frames;
}

// ── 목록 ─────────────────────────────────────────────────────
export const SIMS = [
  {
    id: 'btree', lesson: 'r06-bplus-tree',
    title: ['B+Tree — 넣고 쪼개기', 'B+Tree — insert and split'],
    blurb: ['키를 하나씩 넣으며 리프가 쪼개지고(copy up), 내부 노드가 쪼개지고(push up), 트리가 위로 자라는 과정을 봅니다.', 'Insert keys one by one and watch a leaf split (copy up), an internal node split (push up), and the tree grow upward.'],
    fields: [
      { key: 'max', label: ['노드의 최대 키 수', 'Max keys per node'], kind: 'select', value: '3', options: [['3', '3'], ['4', '4'], ['5', '5']], narrow: true },
      { key: 'keys', label: ['넣을 키 (순서대로)', 'Keys to insert (in order)'], kind: 'text', value: '8, 3, 15, 22, 10, 30, 1, 18, 25, 27' },
      { key: 'find', label: ['끝난 뒤 찾을 키 (선택)', 'Key to search afterwards (optional)'], kind: 'text', value: '18', narrow: true },
    ],
    presets: [
      { label: ['레슨의 예', 'Lesson example'], values: { max: '3', keys: '8, 3, 15, 22, 10, 30, 1, 18, 25, 27', find: '18' } },
      { label: ['차례로 커지는 키', 'Ascending keys'], values: { max: '3', keys: '1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12', find: '' } },
    ],
    code: () => [
      'leaf = find_leaf(key)                    # from the root: key >= separator → go right',
      'insert key into leaf (keep it sorted)',
      'if leaf has more than MAX keys:',
      '    split leaf into left | right',
      '    copy right.first_key up to the parent      # copy up',
      'while parent has more than MAX keys:',
      '    split parent, move the middle key up       # push up',
      'if the root was split: make a new root (height + 1)',
    ],
    run: btreeSim,
  },
  {
    id: 'buffer', lesson: 'r04-buffer-pool',
    title: ['버퍼 풀 — LRU와 Clock', 'Buffer pool — LRU and Clock'],
    blurb: ['페이지 요청을 하나씩 처리하며 hit / miss, 그리고 누가 내쫓기는지 봅니다. 같은 요청을 두 정책으로 돌려 비교하세요.', 'Process page requests one at a time and see hits, misses and which page is evicted. Run the same requests under both policies.'],
    fields: [
      { key: 'frames', label: ['프레임 수', 'Frames'], kind: 'number', value: '3', narrow: true },
      { key: 'policy', label: ['교체 정책', 'Policy'], kind: 'select', value: 'lru', options: [['lru', 'LRU'], ['clock', 'Clock']], narrow: true },
      { key: 'seq', label: ['페이지 요청 순서', 'Page requests'], kind: 'text', value: 'A B C A D B E A' },
    ],
    presets: [
      { label: ['LRU', 'LRU'], values: { frames: '3', policy: 'lru', seq: 'A B C A D B E A' } },
      { label: ['Clock', 'Clock'], values: { frames: '3', policy: 'clock', seq: 'A B C A D B E A' } },
      { label: ['순차 범람', 'Sequential flooding'], values: { frames: '3', policy: 'lru', seq: 'A B A B S1 S2 S3 A B' } },
    ],
    code: (v) => (v.policy === 'clock' ? CLOCK_CODE : LRU_CODE),
    run: bufferSim,
  },
  {
    id: 'sort', lesson: 'r07-external-sort',
    title: ['외부 병합 정렬 — 패스 세기', 'External merge sort — counting passes'],
    blurb: ['N쪽의 데이터를 B쪽의 버퍼로 정렬할 때 런이 어떻게 만들어지고 합쳐지는지, 총 I/O가 얼마인지 봅니다.', 'See how runs are created and merged when N pages are sorted with B buffer pages, and what the total I/O is.'],
    fields: [
      { key: 'n', label: ['N — 데이터 페이지 수', 'N — data pages'], kind: 'number', value: '50', narrow: true },
      { key: 'b', label: ['B — 버퍼 페이지 수', 'B — buffer pages'], kind: 'number', value: '4', narrow: true },
    ],
    presets: [
      { label: ['N 50, B 4', 'N 50, B 4'], values: { n: '50', b: '4' } },
      { label: ['N 50, B 8', 'N 50, B 8'], values: { n: '50', b: '8' } },
      { label: ['N 1,000, B 11', 'N 1,000, B 11'], values: { n: '1000', b: '11' } },
    ],
    code: () => [
      '# N pages of data, B buffer pages',
      'pass 0: read B pages at a time, sort in memory, write a run     → ceil(N / B) runs',
      'while more than one run is left:',
      '    merge B − 1 runs at a time into longer runs                 # one buffer page is for output',
      'total I/O = 2 × N × (number of passes)',
    ],
    run: sortSim,
  },
  {
    id: 'hash', lesson: 'r05-hash-tables',
    title: ['확장 가능 해싱', 'Extendible hashing'],
    blurb: ['버킷이 넘칠 때 그 버킷 하나만 쪼개지는 모습, 그리고 디렉터리가 두 배가 되는 순간을 봅니다.', 'Watch a single bucket split when it overflows, and the moment the directory doubles.'],
    fields: [
      { key: 'cap', label: ['버킷 크기', 'Bucket capacity'], kind: 'number', value: '2', narrow: true },
      { key: 'keys', label: ['넣을 키', 'Keys to insert'], kind: 'text', value: '4 12 6 5 9 3 7 20 13' },
    ],
    code: () => [
      'i = low GLOBAL_DEPTH bits of hash(key);  bucket = directory[i]',
      'if the bucket has room: put the key in it',
      'else:                                    # the bucket is full',
      '    if bucket.local_depth == GLOBAL_DEPTH:',
      '        double the directory; GLOBAL_DEPTH += 1',
      '    split this bucket on one more bit; local_depth += 1',
      '    re-point the directory entries that belong to the new bucket',
      '    retry the insert',
    ],
    run: hashSim,
  },
  {
    id: 'schedule', lesson: 'r11-serializability',
    title: ['직렬 가능성 판정 — 선행 그래프', 'Serializability check — precedence graph'],
    blurb: ['스케줄을 적으면 충돌하는 연산 쌍을 하나씩 찾아 간선을 긋고, 사이클이 있는지로 판정합니다.', 'Type a schedule. The simulator finds each conflicting pair, adds the edge, and decides by looking for a cycle.'],
    fields: [{ key: 'schedule', label: ['스케줄 — R1(A)는 T1이 A를 읽는다는 뜻', 'Schedule — R1(A) means T1 reads A'], kind: 'text', value: 'R1(A) R2(A) W1(A) W2(A)' }],
    presets: [
      { label: ['lost update', 'Lost update'], values: { schedule: 'R1(A) R2(A) W1(A) W2(A)' } },
      { label: ['직렬 가능', 'Serializable'], values: { schedule: 'R1(A) W1(A) R2(A) W2(A) R1(B) W1(B) R2(B) W2(B)' } },
      { label: ['세 트랜잭션의 사이클', 'Three-way cycle'], values: { schedule: 'R1(A) W2(A) R2(B) W3(B) R3(C) W1(C)' } },
      { label: ['write skew', 'Write skew'], values: { schedule: 'R1(A) R1(B) R2(A) R2(B) W1(A) W2(B)' } },
    ],
    code: () => [
      'draw one node per transaction',
      'for every pair of operations (a earlier, b later):',
      '    if different transactions, same object, and at least one is a write:',
      '        add the edge  txn(a) → txn(b)',
      'if the graph has a cycle: NOT conflict serializable',
      'else: conflict serializable — any order that follows the arrows is an equivalent serial order',
    ],
    run: scheduleSim,
  },
  {
    id: 'aries', lesson: 'r13-wal-aries',
    title: ['ARIES 복구 — 분석 · redo · undo', 'ARIES recovery — analysis, redo, undo'],
    blurb: ['장애 뒤의 로그를 따라가며 두 표가 채워지고, 변경이 다시 적용되고, 패자의 변경이 되돌려지는 과정을 봅니다.', 'Follow the log after a crash: the two tables fill up, changes are applied again, and the losers\' changes are rolled back.'],
    fields: [{ key: 'preset', label: ['로그', 'Log'], kind: 'select', value: 'a', options: [['a', '예 1 — 레슨의 종이 과제', 'Example 1 — the paper exercise'], ['b', '예 2 — 체크포인트 전에 내려간 페이지', 'Example 2 — a page flushed before the checkpoint']] }],
    code: () => [
      '# 1. ANALYSIS — from the last checkpoint to the end of the log',
      'UPDATE: txn → active table; page → dirty page table if absent (recLSN = this LSN)',
      'COMMIT: remove txn from the active table          # still active at the end = loser',
      '# 2. REDO — from the smallest recLSN; repeat history, losers included',
      'skip if: page not in dirty table, or LSN < recLSN, or pageLSN on disk >= LSN',
      'otherwise: apply the after-image, pageLSN = LSN',
      '# 3. UNDO — the losers\' updates, newest first',
      'restore the before-image and write a compensation log record (CLR)',
    ],
    run: ariesSim,
  },
  {
    id: 'join', lesson: 'r08-join-costs',
    title: ['조인 비용 계산기', 'Join cost calculator'],
    blurb: ['테이블 크기와 버퍼를 넣으면 조인 알고리즘 일곱 가지의 I/O를 공식에 숫자를 넣어 가며 계산하고 줄 세웁니다.', 'Enter table sizes and the buffer size. The calculator fills in the formula for seven join algorithms and ranks them.'],
    fields: [
      { key: 'M', label: ['M — R의 페이지 수', 'M — pages of R'], kind: 'number', value: '400', narrow: true },
      { key: 'm', label: ['m — R의 행 수', 'm — rows of R'], kind: 'number', value: '20000', narrow: true },
      { key: 'N', label: ['N — S의 페이지 수', 'N — pages of S'], kind: 'number', value: '50', narrow: true },
      { key: 'n', label: ['n — S의 행 수', 'n — rows of S'], kind: 'number', value: '2000', narrow: true },
      { key: 'B', label: ['B — 버퍼 페이지 수', 'B — buffer pages'], kind: 'number', value: '12', narrow: true },
      { key: 'C', label: ['C — 인덱스 한 번 찾는 비용', 'C — cost of one index probe'], kind: 'number', value: '3', narrow: true },
    ],
    presets: [
      { label: ['레슨의 예 (B 12)', 'Lesson example (B 12)'], values: { M: '400', m: '20000', N: '50', n: '2000', B: '12', C: '3' } },
      { label: ['버퍼를 52로', 'Buffer 52'], values: { M: '400', m: '20000', N: '50', n: '2000', B: '52', C: '3' } },
    ],
    code: () => JOIN_CODE,
    run: joinSim,
  },
];
