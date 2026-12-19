/* قفل «التبعية والملكية»: يُخفي هيكل التبعية والشركاء ونسب الملكية حتى يُدخل رمز الملكية.
 * الرمز غير مكتوب هنا؛ تُحفظ بصمته فقط. يبقى الفتح لهذه الجلسة من المتصفح حتى يُقفل أو تُغلق النافذة.
 */
(function () {
  'use strict';
  var KEY = 'own-ok';
  window.OWN = {
    H: '230d88810649c9dec6a6495be585c0dd82b0a54efff10182b8ac78324853f7e5',
    ok: function () { if (window.__ownOk) return true; try { return sessionStorage.getItem(KEY) === '1'; } catch (_) { return false; } },
    open: async function (v) {
      var b = new TextEncoder().encode('own-lock:' + String(v || '').trim());
      var h = Array.prototype.map.call(new Uint8Array(await crypto.subtle.digest('SHA-256', b)), function (x) { return x.toString(16).padStart(2, '0'); }).join('');
      if (h !== this.H) return false;
      window.__ownOk = 1; try { sessionStorage.setItem(KEY, '1'); } catch (_) {}
      return true;
    },
    lock: function () { window.__ownOk = 0; try { sessionStorage.removeItem(KEY); } catch (_) {} },
    box: function (t) {
      return '<section class="card own-box" style="border:1px dashed #c9a77c;background:#fffaf2"><h3 style="margin:0 0 6px">🔒 ' + String(t || 'التبعية والملكية').replace(/[<>&]/g, '') + '</h3>' +
        '<p class="st" style="margin:0 0 10px">هذا القسم محمي برمز الملكية. أدخل الرمز لعرضه في هذه الجلسة.</p>' +
        '<form class="own-f" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><input type="password" inputmode="numeric" autocomplete="off" maxlength="12" placeholder="رمز الملكية" aria-label="رمز الملكية" style="max-width:170px;font:inherit;padding:8px 10px;border:1px solid #e6ddd3;border-radius:8px">' +
        '<button type="submit" style="font:inherit;font-weight:600;background:#493833;color:#fff;border:0;border-radius:10px;padding:8px 16px;cursor:pointer">عرض</button><span class="own-e st" role="alert" style="color:#b42318"></span></form></section>';
    },
    bar: function () {
      return '<div class="own-bar" style="display:flex;justify-content:flex-end;margin:-6px 0 8px"><button type="button" data-ownlock style="font:inherit;font-size:13px;background:none;border:1px solid #e6ddd3;border-radius:999px;padding:4px 12px;cursor:pointer;color:#6b5d57">🔒 إخفاء التبعية والملكية</button></div>';
    }
  };
  var rerender = function () { window.dispatchEvent(new HashChangeEvent('hashchange')); };
  var tries = 0;
  document.addEventListener('submit', async function (e) {
    var f = e.target; if (!f.classList || !f.classList.contains('own-f')) return;
    e.preventDefault();
    var i = f.querySelector('input'), er = f.querySelector('.own-e');
    if (tries >= 5) { er.textContent = 'محاولات كثيرة. أعد تحميل الصفحة ثم حاول.'; return; }
    if (await window.OWN.open(i.value)) { tries = 0; rerender(); }
    else { tries++; er.textContent = 'الرمز غير صحيح.'; i.value = ''; i.focus(); }
  });
  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('[data-ownlock]')) { window.OWN.lock(); rerender(); }
  });
})();
