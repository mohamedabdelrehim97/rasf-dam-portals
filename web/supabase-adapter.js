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

  /* ---------- الدخول ---------- */
  var sessionP = null;
  function loginBox() {
    return new Promise(function (resolve) {
      var o = document.createElement('div');
      o.id = 'sb-login';
      o.setAttribute('dir', 'rtl');
      o.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(20,18,16,.72);display:flex;align-items:center;justify-content:center;font-family:inherit';
      o.innerHTML =
        '<form style="background:#fff;border-radius:14px;padding:28px 26px;width:min(92vw,360px);box-shadow:0 20px 60px rgba(0,0,0,.3);display:flex;flex-direction:column;gap:12px">' +
        '<b style="font-size:18px">تسجيل الدخول</b>' +
        '<input name="e" type="email" required placeholder="البريد الإلكتروني" autocomplete="username" style="padding:11px;border:1px solid #ccc;border-radius:8px;font:inherit">' +
        '<input name="p" type="password" required placeholder="كلمة المرور" autocomplete="current-password" style="padding:11px;border:1px solid #ccc;border-radius:8px;font:inherit">' +
        '<button style="padding:11px;border:0;border-radius:8px;background:#5b4a3b;color:#fff;font:inherit;cursor:pointer">دخول</button>' +
        '<small class="m" style="color:#a33;min-height:1em"></small></form>';
      function mount() { document.body.appendChild(o); o.querySelector('input').focus(); }
      document.body ? mount() : document.addEventListener('DOMContentLoaded', mount);
      o.querySelector('form').addEventListener('submit', async function (ev) {
        ev.preventDefault();
        var f = ev.target, m = f.querySelector('.m');
        m.textContent = '…';
        var r = await sb.auth.signInWithPassword({ email: f.e.value.trim(), password: f.p.value });
        if (r.error) { m.textContent = 'تعذّر الدخول: ' + r.error.message; return; }
        o.remove();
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
  function docRef(col, id) {
    return {
      id: id,
      get: async function () { await load(col); return docSnap(col, id); },
      set: async function (data, opt) {
        await load(col);
        var prev = cache[col].get(id);
        var merge = opt && opt.merge;
        var next = merge ? Object.assign({}, prev || {}, clone(data)) : clone(data);
        setLocal(col, id, next);
        var r = merge
          ? await sb.rpc('doc_merge', { p_portal: PORTAL, p_collection: col, p_id: id, p_patch: data })
          : await sb.from('docs').upsert({ portal: PORTAL, collection: col, id: id, data: data });
        if (r.error) fail(col, id, prev, r.error);
      },
      update: async function (patch) {
        await load(col);
        var prev = cache[col].get(id);
        if (prev === undefined) throw new Error('No document to update: ' + col + '/' + id);
        setLocal(col, id, Object.assign({}, prev, clone(patch)));
        var r = await sb.rpc('doc_merge', { p_portal: PORTAL, p_collection: col, p_id: id, p_patch: patch });
        if (r.error) fail(col, id, prev, r.error);
      },
      delete: async function () {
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
    signOut: async function () { await sb.auth.signOut(); location.reload(); }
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
   * الوضع الافتراضي (aiMode: 'claude'): يفتح Claude الخاص بالمستخدم والطلب جاهز،
   * ثم يلصق المستخدم الرد في المنصة فتكمل عملها به.
   * الوضع 'api': عبر دالة ai في Supabase ومفتاح Claude API.
   */
  function promptText(input) {
    if (typeof input === 'string') return input;
    if (!Array.isArray(input)) return String(input || '');
    var txt = function (c) { return typeof c === 'string' ? c : (Array.isArray(c) ? c.map(function (x) { return x && x.text || ''; }).join('\n') : ''); };
    if (input.length === 1) return txt(input[0].content);
    var prev = input.slice(0, -1).map(function (m) { return (m.role === 'assistant' ? 'المساعد: ' : 'المستخدم: ') + txt(m.content); }).join('\n\n');
    return 'سياق المحادثة السابقة:\n' + prev + '\n\nالطلب الحالي:\n' + txt(input[input.length - 1].content);
  }
  function sampleViaClaude(input, opt) {
    var text = promptText(input);
    return new Promise(function (resolve, reject) {
      var o = document.createElement('div');
      o.setAttribute('dir', 'rtl');
      o.style.cssText = 'position:fixed;inset:0;z-index:2147483646;background:rgba(20,18,16,.6);display:flex;align-items:center;justify-content:center;font-family:inherit';
      var B = 'padding:10px 14px;border-radius:8px;font:inherit;font-weight:600;cursor:pointer;';
      o.innerHTML =
        '<div style="background:#fff;border-radius:14px;padding:22px;width:min(94vw,560px);max-height:92vh;overflow:auto;box-shadow:0 20px 60px rgba(0,0,0,.3);display:flex;flex-direction:column;gap:12px">' +
        '<b style="font-size:17px;color:#493833">الإجابة من Claude</b>' +
        '<div style="font-size:14px;color:#55504c;line-height:1.7">1. اضغط «افتح Claude»، فيُفتح Claude بحسابك والطلب منسوخ وجاهز.<br>2. إن لم يظهر الطلب في خانة الكتابة الصقه (Ctrl+V) وأرسله.<br>3. انسخ رد Claude والصقه في الخانة أدناه، ثم اضغط «استخدم الرد».</div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="op" style="' + B + 'border:0;background:#493833;color:#fff">افتح Claude</button>' +
        '<button class="cp" style="' + B + 'border:1px solid #d7cec5;background:#fff;color:#493833">نسخ الطلب</button><small class="st" style="align-self:center;color:#2f7a4f"></small></div>' +
        '<textarea class="ans" rows="9" placeholder="الصق رد Claude هنا" style="width:100%;box-sizing:border-box;padding:10px;border:1px solid #ccc;border-radius:8px;font:inherit;resize:vertical"></textarea>' +
        '<div style="display:flex;gap:8px;justify-content:flex-start"><button class="ok" style="' + B + 'border:0;background:#493833;color:#fff">استخدم الرد</button>' +
        '<button class="no" style="' + B + 'border:1px solid #d7cec5;background:#fff;color:#493833">إلغاء</button></div></div>';
      document.body.appendChild(o);
      var st = o.querySelector('.st');
      function copy() {
        var done = function () { st.textContent = 'نُسخ الطلب ✓'; };
        if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).then(done, fallback);
        fallback();
        function fallback() { var t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); done(); } catch (_) {} t.remove(); }
      }
      o.querySelector('.cp').onclick = copy;
      o.querySelector('.op').onclick = function () {
        copy();
        var url = 'https://claude.ai/new' + (text.length <= 6000 ? '?q=' + encodeURIComponent(text) : '');
        window.open(url, '_blank', 'noopener');
        o.querySelector('.ans').focus();
      };
      o.querySelector('.no').onclick = function () { o.remove(); reject(new Error('أُلغي الطلب')); };
      o.querySelector('.ok').onclick = function () {
        var a = o.querySelector('.ans').value.trim();
        if (!a) { st.style.color = '#a8382c'; st.textContent = 'الصق رد Claude أولاً'; return; }
        o.remove();
        if (opt && opt.onText) { try { opt.onText({ text: a }); } catch (_) {} }
        resolve({ text: a });
      };
    });
  }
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
    return CFG.aiMode === 'api' ? sampleViaApi(input, opt) : sampleViaClaude(input, opt);
  }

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
