/* واجهة البوابة الرئيسية: التطلع والرسالة، ومؤشرات الأداء، والإعلانات، والمتصلون الآن، واختصارات العمل.
 * يُحمَّل في الصفحة الرئيسية لكل بوابة (رصف، دام، العربات) بعد supabase-adapter.js.
 * البيانات في جدول docs: hm_settings/main (التطلع والرسالة والقيم) و hm_ann (الإعلانات)،
 * والكتابة فيهما للمالك والمشرف فقط (قاعدة coll_admin_write في قاعدة البيانات).
 */
(function () {
  'use strict';
  var P = window.SB_PORTAL;
  var CONF = {
    rasf: {
      kpi: 'strat/index.html#kpis', tasks: 'tasks/index.html', gov: 'gov/index.html', vSt: true,
      d: {
        vision: 'جاهزية كاملة للإدراج في السوق الرئيسية بنهاية 2028 بتقييم لا يقل عن 1.5 مليار ريال',
        mission: 'نطوّر منتجات عقارية فريدة ومبتكرة لقطاعات عقارية مختلفة، تسهم في تحسين جودة الحياة وتشكّل بيئات مميزة للعيش والعمل.',
        values: ['الابتكار', 'الموثوقية', 'التميز', 'الكفاءة'],
        src: 'التطلع من الخطة الاستراتيجية المعتمدة، والرسالة والقيم من وثيقة التوجه الاستراتيجي.'
      }
    },
    arabat: {
      kpi: 'strat/index.html#kpis', tasks: 'tasks/index.html', gov: 'gov/index.html',
      d: {
        vision: 'أن تكون المنصة السعودية الرائدة لتوزيع السيارات الصينية المتميزة وتقديم خدماتها المتكاملة.',
        mission: 'نقنع العلامات الصينية بالاستثمار المباشر في السعودية، ونوزعها حصرياً أو غير حصري في الرياض، ونحيط كل سيارة بالتمويل والاستبدال والحماية وما بعد البيع.',
        values: [],
        src: 'من الخطة الاستراتيجية 2027–2029.'
      }
    },
    dam: {
      kpi: null, tasks: 'tasks/index.html', gov: 'gov/index.html',
      d: {
        vision: 'مجموعة استثمارية متكاملة رائدة، تصنع أثراً مستداماً عبر محفظة متنوعة من الشركات.',
        mission: 'ندير محفظة متنوعة من الاستثمارات والشركات التابعة بكفاءة تشغيلية عالية ومعايير جودة شاملة، ونبني شراكات استراتيجية طويلة الأمد تعزز الملاءة المالية وتحقق نمواً مستداماً.',
        values: ['التميّز', 'الابتكار', 'الاستدامة', 'الجودة'],
        src: 'صياغة مقترحة من دليل الهوية («دام، أثر مستدام»)، بانتظار الاعتماد.', draft: true
      }
    }
  }[P];
  if (!CONF) return;
  var PNAME = { rasf: 'رصف', dam: 'دام', arabat: 'العربات' };
  var LEVEL = { info: ['عام', 'blue'], imp: ['مهم', 'warn'], urg: ['عاجل', 'bad'] };
  var S = { set: null, stVision: '', ann: [], kpis: [], tasks: [], meet: [], today: null, online: window.__ONLINE || [], me: null, role: null, ready: false };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var MON = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  var DOW = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  var pad = function (n) { return String(n).padStart(2, '0'); };
  var iso = function (d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  var fd = function (s) { if (!s) return '—'; var p = String(s).slice(0, 10).split('-'); return p.length === 3 ? (+p[2]) + ' ' + MON[+p[1] - 1] + ' ' + p[0] : esc(s); };
  var ago = function (s) { var m = Math.round((Date.now() - Date.parse(s)) / 60000); if (!(m >= 0)) return ''; if (m < 1) return 'الآن'; if (m < 60) return 'قبل ' + m + ' د'; var h = Math.round(m / 60); if (h < 24) return 'قبل ' + h + ' س'; return fd(s); };
  var canAdmin = function () { return S.role === 'owner' || S.role === 'admin'; };
  var seenKey = 'hub-seen-' + P;
  var seen = function () { try { return localStorage.getItem(seenKey) || ''; } catch (_) { return ''; } };
  var markSeen = function () { try { localStorage.setItem(seenKey, new Date().toISOString()); } catch (_) {} };
  var activeAnn = function () { var t = iso(new Date()); return S.ann.filter(function (a) { return !a.archived && (!a.until || a.until >= t); }); };
  var unread = function () { var s = seen(); return activeAnn().filter(function (a) { return (a.at || '') > s && a.uid !== S.me; }).length; };
  var V = function () {
    var d = CONF.d, s = S.set || {};
    return {
      vision: s.vision || (CONF.vSt && S.stVision) || d.vision,
      mission: s.mission || d.mission,
      values: Array.isArray(s.values) ? s.values : d.values,
      src: s.vision ? ('آخر تحديث ' + fd(s.at) + (s.byName ? ' · ' + s.byName : '')) : d.src,
      draft: !s.vision && !!d.draft
    };
  };

  /* ---------- البيانات ---------- */
  async function q(col) {
    var r = await window.__sb.from('docs').select('id,data,updated_at').eq('portal', P).eq('collection', col);
    return (r.data || []).map(function (x) { var o = x.data || {}; o.id = x.id; o.__u = x.updated_at; return o; });
  }
  async function load() {
    var sb = window.__sb; if (!sb) return;
    try {
      var m = window.__sbMe ? await window.__sbMe() : null;
      if (m) { S.me = m.uid; S.role = m.role; S.myName = m.name || m.email; S.inv = (m.portals || []).indexOf('inv') >= 0; }
    } catch (_) {}
    var st = new Date(); st.setHours(0, 0, 0, 0);
    var jobs = [
      q('hm_settings').then(function (L) { S.set = L.find(function (x) { return x.id === 'main'; }) || null; }),
      q('hm_ann').then(function (L) { S.ann = L.sort(function (a, b) { return (b.at || '').localeCompare(a.at || ''); }); }),
      q('st_kpis').then(function (L) { S.kpis = L.sort(function (a, b) { return (a.order || 0) - (b.order || 0); }); }),
      q('tk_tasks').then(function (L) { S.tasks = L; }),
      q('tk_meetings').then(function (L) { S.meet = L; }),
      sb.from('docs').select('id', { count: 'exact', head: true }).eq('portal', P).gte('updated_at', st.toISOString()).then(function (r) { S.today = r.count == null ? null : r.count; })
    ];
    if (CONF.vSt) jobs.push(q('st_settings').then(function (L) { var x = L.find(function (y) { return y.id === 'main'; }); S.stVision = (x && x.vision) || ''; }));
    await Promise.all(jobs.map(function (j) { return j.catch(function () {}); }));
    S.ready = true; paint(); bell();
    if (!load.ch) {
      load.ch = sb.channel('hub-' + P).on('postgres_changes', { event: '*', schema: 'public', table: 'docs', filter: 'portal=eq.' + P }, function (p) {
        var row = p.new && p.new.collection ? p.new : p.old || {};
        if (S.today != null && p.eventType !== 'DELETE') S.today++;
        if (row.collection === 'hm_ann' && p.eventType === 'INSERT' && p.new.data && p.new.data.uid !== S.me) toast(p.new.data);
        if (/^(hm_settings|hm_ann|st_kpis|tk_tasks|tk_meetings|st_settings)$/.test(row.collection || '')) { clearTimeout(load.t); load.t = setTimeout(load, 400); }
        else paint();
      }).subscribe();
    }
  }
  window.addEventListener('sb-online', function (e) { S.online = e.detail || []; paint(); fillOnline(); });

  /* ---------- الرسم ---------- */
  function kpiStats() {
    var K = S.kpis, key = K.filter(function (k) { return k.key; }), withA = K.filter(function (k) { return k.actual !== undefined && k.actual !== '' && k.actual !== null; });
    var ok = withA.filter(function (k) { var a = +k.actual, t = +k.target; if (!t && t !== 0) return false; return k.dir === 'down' ? a <= t : a >= t; });
    return { n: K.length, key: key.length, a: withA.length, ok: ok.length };
  }
  function tile(ic, label, val, sub, act, badge, tone) {
    return '<button type="button" class="hb-t' + (tone ? ' hb-' + tone : '') + '" data-hb="' + act + '"><span class="hb-ic" aria-hidden="true">' + ic + '</span>' + (badge ? '<span class="hb-bd">' + badge + '</span>' : '') +
      '<span class="hb-l">' + label + '</span><span class="hb-v">' + val + '</span><span class="hb-s">' + sub + '</span></button>';
  }
  function inner() {
    var v = V(), k = kpiStats(), A = activeAnn(), u = unread(), O = S.online, here = O.filter(function (o) { return o.ps.indexOf(P) >= 0; }).length;
    var t = iso(new Date());
    var openT = S.tasks.filter(function (x) { return !/منجزة|ملغاة/.test(x.st || ''); });
    var late = openT.filter(function (x) { return x.due && x.due < t; }).length;
    var nextM = S.meet.filter(function (m) { return (m.date || '') >= t || (m.next || '') >= t; }).map(function (m) { return (m.date || '') >= t ? m.date : m.next; }).sort()[0];
    var top = A.filter(function (a) { return a.level === 'urg' || a.level === 'imp'; })[0];
    var h = new Date().getHours(), greet = h < 12 ? 'صباح الخير' : 'مساء الخير', now = new Date();
    var first = String(S.myName || '').split('@')[0].split(' ')[0];
    return (top ? '<button type="button" class="hb-strip hb-' + top.level + '" data-hb="ann"><b>' + esc(LEVEL[top.level][0]) + '</b> ' + esc(top.title) + '<span class="hb-s"> · عرض الإعلانات ←</span></button>' : '') +
      '<div class="hb-hello"><span>' + greet + (first ? '، ' + esc(first) : '') + '</span><span class="hb-s">' + DOW[now.getDay()] + ' ' + fd(iso(now)) + '</span></div>' +
      '<section class="hb-vm"><div class="hb-card hb-vis"><div class="hb-k">التطلع</div><div class="hb-big">' + esc(v.vision) + '</div></div>' +
      '<div class="hb-card"><div class="hb-k">الرسالة</div><div class="hb-mid">' + esc(v.mission) + '</div>' +
      (v.values && v.values.length ? '<div class="hb-vals"><span class="hb-k" style="margin:0">القيم</span>' + v.values.map(function (x) { return '<span class="hb-chip">' + esc(x) + '</span>'; }).join('') + '</div>' : '') + '</div>' +
      '<div class="hb-src">' + (v.draft ? '<span class="hb-pill">مقترح</span> ' : '') + esc(v.src) + (canAdmin() ? ' <button type="button" class="hb-lnk" data-hb="editvm">تعديل</button>' : '') + '</div></section>' +
      '<section class="hb-grid">' +
      tile('📊', 'مؤشرات الأداء', S.ready ? (k.n ? k.n : '—') : '…', k.n ? (k.key + ' رئيسي · ' + (k.a ? k.ok + ' من ' + k.a + ' على المستهدف' : 'لم تُدخل قيم فعلية بعد')) : 'لا مؤشرات معتمدة بعد', 'kpi') +
      tile('📢', 'الإعلانات والتعاميم', S.ready ? A.length : '…', u ? u + ' جديد لم تقرأه' : (A[0] ? 'آخرها ' + ago(A[0].at) : 'لا إعلانات حالياً'), 'ann', u || '', u ? 'new' : '') +
      tile('🟢', 'المتصلون الآن', O.length || (window.__ONLINE ? 0 : '…'), here + ' في هذه البوابة', 'online') +
      tile('✅', 'المهام المفتوحة', S.ready ? openT.length : '…', late ? late + ' متأخرة' : 'لا متأخرات', 'go:' + CONF.tasks, '', late ? 'late' : '') +
      tile('📅', 'الاجتماع القادم', nextM ? fd(nextM).replace(/ \d{4}$/, '') : '—', (nextM ? DOW[new Date(nextM + 'T12:00:00').getDay()] + ' · ' : '') + S.meet.length + ' محضر في السجل', 'go:' + CONF.tasks) +
      tile('⚡', 'نشاط اليوم', S.today == null ? '…' : S.today, 'تحديثات على بيانات البوابة', 'none') +
      tile('🧮', 'حاسبة الصلاحيات', 'افتح', 'من يعتمد الإجراء ومبلغه', 'go:' + CONF.gov) +
      (S.inv ? tile('💼', 'البوابة الاستثمارية', '🔒', 'البيانات المالية للمجموعات الثلاث', 'go:../inv/index.html') : '') +
      '</section>';
  }
  function paint() { var el = document.getElementById('hub'); if (el) el.innerHTML = inner(); }
  function html() { if (!load.started) { load.started = true; setTimeout(load, 0); } return '<div id="hub">' + inner() + '</div>'; }

  /* ---------- النوافذ ---------- */
  function dlg(title, body) {
    var d = document.getElementById('hb-dlg');
    if (!d) { d = document.createElement('dialog'); d.id = 'hb-dlg'; document.body.appendChild(d); d.addEventListener('click', function (e) { if (e.target === d) d.close(); }); }
    d.innerHTML = '<div class="hb-dh"><h3>' + title + '</h3><button type="button" class="hb-x" data-hbx aria-label="إغلاق">✕</button></div><div class="hb-db">' + body + '</div>';
    if (!d.open) d.showModal();
    return d;
  }
  function kpiDlg() {
    var K = S.kpis, key = K.filter(function (k) { return k.key; }), L = key.length ? key : K.slice(0, 12);
    var row = function (k) {
      var has = k.actual !== undefined && k.actual !== '' && k.actual !== null, a = +k.actual, t = +k.target;
      var ok = has && (k.dir === 'down' ? a <= t : a >= t);
      return '<tr><td>' + esc(k.name || k.t) + '<div class="hb-s">' + esc(k.dept || '') + '</div></td><td class="ltr">' + esc(k.target) + ' ' + esc(k.unit || '') + '</td><td class="ltr">' + (has ? esc(k.actual) : '—') + '</td><td>' + (has ? '<span class="hb-pill ' + (ok ? 'good' : 'bad') + '">' + (ok ? 'على المستهدف' : 'دون المستهدف') + '</span>' : '<span class="hb-s">لم يُدخل</span>') + '</td></tr>';
    };
    dlg('مؤشرات الأداء', K.length ?
      '<p class="hb-s">' + (key.length ? 'المؤشرات الرئيسية (' + key.length + ' من ' + K.length + ').' : 'أول ' + L.length + ' مؤشرات من ' + K.length + '.') + ' القيم الفعلية يدخلها كل قطاع في منصة الإستراتيجية.</p><div class="hb-tw"><table class="hb-tb"><thead><tr><th>المؤشر</th><th>المستهدف السنوي</th><th>الفعلي</th><th>الحالة</th></tr></thead><tbody>' + L.map(row).join('') + '</tbody></table></div>' +
      (CONF.kpi ? '<p><a class="hb-btn" href="' + CONF.kpi + '">فتح لوحة المؤشرات كاملة ←</a></p>' : '')
      : '<p>لم تُعتمد مؤشرات أداء لهذه البوابة بعد. تُضاف مع الخطة الاستراتيجية للشركة.</p>');
  }
  function annDlg() {
    var A = S.ann.filter(function (a) { return !a.archived; }), t = iso(new Date()), s = seen();
    var item = function (a) {
      var exp = a.until && a.until < t, L = LEVEL[a.level] || LEVEL.info;
      return '<article class="hb-ann' + (exp ? ' hb-exp' : '') + '"><div class="hb-ah"><span class="hb-pill ' + L[1] + '">' + L[0] + '</span><b>' + esc(a.title) + '</b>' + ((a.at || '') > s && a.uid !== S.me ? '<span class="hb-pill new">جديد</span>' : '') + '</div>' +
        (a.body ? '<div class="hb-ab">' + esc(a.body).replace(/\n/g, '<br>') + '</div>' : '') +
        '<div class="hb-s">' + esc(a.byName || '') + ' · ' + ago(a.at) + (a.until ? ' · ' + (exp ? 'انتهى ' : 'حتى ') + fd(a.until) : '') +
        (canAdmin() ? ' · <button type="button" class="hb-lnk" data-hbarch="' + esc(a.id) + '">أرشفة</button>' : '') + '</div></article>';
    };
    var form = canAdmin() ? '<form class="hb-form" id="hb-af"><h4>إعلان جديد لكل مستخدمي بوابة ' + PNAME[P] + '</h4><input name="title" required maxlength="140" placeholder="العنوان" aria-label="عنوان الإعلان">' +
      '<textarea name="body" rows="3" maxlength="2000" placeholder="النص (اختياري)" aria-label="نص الإعلان"></textarea>' +
      '<div class="hb-row"><label>الأهمية <select name="level"><option value="info">عام</option><option value="imp">مهم</option><option value="urg">عاجل</option></select></label>' +
      '<label>يظهر حتى <input type="date" name="until" min="' + t + '"></label><button class="hb-btn" type="submit">نشر الإعلان</button></div></form>' : '';
    dlg('الإعلانات والتعاميم', form + (A.length ? A.map(item).join('') : '<p class="hb-s">لا إعلانات بعد.</p>'));
    markSeen(); paint(); bell();
  }
  function onlineBody() {
    var O = S.online.slice().sort(function (a, b) { return (b.ps.indexOf(P) >= 0) - (a.ps.indexOf(P) >= 0); });
    if (!O.length) return '<p class="hb-s">' + (window.__ONLINE ? 'لا أحد متصل غيرك الآن.' : 'جارٍ الاتصال…') + '</p>';
    return '<p class="hb-s">يتحدّث لحظياً. يُحسب كل مستخدم مرة واحدة مهما فتح من صفحات.</p><ul class="hb-ul">' + O.map(function (o) {
      return '<li><span class="hb-dot"></span><b>' + esc(o.n || o.e) + '</b>' + (o.uid === S.me ? ' <span class="hb-s">(أنت)</span>' : '') + ' ' + o.ps.map(function (p) { return '<span class="hb-chip">' + esc(PNAME[p] || p) + '</span>'; }).join('') + '<div class="hb-s">' + esc(o.pg || '') + '</div></li>';
    }).join('') + '</ul>';
  }
  function fillOnline() { var b = document.getElementById('hb-on'); if (b) b.innerHTML = onlineBody(); }
  function onlineDlg() { dlg('المتصلون الآن (' + S.online.length + ')', '<div id="hb-on">' + onlineBody() + '</div>'); }
  function vmDlg() {
    var v = V();
    dlg('التطلع والرسالة', '<form class="hb-form" id="hb-vf"><label>التطلع<textarea name="vision" rows="2" required maxlength="400">' + esc(v.vision) + '</textarea></label>' +
      '<label>الرسالة<textarea name="mission" rows="4" required maxlength="800">' + esc(v.mission) + '</textarea></label>' +
      '<label>القيم (افصل بينها بفاصلة)<input name="values" maxlength="300" value="' + esc((v.values || []).join('، ')) + '"></label>' +
      '<div class="hb-row"><button class="hb-btn" type="submit">حفظ واعتماد</button><span class="hb-s">يظهر لكل مستخدمي بوابة ' + PNAME[P] + '.</span></div></form>');
  }
  async function save(col, id, data) {
    var r = await window.__sb.from('docs').upsert({ portal: P, collection: col, id: id, data: data });
    if (r.error) throw r.error;
  }

  document.addEventListener('click', async function (e) {
    var b = e.target.closest('[data-hb]');
    if (b) {
      var a = b.getAttribute('data-hb');
      if (a.indexOf('go:') === 0) { var u = a.slice(3); if (/inv\//.test(u) && window.OWN && OWN.ask) OWN.ask(u); else location.href = u; return; }
      if (a === 'kpi') kpiDlg(); else if (a === 'ann') annDlg(); else if (a === 'online') onlineDlg(); else if (a === 'editvm') vmDlg();
      return;
    }
    if (e.target.closest('[data-hbx]')) { document.getElementById('hb-dlg').close(); return; }
    var ar = e.target.closest('[data-hbarch]');
    if (ar) {
      var x = S.ann.find(function (y) { return y.id === ar.getAttribute('data-hbarch'); }); if (!x) return;
      if (!confirm('أرشفة هذا الإعلان؟ يختفي من القائمة ويبقى محفوظاً.')) return;
      var d = Object.assign({}, x); delete d.id; delete d.__u; d.archived = true;
      try { await save('hm_ann', x.id, d); x.archived = true; annDlg(); } catch (err) { alert('تعذّر الحفظ: ' + (err.message || err)); }
    }
  });
  document.addEventListener('submit', async function (e) {
    var f = e.target; if (f.id !== 'hb-af' && f.id !== 'hb-vf') return;
    e.preventDefault(); var fdx = new FormData(f), btn = f.querySelector('button[type=submit]'); btn.disabled = true;
    try {
      if (f.id === 'hb-af') {
        var id = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
        var d = { title: String(fdx.get('title')).trim(), body: String(fdx.get('body') || '').trim(), level: fdx.get('level'), until: fdx.get('until') || '', at: new Date().toISOString(), uid: S.me, byName: S.myName || '' };
        await save('hm_ann', id, d); d.id = id; S.ann.unshift(d); annDlg();
      } else {
        var vals = String(fdx.get('values') || '').split(/[،,]/).map(function (s) { return s.trim(); }).filter(Boolean);
        var dv = { vision: String(fdx.get('vision')).trim(), mission: String(fdx.get('mission')).trim(), values: vals, at: new Date().toISOString(), by: S.me, byName: S.myName || '' };
        await save('hm_settings', 'main', dv); S.set = dv; document.getElementById('hb-dlg').close(); paint();
      }
    } catch (err) { alert('تعذّر الحفظ: ' + (err.message || err)); btn.disabled = false; }
  });

  /* ---------- جرس الإشعارات في رأس الصفحة، وتنبيه الإعلان الجديد ---------- */
  function bell() {
    var host = document.getElementById('sync'); if (!host) return;
    var b = document.getElementById('hb-bell');
    if (!b) { b = document.createElement('button'); b.id = 'hb-bell'; b.type = 'button'; b.setAttribute('data-hb', 'ann'); host.parentNode.insertBefore(b, host); }
    var u = unread();
    b.title = u ? u + ' إعلان جديد' : 'الإعلانات';
    b.setAttribute('aria-label', b.title);
    b.innerHTML = '🔔' + (u ? '<span class="hb-bd">' + u + '</span>' : '');
  }
  function toast(a) {
    var t = document.createElement('button'); t.type = 'button'; t.className = 'hb-toast hb-' + (a.level || 'info'); t.setAttribute('data-hb', 'ann');
    t.innerHTML = '<b>📢 إعلان ' + esc((LEVEL[a.level] || LEVEL.info)[0]) + '</b><span>' + esc(a.title) + '</span>';
    document.body.appendChild(t); setTimeout(function () { t.remove(); }, 9000);
  }

  var css = document.createElement('style');
  css.textContent = [
    '#hub{margin-bottom:16px}',
    '.hb-hello{display:flex;justify-content:space-between;align-items:baseline;gap:8px;flex-wrap:wrap;margin:0 0 10px;font-weight:700;color:var(--brand);font-size:18px}',
    '.hb-s{color:var(--muted);font-size:12.5px;font-weight:400}',
    '.hb-vm{display:grid;grid-template-columns:1.1fr 1fr;gap:12px;margin-bottom:12px}',
    '.hb-card{background:#fff;border:1px solid var(--line);border-radius:14px;padding:16px 18px}',
    '.hb-vis{background:linear-gradient(135deg,var(--brand),#6b5249);color:#fff;border:0}',
    '.hb-vis .hb-k{color:var(--sand)}',
    '.hb-k{font-size:13px;font-weight:700;color:var(--sand);letter-spacing:.2px;margin-bottom:6px}',
    '.hb-big{font-size:clamp(18px,2.3vw,23px);font-weight:700;line-height:1.55}',
    '.hb-mid{font-size:15.5px;line-height:1.75;color:var(--ink)}',
    '.hb-vals{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:10px}',
    '.hb-chip{display:inline-block;background:var(--soft);border:1px solid var(--line);border-radius:999px;padding:1px 10px;font-size:12.5px;margin-inline-start:4px}',
    '.hb-src{grid-column:1/-1;color:var(--muted);font-size:12.5px}',
    '.hb-pill{display:inline-block;border-radius:999px;padding:0 9px;font-size:12px;font-weight:600;background:var(--warnbg);color:var(--warn)}',
    '.hb-pill.good{background:var(--goodbg);color:var(--good)}.hb-pill.bad{background:var(--badbg);color:var(--bad)}.hb-pill.blue{background:var(--bluebg);color:var(--blue)}.hb-pill.warn{background:var(--warnbg);color:var(--warn)}.hb-pill.new{background:var(--bad);color:#fff}',
    '.hb-lnk{background:none;border:0;color:var(--blue);font:inherit;font-weight:600;cursor:pointer;padding:0;text-decoration:underline}',
    '.hb-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}',
    '@media(max-width:700px){.hb-grid{grid-template-columns:repeat(2,1fr)}.hb-vm{grid-template-columns:1fr}}',
    '.hb-t{position:relative;display:flex;flex-direction:column;align-items:flex-start;gap:2px;text-align:right;background:#fff;border:1px solid var(--line);border-radius:14px;padding:12px 14px;font:inherit;color:inherit;cursor:pointer;min-height:118px;transition:border-color .15s,box-shadow .15s}',
    '.hb-t:hover,.hb-t:focus-visible{border-color:var(--sand);box-shadow:0 4px 14px rgba(73,56,51,.08);outline:none}',
    '.hb-t[data-hb=none]{cursor:default}',
    '.hb-ic{font-size:22px;line-height:1}',
    '.hb-l{font-size:13px;color:var(--muted);font-weight:600;margin-top:4px}',
    '.hb-v{font-size:24px;font-weight:700;color:var(--brand);line-height:1.25}',
    '.hb-new{border-color:var(--bad)}.hb-late .hb-s{color:var(--bad);font-weight:600}',
    '.hb-bd{position:absolute;top:8px;left:8px;min-width:20px;height:20px;border-radius:99px;background:var(--bad);color:#fff;font-size:12px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;padding:0 5px}',
    '.hb-strip{display:block;width:100%;text-align:right;border:0;border-radius:12px;padding:10px 14px;margin-bottom:12px;font:inherit;cursor:pointer;background:var(--warnbg);color:var(--warn)}',
    '.hb-strip.hb-urg{background:var(--badbg);color:var(--bad)}',
    '#hb-bell{position:relative;background:#fff;border:1px solid var(--line);border-radius:999px;width:40px;height:40px;font-size:18px;cursor:pointer;margin-inline-end:8px;vertical-align:middle}',
    '#hb-bell .hb-bd{top:-6px;left:-6px}',
    '#hb-dlg{border:0;border-radius:16px;padding:0;width:min(760px,94vw);max-height:86vh;box-shadow:0 20px 60px rgba(0,0,0,.25);font-family:inherit}',
    '#hb-dlg::backdrop{background:rgba(43,33,30,.45)}',
    '.hb-dh{display:flex;justify-content:space-between;align-items:center;padding:14px 18px;border-bottom:1px solid var(--line);position:sticky;top:0;background:#fff}',
    '.hb-dh h3{margin:0;color:var(--brand)}.hb-x{background:none;border:0;font-size:18px;cursor:pointer;color:var(--muted)}',
    '.hb-db{padding:14px 18px 18px}',
    '.hb-tw{overflow-x:auto}.hb-tb{width:100%;border-collapse:collapse;font-size:14px}.hb-tb th,.hb-tb td{border-bottom:1px solid var(--line);padding:8px 6px;text-align:right;vertical-align:top}.hb-tb th{color:var(--muted);font-weight:600;font-size:13px}',
    '.ltr{direction:ltr;unicode-bidi:isolate}',
    '.hb-btn{display:inline-block;background:var(--brand);color:#fff;border:0;border-radius:10px;padding:9px 16px;font:inherit;font-weight:600;cursor:pointer;text-decoration:none}',
    '.hb-form{display:grid;gap:8px;background:var(--soft);border-radius:12px;padding:12px;margin-bottom:14px}.hb-form h4{margin:0;font-size:14px}',
    '.hb-form label{display:grid;gap:4px;font-size:13px;color:var(--muted)}.hb-form .hb-row label{display:inline-flex;align-items:center;gap:6px}',
    '.hb-form input,.hb-form textarea,.hb-form select{font:inherit;border:1px solid var(--line);border-radius:8px;padding:8px 10px;background:#fff;color:var(--ink)}',
    '.hb-row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}',
    '.hb-ann{border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin-bottom:8px}.hb-exp{opacity:.55}',
    '.hb-ah{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.hb-ab{margin:6px 0;line-height:1.7}',
    '.hb-ul{list-style:none;margin:0;padding:0}.hb-ul li{padding:8px 0;border-bottom:1px solid var(--line)}',
    '.hb-dot{display:inline-block;width:9px;height:9px;border-radius:50%;background:#22a06b;margin-inline-end:6px}',
    '.hb-toast{position:fixed;left:16px;top:16px;z-index:2147483001;display:grid;gap:2px;text-align:right;max-width:340px;background:#fff;border:1px solid var(--line);border-inline-start:4px solid var(--blue);border-radius:12px;padding:10px 14px;font:inherit;cursor:pointer;box-shadow:0 10px 30px rgba(0,0,0,.15)}',
    '.hb-toast.hb-imp{border-inline-start-color:var(--warn)}.hb-toast.hb-urg{border-inline-start-color:var(--bad)}',
    '@media print{#hub,#hb-bell{display:none}}'
  ].join('\n');
  document.head.appendChild(css);

  window.HUB = { html: html, paint: paint };
})();
