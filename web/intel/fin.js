/* القوائم المالية في DAM Intelligence — منقولة من البوابة الاستثمارية.
 * المصادر: السجلات اليدوية (intel/fin_is)، والموازنات المعتمدة من منصة الإستراتيجية (st_budget, st_plines)،
 * والفعلي الشهري من أودو (intel/kpi) لمن رُبط. محمية برمز الملكية (own-lock.js).
 */
(function () {
'use strict';
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nz = v => v === null || v === undefined || v === '' || isNaN(+v) ? null : +v;
const fm = (v, d = 1) => v == null ? '—' : (v < 0 ? '(' : '') + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) + (v < 0 ? ')' : '');
const pct = (a, b) => a == null || !b ? '—' : (a / b * 100).toFixed(1) + '%';
const toast = t => { const e = $('#toast'); e.textContent = t; e.style.display = 'block'; clearTimeout(toast.h); toast.h = setTimeout(() => e.style.display = 'none', 3200) };

/* المجموعات وفق الهيكل المعتمد: دام الشركة الأم وتحتها القطاعات */
const GROUPS = [
  ['dam', 'دام القابضة والكيانات التابعة لها مباشرة', ['dam', 'law']],
  ['rasf', 'رصف للاستثمار وشركاتها', ['rasf', 'shatbah', 'manazel', 'safa', 'rasfadv', 'rasfb', 'maaqed']],
  ['unwan', 'عنوان الضيافة', ['unwan']],
  ['arabat', 'العربات الفاخرة وشركاتها', ['arabat', 'casa', 'swapcar', 'baddelha', 'velox', 'mawlha']],
  ['markh', 'مرخ', ['markh', 'matera_cafe']]];
const ALIAS = { haneeth: 'markh' };
const ORDER = GROUPS.flatMap(g => g[2]);
const GROUP_OF = Object.fromEntries(GROUPS.flatMap(([g, , L]) => L.map(e => [e, g])));
let NAMES = {};
const nm = e => NAMES[e] || e;
const KIND = { A: ['فعلي', 'pA'], B: ['موازنة', 'pB'], T: ['مستهدف', 'pT'] };
const LINES = [['rev', 'الإيرادات', 1], ['cost', 'تكلفة الإيرادات', -1], ['sell', 'المصاريف البيعية والتسويقية', -1], ['ga', 'المصاريف العمومية والإدارية', -1], ['oth', 'مخصصات وبنود تشغيلية أخرى', 1], ['sub', 'حصة من أرباح الشركات التابعة والزميلة', 1], ['fin', 'تكاليف التمويل', -1], ['inv', 'الدخل من الاستثمارات وتقييم الأصول', 1], ['other', 'إيرادات أخرى', 1], ['zakat', 'الزكاة', -1]];

let ST = [], IV = [], KP = [], R = [], YEAR = null, ready = false, loading = null, OWNER = false, EDIT = null, ME = null;

function compute(r) {
  const g = k => nz(r[k]);
  const rev = g('rev'), cost = g('cost');
  const gp = rev != null && cost != null ? rev - cost : g('gp');
  const exp = [cost, g('sell'), g('ga'), g('fin'), g('zakat')].reduce((s, x) => x == null ? s : (s || 0) + x, null);
  let net = g('net');
  if (net == null && gp != null) net = gp - (g('sell') || 0) - (g('ga') || 0) + (g('oth') || 0) + (g('sub') || 0) - (g('fin') || 0) + (g('inv') || 0) + (g('other') || 0) - (g('zakat') || 0);
  return Object.assign(r, { _rev: rev, _cost: cost, _gp: gp, _exp: exp, _net: net });
}
async function load() {
  const sb = window.__sb;
  const [a, b, c, d] = await Promise.all([
    sb.from('docs').select('portal,collection,id,data').in('portal', ['rasf', 'arabat']).in('collection', ['st_budget', 'st_plines']),
    sb.from('docs').select('id,data,updated_at').eq('portal', 'intel').eq('collection', 'fin_is'),
    sb.from('docs').select('data').eq('portal', 'intel').eq('collection', 'kpi'),
    sb.from('docs').select('id,data').eq('portal', 'intel').eq('collection', 'entities')]);
  if (b.error || c.error) throw (b.error || c.error);
  ST = a.error ? [] : (a.data || []);
  IV = (b.data || []).map(x => Object.assign({ id: x.id, __u: x.updated_at }, x.data || {}));
  KP = (c.data || []).map(x => x.data || {});
  NAMES = Object.fromEntries((d.data || []).map(x => [x.id, (x.data || {}).name]));
  build(); ready = true;
}
function build() {
  const M = {};
  ST.filter(x => x.collection === 'st_budget').forEach(x => {
    const d = x.data || {}; const y = +d.year; if (!y) return;
    const ent = /-sht-/.test(x.id) ? 'shatbah' : x.portal; const k = ent + '-' + y + '-B';
    const r = M[k] = M[k] || { ent, year: y, kind: 'B', src: 'منصة الإستراتيجية (الموازنة المعتمدة)', q: {}, revBreak: [] };
    const t = d.type; const A = (d.a || []).map(nz), X = (d.x || []).map(nz);
    const sa = A.some(v => v != null) ? A.reduce((s, v) => s + (v || 0), 0) : null;
    if (sa != null) r[t] = (nz(r[t]) || 0) + sa;
    r.q[t] = r.q[t] || { a: [null, null, null, null], x: [null, null, null, null] };
    for (let i = 0; i < 4; i++) { if (A[i] != null) r.q[t].a[i] = (r.q[t].a[i] || 0) + A[i]; if (X[i] != null) r.q[t].x[i] = (r.q[t].x[i] || 0) + X[i] }
  });
  ST.filter(x => x.collection === 'st_plines').forEach(x => { const d = x.data || {}; const y = +d.year; const k = x.portal + '-' + y + '-B'; if (!M[k]) return; M[k].revBreak.push({ n: d.name, v: nz(d.revA), c: nz(d.costA), o: d.order || 0 }) });
  Object.values(M).forEach(r => r.revBreak.sort((a, b) => a.o - b.o));
  // الفعلي من أودو: تجميع سنوي (بالمليون) لكل كيان مربوط
  const O = {};
  KP.forEach(k => {
    if (!k.entity || !k.period) return; const y = +k.period.slice(0, 4); const key = k.entity + '-' + y + '-A';
    const r = O[key] = O[key] || { ent: k.entity, year: y, kind: 'A', src: 'أودو (آلي)', odoo: true, rev: 0, cost: 0, ga: 0, months: new Set() };
    r.rev += (k.rev || 0) / 1e6; r.cost += (k.cogs || 0) / 1e6; r.ga += (k.opex || 0) / 1e6; if (k.rev || k.cogs || k.opex) r.months.add(k.period);
  });
  Object.values(O).forEach(r => { if (!r.months.size) return; r.src = 'أودو (آلي) · ' + r.months.size + ' شهراً'; delete r.months; M[r.ent + '-' + r.year + '-A'] = r });
  // السجل اليدوي (مثل القوائم المدققة) يتقدّم على غيره لنفس الكيان والسنة والنوع
  IV.forEach(v => { const ent = ALIAS[v.ent] || v.ent; M[ent + '-' + v.year + '-' + v.kind] = Object.assign({}, v, { ent, manual: true }) });
  R = Object.values(M).filter(r => GROUP_OF[r.ent]).map(compute).sort((a, b) => ORDER.indexOf(a.ent) - ORDER.indexOf(b.ent));
  const ys = years(); if (!YEAR || !ys.includes(YEAR)) YEAR = ys.includes(new Date().getFullYear()) ? new Date().getFullYear() : ys[ys.length - 1];
}
const years = () => [...new Set(R.map(r => r.year))].sort();
function pick(ent, y) { const L = R.filter(r => r.ent === ent && r.year === y); return L.find(r => r.kind === 'A') || L.find(r => r.kind === 'B') || L.find(r => r.kind === 'T') || null }
function groupTot(g, y) {
  const L = GROUPS.find(x => x[0] === g)[2].map(e => pick(e, y)).filter(r => r && !r.inParent);
  const sum = k => L.some(r => r[k] != null) ? L.reduce((s, r) => s + (r[k] || 0), 0) : null;
  return { n: L.length, rev: sum('_rev'), exp: sum('_exp'), net: sum('_net'), kinds: [...new Set(L.map(r => r.kind))], part: L.filter(r => r._net != null && r._rev == null).map(r => nm(r.ent)) }
}

/* ---- العرض ---- */
const SUB = [['sum', 'الملخص'], ['trend', 'عبر السنوات'], ['rev', 'الإيرادات'], ['exp', 'المصروفات'], ['q', 'الأداء الربعي'], ['entry', 'إدخال البيانات']];
const sub = () => { const h = location.hash.slice(1); const s = h.startsWith('fin-') ? h.slice(4) : 'sum'; return SUB.some(t => t[0] === s) ? s : 'sum' };
const kindPill = r => r ? `<span class="pill ${KIND[r.kind][1]}">${KIND[r.kind][0]}</span>` : '<span class="pill pX">غير متوفر</span>';
const yearChips = () => `<div class="chips" role="group" aria-label="السنة">${years().map(y => `<button type="button" class="chip" data-fy="${y}" aria-pressed="${y === YEAR}">${y}</button>`).join('')}</div>`;
const nc = v => `<td class="n${v != null && v < 0 ? ' neg' : ''}">${fm(v)}</td>`;
const ents = g => GROUPS.find(x => x[0] === g)[2];

function vSum() {
  const y = YEAR; const T = GROUPS.map(([g]) => groupTot(g, y));
  const s = k => T.some(t => t[k] != null) ? T.reduce((a, t) => a + (t[k] || 0), 0) : null;
  const rev = s('rev'), exp = s('exp'), net = s('net'); const part = T.flatMap(t => t.part); const star = part.length ? '<sup>*</sup>' : ''; const mg = (n, r, p) => p ? '—' : pct(n, r);
  const rows = GROUPS.map(([g, gn], i) => {
    const t = T[i];
    const er = ents(g).map(e => { const r = pick(e, y); if (!r) return ''; return `<tr class="${r.inParent ? 'sub' : ''}"><td>${esc(nm(e))}${r.inParent ? ' <span class="st">(ضمن نتائج الشركة الأم)</span>' : ''}</td><td>${kindPill(r)}</td>${nc(r._rev)}${nc(r._exp)}${nc(r._net)}<td class="n">${pct(r._net, r._rev)}</td><td class="st">${esc(r.src || '')}</td></tr>` }).join('');
    return `<tr class="grp"><td>${esc(gn)}${t.part.length ? '<sup>*</sup>' : ''}</td><td>${t.kinds.map(k => kindPill({ kind: k })).join(' ') || kindPill(null)}</td>${nc(t.rev)}${nc(t.exp)}${nc(t.net)}<td class="n">${mg(t.net, t.rev, t.part.length)}</td><td></td></tr>${er || `<tr><td colspan="7" class="st">لا بيانات لعام ${y} بعد.${OWNER ? ' <a href="#fin-entry">إدخال</a>' : ''}</td></tr>`}`
  }).join('');
  const KS = new Set(T.flatMap(t => t.kinds)); const mixed = KS.has('A') && KS.size > 1 ? 'المجاميع تجمع أرقاماً فعلية وأرقام موازنة أو مستهدفات لعام واحد، لأن بعض الشركات ليس لها فعلي بعد. اقرأ نوع كل رقم في الجدول.' : KS.has('B') && KS.has('T') ? 'المجاميع تجمع أرقام موازنات معتمدة ومستهدفات تقديرية. اقرأ نوع كل رقم في الجدول.' : '';
  return `<section class="card"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><h2 style="margin:0">ملخص عام ${y}</h2>${yearChips()}</div>
 <div class="grid g4" style="margin-top:14px"><div class="tile"><div class="l">الإيرادات</div><div class="v">${fm(rev)}${star} <small>مليون</small></div></div><div class="tile"><div class="l">المصروفات</div><div class="v">${fm(exp)}${star} <small>مليون</small></div></div><div class="tile"><div class="l">صافي الربح</div><div class="v${net < 0 ? ' neg' : ''}">${fm(net)} <small>مليون</small></div></div><div class="tile"><div class="l">هامش صافي الربح</div><div class="v">${mg(net, rev, part.length)}</div></div></div>
 ${mixed ? `<p class="warnbox" style="margin-top:12px">${mixed}</p>` : ''}${part.length ? `<p class="warnbox" style="margin-top:8px">* الإيرادات والمصروفات غير مكتملة: لم تُدخل إيرادات ${esc(part.join(' و'))} وتكلفتها لهذا العام، والمتوفر صافي ربحها فقط، فلا يُحسب الهامش.</p>` : ''}
 <p class="st" style="margin:10px 0 0">المصروفات = تكلفة الإيرادات والمصاريف البيعية والعمومية والتمويل والزكاة. الشركات المعلَّمة «ضمن نتائج الشركة الأم» تظهر للاطلاع ولا تُجمع مرتين. المصدر بجانب كل رقم: سجل يدوي، أو موازنة معتمدة، أو أودو.</p></section>
 <section class="card"><h2>حسب القطاع والشركة</h2><div class="scroll"><table><thead><tr><th>الشركة</th><th>النوع</th><th class="n">الإيرادات</th><th class="n">المصروفات</th><th class="n">صافي الربح</th><th class="n">الهامش</th><th>المصدر</th></tr></thead><tbody>${rows}<tr class="tot"><td>إجمالي المجموعة${star}</td><td></td>${nc(rev)}${nc(exp)}${nc(net)}<td class="n">${mg(net, rev, part.length)}</td><td></td></tr></tbody></table></div></section>
 ${vMult('_net', 'صافي الربح عبر السنوات')}`
}
function vMult(k, title) {
  const ys = years();
  const card = ([g, gn]) => {
    const V = ys.map(y => { const t = groupTot(g, y); const ks = t.kinds; return { y, v: k === '_net' ? t.net : t.rev, b: ks.length && !ks.includes('A') } });
    const mx = Math.max(1, ...V.map(x => Math.abs(x.v || 0)));
    return `<div class="tile"><b>${esc(gn)}</b><div class="vbf" role="img" aria-label="${esc(title)} ${esc(gn)}">${V.map(x => `<div class="c" title="${x.y}: ${fm(x.v)} مليون${x.b ? ' (موازنة)' : ''}"><span class="t">${x.v == null ? '' : fm(x.v)}</span><div class="k${x.b ? ' b' : ''}${x.v < 0 ? ' neg' : ''}" style="height:${x.v == null ? 0 : Math.max(2, Math.abs(x.v) / mx * 110)}px"></div></div>`).join('')}</div><div class="vxf">${V.map(x => `<span>${x.y}</span>`).join('')}</div></div>`
  };
  return `<section class="card"><h2>${title}</h2><div class="mult">${GROUPS.map(card).join('')}</div><div class="leg"><span><i style="background:var(--bark)"></i>فعلي</span><span><i style="background:repeating-linear-gradient(135deg,#9B6F4C 0 4px,#d6bfa9 4px 7px)"></i>موازنة أو مستهدف</span><span>كل قطاع بمقياسه، فقارن الاتجاه داخل البطاقة لا الأطوال بين البطاقات.</span></div></section>`
}
function vTrend() {
  const ys = years();
  const tb = (k, title) => `<section class="card"><h2>${title}</h2><div class="scroll"><table><thead><tr><th>الشركة</th>${ys.map(y => `<th class="n">${y}</th>`).join('')}</tr></thead><tbody>${GROUPS.map(([g, gn]) => `<tr class="grp"><td>${esc(gn)}</td>${ys.map(y => { const t = groupTot(g, y); return nc(k === '_net' ? t.net : k === '_rev' ? t.rev : t.exp) }).join('')}</tr>${ents(g).filter(e => ys.some(y => pick(e, y))).map(e => `<tr class="${ys.some(y => (pick(e, y) || {}).inParent) ? 'sub' : ''}"><td>${esc(nm(e))}</td>${ys.map(y => { const r = pick(e, y); return r ? `<td class="n${r[k] < 0 ? ' neg' : ''}">${fm(r[k])} <span class="pill ${KIND[r.kind][1]}" style="font-size:10.5px">${KIND[r.kind][0]}</span></td>` : '<td class="n st">—</td>' }).join('')}</tr>`).join('')}`).join('')}</tbody></table></div></section>`;
  return tb('_rev', 'الإيرادات عبر السنوات') + tb('_exp', 'المصروفات عبر السنوات') + tb('_net', 'صافي الربح عبر السنوات') + vMult('_rev', 'الإيرادات عبر السنوات')
}
function hbars(L) { const mx = Math.max(1, ...L.map(x => Math.abs(x.v || 0))); return `<div class="bars">${L.map(x => `<div class="bar"><span>${esc(x.n)}</span><span class="tr"><span class="fl${x.v < 0 ? ' neg' : ''}" style="width:${Math.abs(x.v || 0) / mx * 100}%"></span></span><span class="vv">${fm(x.v)}</span></div>`).join('')}</div>` }
function vRev() {
  const y = YEAR; const L = ORDER.map(e => pick(e, y)).filter(Boolean);
  return `<section class="card"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><h2 style="margin:0">مصادر الإيرادات ${y}</h2>${yearChips()}</div></section>` +
    (L.length ? L.map(r => { const B = (r.revBreak || []).filter(x => x.v != null); return `<section class="card"><h3>${esc(nm(r.ent))} ${kindPill(r)} <span class="st">إجمالي الإيرادات ${fm(r._rev)} مليون</span></h3>${B.length ? `${hbars(B.map(x => ({ n: x.n, v: x.v })))}<div class="scroll" style="margin-top:10px"><table><thead><tr><th>المصدر</th><th class="n">الإيراد</th>${B.some(x => x.c != null) ? '<th class="n">التكلفة</th><th class="n">مجمل الربح</th><th class="n">الهامش</th>' : ''}<th class="n">من الإجمالي</th></tr></thead><tbody>${B.map(x => `<tr><td>${esc(x.n)}</td>${nc(x.v)}${B.some(z => z.c != null) ? nc(x.c) + nc(x.c != null ? x.v - x.c : null) + `<td class="n">${x.c != null ? pct(x.v - x.c, x.v) : '—'}</td>` : ''}<td class="n">${pct(x.v, r._rev)}</td></tr>`).join('')}</tbody></table></div>` : `<p class="st">${r._rev == null ? 'الإيرادات لم تُدخل بعد' + (r._gp != null ? `، والمتوفر مجمل الربح ${fm(r._gp)} مليون.` : '.') : 'لا تفصيل لمصادر الإيرادات.'}</p>`}</section>` }).join('') : '<section class="card"><p class="st">لا بيانات لهذه السنة.</p></section>')
}
function vExp() {
  const y = YEAR; const L = ORDER.map(e => pick(e, y)).filter(Boolean);
  const T = [['cost', 'تكلفة الإيرادات'], ['sell', 'المصاريف البيعية والتسويقية'], ['ga', 'المصاريف العمومية والإدارية'], ['fin', 'تكاليف التمويل'], ['zakat', 'الزكاة']];
  const all = T.map(([k, n]) => ({ n, v: L.filter(r => !r.inParent).reduce((s, r) => s + (nz(r[k]) || 0), 0) }));
  return `<section class="card"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><h2 style="margin:0">المصروفات ${y}</h2>${yearChips()}</div><h3 style="margin-top:14px">المجموعة حسب النوع</h3>${hbars(all)}</section>
 <section class="card"><h2>حسب الشركة</h2><div class="scroll"><table><thead><tr><th>الشركة</th><th>النوع</th>${T.map(t => `<th class="n">${t[1]}</th>`).join('')}<th class="n">الإجمالي</th><th class="n">من الإيرادات</th></tr></thead><tbody>${L.map(r => `<tr class="${r.inParent ? 'sub' : ''}"><td>${esc(nm(r.ent))}</td><td>${kindPill(r)}</td>${T.map(([k]) => nc(nz(r[k]))).join('')}${nc(r._exp)}<td class="n">${pct(r._exp, r._rev)}</td></tr>`).join('')}</tbody></table></div><p class="st">في أرقام أودو تُحسب كل المصاريف التشغيلية ضمن «العمومية والإدارية» حتى تُفصَّل الحسابات.</p></section>` +
    L.filter(r => (r.costBreak || []).length).map(r => `<section class="card"><h3>تفصيل تكلفة الإيرادات · ${esc(nm(r.ent))} ${kindPill(r)}</h3>${hbars(r.costBreak)}</section>`).join('') +
    L.filter(r => (r.subBreak || []).length).map(r => `<section class="card"><h3>أرباح الشركات التابعة والزميلة · ${esc(nm(r.ent))}</h3>${hbars(r.subBreak)}</section>`).join('')
}
function vQ() {
  const L = R.filter(r => r.q && Object.keys(r.q).length).sort((a, b) => b.year - a.year || 0);
  const QN = ['الربع الأول', 'الربع الثاني', 'الربع الثالث', 'الربع الرابع'];
  return `<section class="card"><h2>الأداء الربعي: الموازنة مقابل الفعلي</h2><p class="st">الموازنة من منصة الإستراتيجية. الفعلي تدخله الإدارة المالية في جدول الموازنة بالمنصة، ويظهر هنا تلقائياً.</p></section>` +
    (L.length ? L.map(r => {
      const ks = LINES.filter(([k]) => r.q[k]).concat(r.q.gp ? [['gp', 'مجمل الربح', 1]] : []);
      return `<section class="card"><h3>${esc(nm(r.ent))} · ${r.year} ${kindPill(r)}</h3><div class="scroll"><table><thead><tr><th>البند</th>${QN.map(q => `<th class="n">${q}<div class="st">موازنة / فعلي</div></th>`).join('')}<th class="n">السنة</th></tr></thead><tbody>${ks.map(([k, n]) => { const q = r.q[k]; const sa = q.a.some(v => v != null) ? q.a.reduce((s, v) => s + (v || 0), 0) : null, sx = q.x.some(v => v != null) ? q.x.reduce((s, v) => s + (v || 0), 0) : null; return `<tr><td>${esc(n)}</td>${q.a.map((v, i) => `<td class="n">${fm(v)} / ${q.x[i] == null ? '<span class="st">—</span>' : fm(q.x[i])}</td>`).join('')}<td class="n"><b>${fm(sa)}</b> / ${sx == null ? '<span class="st">—</span>' : fm(sx)}</td></tr>` }).join('')}</tbody></table></div></section>`
    }).join('') : '<section class="card"><p class="st">لا موازنات ربعية بعد.</p></section>')
}
function vEntry() {
  if (!OWNER) return '<section class="card"><p>الإدخال للمالك فقط.</p></section>';
  const r = EDIT || { ent: 'dam', year: new Date().getFullYear(), kind: 'A' };
  const opt = (L, v) => L.map(([k, n]) => `<option value="${k}" ${String(k) === String(v) ? 'selected' : ''}>${esc(n)}</option>`).join('');
  const yrs = []; for (let y = 2022; y <= 2030; y++) yrs.push([y, y]);
  const brk = (key, title) => `<label class="f" style="grid-column:1/-1"><span>${title} (سطر لكل بند: الاسم ثم المبلغ، مثل «مبيعات الوحدات 149.59»)</span><textarea name="${key}" rows="3">${esc((r[key] || []).map(x => x.n + ' ' + x.v).join('\n'))}</textarea></label>`;
  const M = IV.slice().sort((a, b) => b.year - a.year || String(a.ent).localeCompare(b.ent));
  return `<section class="card"><h2>${EDIT ? 'تعديل سجل' : 'إدخال قائمة دخل'}</h2><p class="st">للأرقام المدققة، وللشركات غير المربوطة بأودو بعد، وللمستهدفات. المبالغ بالمليون ريال، والمصروفات تُكتب موجبة. اترك أي بند فارغاً إن لم يتوفر. السجل اليدوي يتقدّم على أرقام أودو والموازنة لنفس الشركة والسنة والنوع.</p>
 <form id="fin-ef" class="grid g4" style="margin-top:10px">
 <label class="f"><span>الشركة</span><select name="ent">${GROUPS.map(([g, gn, L]) => `<optgroup label="${esc(gn)}">${opt(L.map(e => [e, nm(e)]), r.ent)}</optgroup>`).join('')}</select></label>
 <label class="f"><span>السنة</span><select name="year">${opt(yrs, r.year)}</select></label>
 <label class="f"><span>النوع</span><select name="kind">${opt([['A', 'فعلي'], ['B', 'موازنة'], ['T', 'مستهدف']], r.kind)}</select></label>
 <label class="f"><span>المصدر</span><input name="src" value="${esc(r.src || '')}" placeholder="مثل: القوائم المدققة 2025"></label>
 ${LINES.map(([k, n]) => `<label class="f"><span>${n}${k === 'oth' || k === 'sub' ? ' (بإشارتها)' : ''}</span><input name="${k}" inputmode="decimal" dir="ltr" value="${r[k] ?? ''}"></label>`).join('')}
 <label class="f"><span>صافي الربح المُعلن (اختياري)</span><input name="net" inputmode="decimal" dir="ltr" value="${r.net ?? ''}"></label>
 <label class="f" style="align-self:end;flex-direction:row;display:flex;gap:6px;align-items:center"><input type="checkbox" name="inParent" ${r.inParent ? 'checked' : ''} style="width:auto">نتائجها ضمن الشركة الأم (لا تُجمع)</label>
 ${brk('revBreak', 'تفصيل الإيرادات')}${brk('costBreak', 'تفصيل تكلفة الإيرادات')}
 <label class="f" style="grid-column:1/-1"><span>ملاحظة</span><input name="note" value="${esc(r.note || '')}"></label>
 <div style="grid-column:1/-1;display:flex;gap:8px;flex-wrap:wrap"><button class="btn" type="submit">حفظ</button>${EDIT ? '<button class="btn ghost" type="button" data-fcancel>إلغاء التعديل</button>' : ''}</div></form></section>
 <section class="card"><h2>السجلات المُدخلة (${M.length})</h2>${M.length ? `<div class="scroll"><table><thead><tr><th>الشركة</th><th>السنة</th><th>النوع</th><th class="n">الإيرادات</th><th class="n">صافي الربح</th><th>المصدر</th><th></th></tr></thead><tbody>${M.map(v => { const c = compute(Object.assign({}, v)); return `<tr><td>${esc(nm(ALIAS[v.ent] || v.ent))}</td><td>${v.year}</td><td>${kindPill(v)}</td>${nc(c._rev)}${nc(c._net)}<td class="st">${esc(v.src || '')}</td><td><button class="btn ghost sm" type="button" data-fedit="${esc(v.id)}">تعديل</button></td></tr>` }).join('')}</tbody></table></div>` : '<p class="st">لا سجلات.</p>'}
 <p class="st" style="margin-top:8px">سجلات الموازنة القادمة من منصة الإستراتيجية تُعدَّل هناك، وأرقام أودو تُصحَّح في أودو.</p></section>`
}
function parseBrk(t) { return String(t || '').split('\n').map(s => s.trim()).filter(Boolean).map(s => { const m = s.match(/^(.*?)[\s:،,]+(-?[\d.,]+)$/); return m ? { n: m[1].trim(), v: +m[2].replace(/,/g, '') } : null }).filter(x => x && x.n && !isNaN(x.v)) }

function html() {
  const s = sub();
  const nav = `<nav class="subtabs">${SUB.filter(t => t[0] !== 'entry' || OWNER).map(([k, n]) => `<a href="#fin-${k}"${k === s ? ' aria-current="page"' : ''}>${n}</a>`).join('')}</nav>`;
  return window.OWN.bar() + nav + (s === 'trend' ? vTrend() : s === 'rev' ? vRev() : s === 'exp' ? vExp() : s === 'q' ? vQ() : s === 'entry' ? vEntry() : vSum());
}
async function render(owner) {
  OWNER = owner;
  const v = $('#view');
  if (!window.OWN || !window.OWN.ok()) { v.innerHTML = window.OWN.box('القوائم المالية'); return }
  if (!ready) {
    v.innerHTML = '<p class="st">جارٍ تحميل القوائم المالية…</p>';
    try { await (loading = loading || load()) } catch (e) { loading = null; v.innerHTML = '<section class="card"><p>تعذّر تحميل البيانات: ' + esc(e.message || e) + '</p></section>'; return }
  }
  if (location.hash.slice(1).startsWith('fin')) v.innerHTML = html();
}
async function reload() { ready = false; loading = null; await render(OWNER) }

document.addEventListener('click', e => {
  const t = e.target;
  const y = t.closest('[data-fy]'); if (y) { YEAR = +y.dataset.fy; $('#view').innerHTML = html(); return }
  const ed = t.closest('[data-fedit]'); if (ed) { EDIT = Object.assign({}, IV.find(v => v.id === ed.dataset.fedit)); $('#view').innerHTML = html(); window.scrollTo(0, 0); return }
  if (t.closest('[data-fcancel]')) { EDIT = null; $('#view').innerHTML = html() }
});
document.addEventListener('submit', async e => {
  if (e.target.id !== 'fin-ef') return; e.preventDefault();
  const f = new FormData(e.target); const b = e.target.querySelector('[type=submit]');
  if (!ME) { try { ME = (await window.__sb.auth.getUser()).data.user } catch (_) { } }
  const d = { ent: f.get('ent'), year: +f.get('year'), kind: f.get('kind'), src: String(f.get('src') || '').trim(), note: String(f.get('note') || '').trim(), inParent: !!f.get('inParent'), revBreak: parseBrk(f.get('revBreak')), costBreak: parseBrk(f.get('costBreak')), at: new Date().toISOString(), by: ME && ME.id };
  LINES.forEach(([k]) => { const v = nz(String(f.get(k) || '').replace(/,/g, '')); if (v != null) d[k] = v }); const nv = nz(String(f.get('net') || '').replace(/,/g, '')); if (nv != null) d.net = nv;
  if (EDIT && EDIT.subBreak) d.subBreak = EDIT.subBreak;
  const id = d.ent + '-' + d.year + '-' + d.kind; b.disabled = true;
  const r = await window.__sb.from('docs').upsert({ portal: 'intel', collection: 'fin_is', id, data: d });
  b.disabled = false; if (r.error) { toast('تعذّر الحفظ: ' + r.error.message); return }
  toast(EDIT && EDIT.id && EDIT.id !== id ? 'حُفظ سجل جديد باسم مختلف، والسجل السابق باقٍ.' : 'حُفظ');
  EDIT = null; location.hash = '#fin-entry'; await reload();
});

window.FIN = { render, reload };
})();
