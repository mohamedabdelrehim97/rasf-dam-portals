/* محوّل Supabase لمنصات دام ورصف والعربات
 * يوفّر window.claude.use('db' | 'user' | 'assets' | 'downloads') فوق Supabase،
 * بنفس الواجهة التي كتبت بها الصفحات، فتعمل الصفحات بلا تعديل.
 * يُحمَّل بعد config.js ومكتبة supabase-js.
 */
(function () {
  'use strict';
  var CFG = window.SB_CONFIG || {};
  var PORTAL = window.SB_PORTAL || CFG.portal;
  if (!window.supabase || !CFG.url || !CFG.anonKey || !PORTAL) {
    console.error('[sb] config.js أو مكتبة supabase غير محمّلة');
    return;
  }
  var sb = window.supabase.createClient(CFG.url, CFG.anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'dam-rasf-auth' }
  });
  window.__sb = sb;

  /* الصفحة الرئيسية (اختيار البوابات الثلاث): نفس مجلد هذا الملف */
  var HOME = (function () {
    try { return new URL('./', document.currentScript.src).href; } catch (_) { return '/'; }
  })();

  /* ---------- الدخول ---------- */
  var sessionP = null;
  function loginBox() {
    return new Promise(function (resolve) {
      var o = document.createElement('div');
      o.id = 'sb-login';
      o.setAttribute('dir', 'rtl');
      o.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#faf8f5;display:flex;overflow:auto;align-items:center;justify-content:center;font-family:inherit';
      o.innerHTML =
        '<form style="background:#fff;border-radius:14px;padding:28px 26px;width:min(92vw,360px);border:1px solid #e6ddd3;box-shadow:0 10px 30px rgba(73,56,51,.08);display:flex;flex-direction:column;gap:12px">' +
        '<b style="font-size:18px">تسجيل الدخول</b>' +
        '<input name="e" type="email" required placeholder="البريد الإلكتروني" autocomplete="username" style="padding:11px;border:1px solid #ccc;border-radius:8px;font:inherit">' +
        '<input name="p" type="password" required placeholder="كلمة المرور" autocomplete="current-password" style="padding:11px;border:1px solid #ccc;border-radius:8px;font:inherit">' +
        '<button style="padding:11px;border:0;border-radius:8px;background:#5b4a3b;color:#fff;font:inherit;cursor:pointer">دخول</button>' +
        '<small class="m" style="color:#a33;min-height:1em"></small></form>';
      function mount() { document.body.appendChild(o); document.documentElement.style.overflow = 'hidden'; o.querySelector('input').focus(); }
      document.body ? mount() : document.addEventListener('DOMContentLoaded', mount);
      o.querySelector('form').addEventListener('submit', async function (ev) {
        ev.preventDefault();
        var f = ev.target, m = f.querySelector('.m');
        m.textContent = '…';
        var r = await sb.auth.signInWithPassword({ email: f.e.value.trim(), password: f.p.value });
        if (r.error) { m.textContent = 'تعذّر الدخول: ' + r.error.message; return; }
        o.remove();
        document.documentElement.style.overflow = '';
        resolve(r.data.session);
      });
    });
  }
  function session() {
    if (!sessionP) {
      sessionP = sb.auth.getSession().then(function (r) {
        return (r.data && r.data.session) || loginBox();
      });
    }
    return sessionP;
  }

  /* ---------- زر تسجيل الخروج: يظهر في كل الصفحات بعد الدخول ---------- */
  function logoutButton(sess) {
    if (!sess || document.getElementById('sb-logout')) return;
    var mount = function () {
      if (document.getElementById('sb-logout')) return;
      var b = document.createElement('button');
      b.id = 'sb-logout'; b.type = 'button';
      b.title = 'مسجّل باسم ' + (sess.user && sess.user.email || '');
      b.textContent = 'تسجيل الخروج';
      b.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483000;background:#fff;color:#493833;border:1px solid #d9cfc5;border-radius:999px;padding:8px 14px;font:600 13px system-ui,Tahoma,sans-serif;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.12)';
      b.onclick = async function () {
        if (!confirm('تسجيل الخروج من البوابات؟')) return;
        b.disabled = true; b.textContent = '…';
        try { await sb.auth.signOut(); } catch (_) {}
        try { sessionStorage.clear(); } catch (_) {}
        location.href = HOME;
      };
      document.body.appendChild(b);
    };
    document.body ? mount() : document.addEventListener('DOMContentLoaded', mount);
  }
  sb.auth.getSession().then(function (r) { logoutButton(r.data && r.data.session); });
  sb.auth.onAuthStateChange(function (ev, sess) {
    if (ev === 'SIGNED_IN') logoutButton(sess);
    if (ev === 'SIGNED_OUT') { var x = document.getElementById('sb-logout'); if (x) x.remove(); }
  });
  /* ---------- تعيين كلمة مرور جديدة بعد رابط الاستعادة ---------- */
  function recoveryBox() {
    if (document.getElementById('sb-recover')) return;
    var o = document.createElement('div');
    o.id = 'sb-recover'; o.setAttribute('dir', 'rtl');
    o.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#faf8f5;display:flex;overflow:auto;align-items:center;justify-content:center;font-family:inherit';
    o.innerHTML =
      '<form style="background:#fff;border-radius:14px;padding:28px 26px;width:min(92vw,380px);border:1px solid #e6ddd3;box-shadow:0 10px 30px rgba(73,56,51,.08);display:flex;flex-direction:column;gap:12px">' +
      '<b style="font-size:18px">تعيين كلمة مرور جديدة</b>' +
      '<input name="p" type="password" required minlength="8" placeholder="كلمة المرور الجديدة (8 أحرف على الأقل)" autocomplete="new-password" style="padding:11px;border:1px solid #ccc;border-radius:8px;font:inherit">' +
      '<input name="q" type="password" required minlength="8" placeholder="أعد كتابتها" autocomplete="new-password" style="padding:11px;border:1px solid #ccc;border-radius:8px;font:inherit">' +
      '<button style="padding:11px;border:0;border-radius:8px;background:#5b4a3b;color:#fff;font:inherit;cursor:pointer">حفظ</button>' +
      '<small class="m" style="color:#a33;min-height:1em"></small></form>';
    var mount = function () { document.body.appendChild(o); o.querySelector('input').focus(); };
    document.body ? mount() : document.addEventListener('DOMContentLoaded', mount);
    o.querySelector('form').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var f = ev.target, m = f.querySelector('.m');
      if (f.p.value !== f.q.value) { m.textContent = 'الكلمتان غير متطابقتين'; return; }
      m.style.color = '#555'; m.textContent = 'جارٍ الحفظ…';
      var r = await sb.auth.updateUser({ password: f.p.value, data: { must_change_password: false } });
      if (r.error) { m.style.color = '#a33'; m.textContent = 'تعذّر الحفظ: ' + r.error.message; return; }
      m.style.color = '#1f7a4d'; m.textContent = 'حُفظت كلمة المرور. ادخل بها من الآن.';
      setTimeout(function () { o.remove(); history.replaceState(null, '', location.pathname); }, 1500);
    });
  }
  if (/type=recovery/.test(location.hash)) recoveryBox();
  sb.auth.onAuthStateChange(function (ev, sess) {
    if (ev === 'PASSWORD_RECOVERY') recoveryBox();
    if (sess && sess.user && sess.user.user_metadata && sess.user.user_metadata.must_change_password) recoveryBox();
  });

  /* ---------- رئيس القطاع: يكتب في «طلب البيانات» بمنصة الاستراتيجية فقط ---------- */
  function onSectorPage() {
    return location.pathname.indexOf('/strat/') >= 0 && (location.hash || '').indexOf('#sector') === 0;
  }
  function sectorLocked() { return !!window.__MYSEC && !onSectorPage(); }
  function roToast() {
    var t = document.getElementById('sb-ro-toast');
    if (!t) {
      t = document.createElement('div'); t.id = 'sb-ro-toast'; t.setAttribute('dir', 'rtl'); t.setAttribute('role', 'status');
      t.style.cssText = 'position:fixed;left:50%;bottom:70px;transform:translateX(-50%);z-index:2147483000;background:#493833;color:#fff;padding:10px 16px;border-radius:10px;font:600 13px system-ui,Tahoma,sans-serif;box-shadow:0 6px 18px rgba(0,0,0,.18)';
      document.body.appendChild(t);
    }
    t.textContent = 'للعرض فقط. تُدخل بيانات قطاعك من «طلب البيانات» في منصة الاستراتيجية.';
    t.style.display = 'block'; clearTimeout(roToast.h); roToast.h = setTimeout(function () { t.style.display = 'none'; }, 3500);
  }
  async function guardWrite() {
    try { await me(); } catch (_) {}
    if (!sectorLocked()) return;
    try { roToast(); } catch (_) {}
    var e = new Error('للعرض فقط: رئيس القطاع يكتب في طلب البيانات فقط'); e.code = 'sector-read-only';
    throw e;
  }
  function applyReadOnly() {
    if (!window.__MYSEC || !document.body) return;
    var lock = sectorLocked();
    var strat = location.pathname.indexOf('/strat/') >= 0;
    var scope = (strat && document.getElementById('view')) || document;
    // نقفل خانات الإدخال فقط؛ القوائم المنسدلة غالباً فلاتر عرض فتبقى تعمل، والحفظ نفسه ممنوع في guardWrite
    scope.querySelectorAll('input,textarea,select[data-sb-ro]').forEach(function (x) {
      if (x.closest('#sb-login,#pinw')) return;
      if (/^(search|checkbox|radio|button|submit|hidden)$/.test(x.type)) return;
      if (lock) {
        if (x.disabled || x.closest('[role=search]')) return;
        x.disabled = true; x.setAttribute('data-sb-ro', '1'); x.title = 'للعرض فقط';
      } else if (x.getAttribute('data-sb-ro')) {
        x.disabled = false; x.removeAttribute('data-sb-ro'); x.removeAttribute('title');
      }
    });
    var n = document.getElementById('sb-ro');
    if (lock && !n) {
      n = document.createElement('div'); n.id = 'sb-ro'; n.setAttribute('dir', 'rtl');
      n.innerHTML = 'هذه الصفحة للعرض فقط. تُدخل بيانات قطاعك من ' +
        (strat ? '<a href="#sector" style="color:#493833;font-weight:700">طلب البيانات</a>.' : '«طلب البيانات» في منصة الاستراتيجية.');
      n.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:2147482000;background:#FAEFE5;color:#493833;text-align:center;padding:6px 12px;font:600 13px system-ui,Tahoma,sans-serif;border-bottom:1px solid #E1DAD2';
      document.body.appendChild(n); document.body.style.paddingTop = '32px';
    } else if (!lock && n) {
      n.remove(); document.body.style.paddingTop = '';
    }
  }
  function startReadOnly() {
    var busy = false;
    var run = function () { if (busy) return; busy = true; try { applyReadOnly(); } finally { busy = false; } };
    var go = function () {
      run();
      new MutationObserver(function () { setTimeout(run, 0); }).observe(document.body, { childList: true, subtree: true });
      window.addEventListener('hashchange', function () { setTimeout(run, 30); });
    };
    document.body ? go() : document.addEventListener('DOMContentLoaded', go);
  }

  /* ---------- العضوية والصلاحيات ---------- */
  var meP = null;
  function me() {
    if (!meP) {
      meP = session().then(async function (s) {
        var r = await sb.from('members').select('*').eq('user_id', s.user.id).maybeSingle();
        var m = r.data || { role: 'none', portals: [], name: s.user.email };
        m.uid = s.user.id;
        m.email = s.user.email;
        m.inPortal = (m.portals || []).indexOf(PORTAL) >= 0;
        window.__MYSEC = m.role === 'owner' ? null : (m.sector || null);
        window.__MYROLE = m.role;
        if (window.__MYSEC) startReadOnly();
        return m;
      });
    }
    return meP;
  }

  /* ---------- قاعدة البيانات ---------- */
  var cache = {};      // collection -> Map(id -> data)
  var loaded = {};     // collection -> Promise
  var listeners = {};  // collection -> Set(fn)
  var docListeners = {}; // 'col/id' -> Set(fn)
  var channel = null;

  function clone(x) { return x == null ? x : JSON.parse(JSON.stringify(x)); }
  function docSnap(col, id) {
    var m = cache[col], d = m && m.get(id);
    return {
      id: id, exists: d !== undefined, ref: { id: id },
      data: function () { return d === undefined ? undefined : clone(d); },
      metadata: { fromCache: false, hasPendingWrites: false }
    };
  }
  function querySnap(col) {
    var m = cache[col] || new Map(), docs = [];
    m.forEach(function (_, id) { docs.push(docSnap(col, id)); });
    return {
      docs: docs, size: docs.length, empty: docs.length === 0,
      forEach: function (fn) { docs.forEach(fn); },
      metadata: { fromCache: false, hasPendingWrites: false }
    };
  }
  var pend = {};
  function notify(col, id) {
    if (pend[col]) return;
    pend[col] = setTimeout(function () {
      delete pend[col];
      (listeners[col] || []).forEach(function (fn) { try { fn(querySnap(col)); } catch (e) { console.error(e); } });
    }, 0);
    if (id != null) (docListeners[col + '/' + id] || []).forEach(function (fn) { try { fn(docSnap(col, id)); } catch (e) { console.error(e); } });
  }
  function ensureChannel() {
    if (channel) return;
    channel = sb.channel('docs-' + PORTAL)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'docs', filter: 'portal=eq.' + PORTAL }, function (p) {
        var row = p.eventType === 'DELETE' ? p.old : p.new;
        if (!row || !row.collection) return;
        var m = cache[row.collection];
        if (!m) return;
        if (p.eventType === 'DELETE') m.delete(row.id); else m.set(row.id, row.data || {});
        notify(row.collection, row.id);
      })
      .subscribe();
  }
  async function load(col) {
    if (!loaded[col]) {
      loaded[col] = (async function () {
        await session();
        ensureChannel();
        var m = new Map(), from = 0, step = 1000;
        for (;;) {
          var r = await sb.from('docs').select('id,data').eq('portal', PORTAL).eq('collection', col)
            .order('id').range(from, from + step - 1);
          if (r.error) throw r.error;
          r.data.forEach(function (x) { m.set(x.id, x.data || {}); });
          if (r.data.length < step) break;
          from += step;
        }
        cache[col] = m;
      })();
      loaded[col].catch(function () { delete loaded[col]; });
    }
    return loaded[col];
  }
  function newId() {
    var c = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789', s = '';
    var a = crypto.getRandomValues(new Uint8Array(20));
    for (var i = 0; i < 20; i++) s += c[a[i] % c.length];
    return s;
  }
  function setLocal(col, id, d) { (cache[col] = cache[col] || new Map()).set(id, d); notify(col, id); }
  function fail(col, id, prev, err) {
    console.error('[sb] write failed', col, id, err);
    if (cache[col]) { if (prev === undefined) cache[col].delete(id); else cache[col].set(id, prev); notify(col, id); }
    throw err;
  }
  /* قاعدة البيانات تفحص صفّ الإدخال المقترح في doc_merge قبل الدمج، فنرسل معه حقول
     ملكية القطاع الموجودة أصلاً (sec / owner / ent) بنفس قيمها حتى لا يُرفض حفظ رئيس القطاع */
  function withKeys(prev, patch) {
    var out = Object.assign({}, patch);
    if (prev) ['sec', 'owner', 'ent'].forEach(function (k) {
      if (!(k in out) && prev[k] !== undefined) out[k] = prev[k];
    });
    return out;
  }
  function docRef(col, id) {
    return {
      id: id,
      get: async function () { await load(col); return docSnap(col, id); },
      set: async function (data, opt) {
        await guardWrite();
        await load(col);
        var prev = cache[col].get(id);
        var merge = opt && opt.merge;
        var next = merge ? Object.assign({}, prev || {}, clone(data)) : clone(data);
        setLocal(col, id, next);
        var r = merge
          ? await sb.rpc('doc_merge', { p_portal: PORTAL, p_collection: col, p_id: id, p_patch: withKeys(prev, data) })
          : await sb.from('docs').upsert({ portal: PORTAL, collection: col, id: id, data: data });
        if (r.error) fail(col, id, prev, r.error);
      },
      update: async function (patch) {
        await guardWrite();
        await load(col);
        var prev = cache[col].get(id);
        if (prev === undefined) throw new Error('No document to update: ' + col + '/' + id);
        setLocal(col, id, Object.assign({}, prev, clone(patch)));
        var r = await sb.rpc('doc_merge', { p_portal: PORTAL, p_collection: col, p_id: id, p_patch: withKeys(prev, patch) });
        if (r.error) fail(col, id, prev, r.error);
      },
      delete: async function () {
        await guardWrite();
        await load(col);
        var prev = cache[col].get(id);
        cache[col].delete(id); notify(col, id);
        var r = await sb.from('docs').delete().eq('portal', PORTAL).eq('collection', col).eq('id', id);
        if (r.error) fail(col, id, prev, r.error);
      },
      onSnapshot: function (fn, onErr) {
        var k = col + '/' + id;
        (docListeners[k] = docListeners[k] || new Set()).add(fn);
        load(col).then(function () { fn(docSnap(col, id)); }, function (e) { onErr && onErr(e); });
        return function () { docListeners[k].delete(fn); };
      }
    };
  }
  function collRef(col) {
    return {
      id: col,
      doc: function (id) { return docRef(col, id == null ? newId() : String(id)); },
      add: async function (data) { var id = newId(); await docRef(col, id).set(data); return { id: id }; },
      get: async function () { await load(col); return querySnap(col); },
      onSnapshot: function (fn, onErr) {
        (listeners[col] = listeners[col] || new Set()).add(fn);
        load(col).then(function () { fn(querySnap(col)); }, function (e) { console.error('[sb]', col, e); onErr && onErr(e); });
        return function () { listeners[col].delete(fn); };
      }
    };
  }
  var db = Object.freeze({
    collection: collRef,
    doc: function (path) { var i = path.indexOf('/'); return docRef(path.slice(0, i), path.slice(i + 1)); }
  });

  /* ---------- المستخدم ---------- */
  var nameCache = {};
  var user = {
    id: async function () { return (await me()).uid; },
    get name() { return nameCache.__me || ''; },
    isOwner: async function () { return (await me()).role === 'owner'; },
    can: async function (what) {
      var m = await me();
      if (!m.inPortal) return false;
      if (what === 'data.write') return ['owner', 'admin', 'member'].indexOf(m.role) >= 0;
      return m.role === 'owner' || m.role === 'admin';
    },
    profiles: async function (ids) {
      ids = (ids || []).filter(Boolean);
      var miss = ids.filter(function (i) { return !nameCache[i]; });
      if (miss.length) {
        var r = await sb.from('members').select('user_id,name,email').in('user_id', miss);
        (r.data || []).forEach(function (x) { nameCache[x.user_id] = { id: x.user_id, name: x.name || x.email }; });
      }
      var out = {};
      ids.forEach(function (i) { out[i] = nameCache[i] || { id: i, name: 'زميل' }; });
      return out;
    },
    signOut: async function () { await sb.auth.signOut(); location.href = HOME; }
  };

  /* ---------- المرفقات والتنزيلات ---------- */
  var assets = {
    upload: async function (blob) {
      await session();
      var nm = (blob.name || 'file').replace(/[^\w.\-]+/g, '_');
      var path = PORTAL + '/' + newId() + '-' + nm;
      var r = await sb.storage.from('files').upload(path, blob, { contentType: blob.type || undefined });
      if (r.error) throw r.error;
      var u = await sb.storage.from('files').createSignedUrl(path, 60 * 60 * 24 * 365);
      return { id: path, url: u.data && u.data.signedUrl };
    },
    url: async function (id) {
      var u = await sb.storage.from('files').createSignedUrl(id, 60 * 60);
      return u.data && u.data.signedUrl;
    }
  };
  var downloads = {
    save: async function (o) {
      var b = o.data instanceof Blob ? o.data : new Blob([o.data], { type: o.mimeType || 'application/octet-stream' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(b); a.download = o.filename || 'download';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    }
  };

  /* ---------- الذكاء الاصطناعي ----------
   * عبر دالة ai في Supabase ومفتاح Claude API المحفوظ في أسرارها.
   */
  async function sampleViaApi(input, opt) {
    opt = opt || {};
    var s = await session();
    var r = await fetch(CFG.url + '/functions/v1/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: CFG.anonKey, Authorization: 'Bearer ' + s.access_token },
      body: JSON.stringify({ input: input, tier: opt.modelTier === 'complex' ? 'complex' : 'default' })
    });
    if (!r.ok) {
      var e = {}; try { e = await r.json(); } catch (_) {}
      throw new Error(e.error || ('تعذّر الاتصال بالذكاء الاصطناعي (' + r.status + ')'));
    }
    var rd = r.body.getReader(), dec = new TextDecoder(), text = '';
    while (true) {
      var c = await rd.read(); if (c.done) break;
      text += dec.decode(c.value, { stream: true });
      if (opt.onText) { try { opt.onText({ text: text }); } catch (_) {} }
    }
    return { text: text };
  }
  function sample(input, opt) {
    return sampleViaApi(input, opt);
  }

  /* ---------- المتصلون الآن: حضور لحظي عبر كل البوابات ---------- */
  window.__sbMe = me;
  var online = null;
  function startPresence() {
    if (online) return;
    me().then(function (m) {
      if (online || !m || m.role === 'none') return;
      online = sb.channel('online-all', { config: { presence: { key: m.uid } } });
      var push = function () {
        var st = online.presenceState(), L = [];
        Object.keys(st).forEach(function (k) {
          var a = st[k]; if (!a || !a.length) return;
          var x = a[a.length - 1], ps = [];
          a.forEach(function (y) { if (y.p && ps.indexOf(y.p) < 0) ps.push(y.p); });
          L.push({ uid: k, n: x.n, e: x.e, ps: ps, pg: x.pg, t: x.t });
        });
        window.__ONLINE = L;
        window.dispatchEvent(new CustomEvent('sb-online', { detail: L }));
      };
      online.on('presence', { event: 'sync' }, push).subscribe(function (s) {
        if (s === 'SUBSCRIBED') online.track({ n: m.name || m.email, e: m.email, p: PORTAL, pg: document.title, t: Date.now() });
      });
    }).catch(function () {});
  }
  sb.auth.getSession().then(function (r) { if (r.data && r.data.session) startPresence(); });
  sb.auth.onAuthStateChange(function (ev) { if (ev === 'SIGNED_IN') setTimeout(startPresence, 200); });

  window.claude = Object.freeze({
    use: async function (cap) {
      if (cap === 'db') {
        var m = await me();
        if (!m.inPortal) { console.warn('[sb] لا عضوية في بوابة ' + PORTAL); return null; }
        return db;
      }
      if (cap === 'user') { var mm = await me(); nameCache.__me = mm.name || mm.email; return user; }
      if (cap === 'assets') return assets;
      if (cap === 'downloads') return downloads;
      if (cap === 'sample') { await session(); return sample; }
      return null; // mcp غير متاح خارج Claude
    }
  });
})();
