// 작은 텍스트 도구: HTML 이스케이프, SQL 하이라이트, 레슨 본문용 마크다운(축약판)
import { figureFromText } from './figures.js';

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const KW = new Set(
  ('select from where group by having order limit offset join inner left right full outer cross natural on using as and or not in is null ' +
    'between like ilike similar exists case when then else end distinct union all intersect except with recursive insert into values update set ' +
    'delete create table index unique primary key foreign references check default constraint alter add drop column view materialized refresh ' +
    'begin commit rollback savepoint release transaction isolation level read write committed uncommitted repeatable serializable explain analyze ' +
    'buffers costs verbose format over partition rows range groups preceding following unbounded current row filter within lateral returning ' +
    'conflict do nothing merge matched grant revoke to role user policy enable disable security for true false asc desc nulls first last if ' +
    'truncate vacuum cascade restrict temporary temp language function returns return show reset only concurrently include generated always ' +
    'identity window any some interval extension schema lock mode share exclusive nowait skip locked start work local session rollup cube ' +
    'grouping sets ordinality tablesample fetch next cluster reindex comment owner rename trigger procedure call declare cursor copy').split(' '),
);

/** SQL 문자열을 색 입힌 HTML로 바꿉니다. */
export function highlightSql(src) {
  const re = /(--[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|('(?:[^']|'')*'?)|("(?:[^"]|"")*"?)|(\$\$[\s\S]*?(?:\$\$|$))|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][A-Za-z0-9_]*)|(\s+)|([\s\S])/g;
  let out = '';
  let m;
  while ((m = re.exec(src))) {
    if (m[1]) out += `<span class="c">${esc(m[1])}</span>`;
    else if (m[2]) out += `<span class="s">${esc(m[2])}</span>`;
    else if (m[3]) out += esc(m[3]);
    else if (m[4]) out += `<span class="s">${esc(m[4])}</span>`;
    else if (m[5]) out += `<span class="n">${m[5]}</span>`;
    else if (m[6]) {
      const w = m[6];
      if (KW.has(w.toLowerCase())) out += `<span class="k">${esc(w)}</span>`;
      else if (src[re.lastIndex] === '(') out += `<span class="f">${esc(w)}</span>`;
      else out += esc(w);
    } else out += esc(m[7] ?? m[8]);
  }
  return out;
}

const PLAN_NODES =
  /\b(Seq Scan|Index Only Scan|Index Scan|Bitmap Heap Scan|Bitmap Index Scan|Hash Join|Hash Semi Join|Hash Anti Join|Hash Left Join|Hash Right Join|Hash Full Join|Nested Loop(?: Left Join| Semi Join| Anti Join)?|Merge Join|Merge Left Join|Sort|Incremental Sort|HashAggregate|GroupAggregate|Aggregate|WindowAgg|Limit|Materialize|Memoize|Hash|Append|Gather(?: Merge)?|Unique|Subquery Scan|CTE Scan|Function Scan|Values Scan|Result|Insert|Update|Delete|Merge|Recursive Union|SetOp|Group)\b/g;

/** EXPLAIN 출력 한 덩어리를 읽기 쉽게 꾸밉니다. */
export function highlightPlan(text) {
  return esc(text)
    .replace(PLAN_NODES, (m) => `<span class="pn ${/^Seq Scan/.test(m) ? 'pn-seq' : /Index/.test(m) ? 'pn-idx' : ''}">${m}</span>`)
    .replace(/(actual time=[\d.]+\.\.[\d.]+|Execution Time: [\d.]+ ms|Planning Time: [\d.]+ ms)/g, '<span class="pt">$1</span>')
    .replace(/(Rows Removed by [A-Za-z ]+: \d+)/g, '<span class="pw">$1</span>');
}

const INLINE_CODE = /\[\[(.+?)\]\](?!\])/g;

function inline(t) {
  const codes = [];
  t = t.replace(INLINE_CODE, (_, c) => {
    codes.push(c);
    return `\u0000${codes.length - 1}\u0000`;
  });
  t = esc(t)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/\[([^\]]+)\]\((#\/[^)\s]*)\)/g, '<a href="$2">$1</a>'); // 앱 안의 다른 화면으로 가는 링크
  return t.replace(/\u0000(\d+)\u0000/g, (_, n) => `<code>${esc(codes[n])}</code>`);
}

const SEP_ROW = /^\|[\s:|-]+\|?\s*$/;

function table(rows) {
  const split = (r) => {
    const codes = [];
    const p = r.replace(INLINE_CODE, (m) => {
      codes.push(m);
      return `\u0001${codes.length - 1}\u0001`;
    });
    return p
      .replace(/^\|/, '')
      .replace(/\|\s*$/, '')
      .split('|')
      .map((c) => c.trim().replace(/\u0001(\d+)\u0001/g, (_, n) => codes[n]));
  };
  const hasHead = rows.length > 1 && SEP_ROW.test(rows[1]);
  const body = rows.filter((r) => !SEP_ROW.test(r)).map(split);
  let h = '<div class="tbl-wrap"><table class="tbl">';
  body.forEach((cells, i) => {
    const tag = hasHead && i === 0 ? 'th' : 'td';
    if (hasHead && i === 0) h += '<thead>';
    if (hasHead && i === 1) h += '<tbody>';
    h += '<tr>' + cells.map((c) => `<${tag}>${inline(c)}</${tag}>`).join('') + '</tr>';
    if (hasHead && i === 0) h += '</thead>';
  });
  return h + (hasHead ? '</tbody>' : '') + '</table></div>';
}

const BLOCK_START = /^(~~~|#{2,4} |\||> ?|(\d+\.|-) )/;

/** 레슨 본문용 축약 마크다운 → HTML */
export function md(src) {
  const lines = String(src ?? '').replace(/^\n+/, '').replace(/\s+$/, '').split('\n');
  let html = '';
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (/^~~~/.test(line)) {
      const lang = line.slice(3).trim();
      const buf = [];
      i++;
      while (i < lines.length && !/^~~~\s*$/.test(lines[i])) buf.push(lines[i++]);
      i++;
      const code = buf.join('\n');
      if (lang === 'fig') { html += figureFromText(code); continue; } // 그림 명세(JSON) → SVG
      html += `<pre class="code"><code>${lang === 'sql' ? highlightSql(code) : esc(code)}</code></pre>`;
      continue;
    }
    if (/^#{2,4} /.test(line)) {
      const lv = line.match(/^#+/)[0].length;
      html += `<h${lv}>${inline(line.slice(lv + 1))}</h${lv}>`;
      i++;
      continue;
    }
    if (/^\|/.test(line)) {
      const rows = [];
      while (i < lines.length && /^\|/.test(lines[i])) rows.push(lines[i++]);
      html += table(rows);
      continue;
    }
    if (/^>/.test(line)) {
      const buf = [];
      while (i < lines.length && /^>/.test(lines[i])) buf.push(lines[i++].replace(/^> ?/, ''));
      html += `<div class="callout">${inline(buf.join(' '))}</div>`;
      continue;
    }
    if (/^(\d+\.|-) /.test(line)) {
      const ordered = /^\d+\./.test(line);
      const items = [];
      const re = ordered ? /^\d+\. / : /^- /;
      while (i < lines.length && (re.test(lines[i]) || (/^ {2,}\S/.test(lines[i]) && items.length))) {
        if (re.test(lines[i])) items.push(lines[i].replace(re, ''));
        else items[items.length - 1] += '\n' + lines[i].trim();
        i++;
      }
      const tag = ordered ? 'ol' : 'ul';
      html += `<${tag}>${items.map((x) => `<li>${inline(x).replace(/\n/g, '<br>')}</li>`).join('')}</${tag}>`;
      continue;
    }
    if (!line.trim()) {
      i++;
      continue;
    }
    const buf = [];
    while (i < lines.length && lines[i].trim() && !BLOCK_START.test(lines[i])) buf.push(lines[i++]);
    if (!buf.length) buf.push(lines[i++]);
    html += `<p>${inline(buf.join('\n')).replace(/\n/g, '<br>')}</p>`;
  }
  return html;
}

/** 한 줄짜리 문구에 인라인 표기만 적용 */
export const mdInline = (s) => inline(String(s ?? ''));

/** 따라하기 단계 완료 판정용: 공백·대소문자·세미콜론 차이를 무시한 비교 키 */
export function sqlKey(s) {
  return String(s ?? '')
    .replace(/--[^\n]*/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/\s*([(),;=<>+\-*/|:])\s*/g, '$1')
    .replace(/;+\s*$/, '')
    .trim();
}
