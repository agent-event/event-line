/* イベント申込画面（LIFF）2月回以降：書類選考なし・カジュアル面談の日程も同じ画面で選ぶ */
(function () {
  'use strict';
  var app = document.getElementById('app');
  // ?ch= などは、LIFFの転送で liff.state の中に入って届くことがあるため、両方から読む
  var CH = 'none', MODE = '', EV = '';
  function readParams() {
    var p = new URLSearchParams(location.search);
    var st = p.get('liff.state');
    if (st) {
      var q = st.indexOf('?');
      if (q >= 0) new URLSearchParams(st.slice(q + 1)).forEach(function (v, k) { if (!p.has(k)) p.set(k, v); });
    }
    CH = p.get('ch') || 'none';
    MODE = p.get('mode') || '';
    EV = p.get('ev') || '';
  }
  readParams();
  var state = { idToken: '', sub: '', init: null };
  var PHONE_TIMES = ['10-12時', '12-15時', '15-17時', '17-19時'];

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function show(html) { app.innerHTML = html; window.scrollTo(0, 0); }
  function showError(msg) { show('<section class="card"><h1>うまく開けませんでした</h1><p class="err">' + esc(msg) + '</p><p class="muted">時間をおいて開き直すか、このLINEのトークでお知らせください。</p></section>'); }
  function closeBtn() { return liff.isInClient() ? '<button class="btn sub" onclick="liff.closeWindow()">閉じる</button>' : ''; }
  function $(id) { return document.getElementById(id); }

  // ログインの期限切れ対策
  function tokenExpired() {
    var dec = liff.getDecodedIDToken();
    return !dec || !dec.exp || dec.exp * 1000 < Date.now() + 60000;
  }
  function relogin() {
    var key = 'evline_relogin_' + Math.floor(Date.now() / 60000);
    try { if (sessionStorage.getItem(key)) return false; sessionStorage.setItem(key, '1'); } catch (e) { return false; }
    if (!liff.isInClient() && loginTried()) return false;
    show('<section class="card center"><p>ログインを更新しています…</p></section>');
    try { liff.logout(); } catch (e) { }
    if (liff.isInClient()) location.reload(); else liff.login({ redirectUri: loginUrl() });
    return true;
  }
  function api(action, data) {
    if (tokenExpired() && relogin()) return new Promise(function () { });
    var body = Object.assign({ action: action, idToken: state.idToken }, data || {});
    return fetch(window.APP_CONFIG.GAS_URL, { method: 'POST', body: JSON.stringify(body) })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (res && !res.ok && /本人確認/.test(res.error || '') && relogin()) return new Promise(function () { });
        return res;
      });
  }
  function friendship() { return liff.getFriendship().then(function (f) { return !!f.friendFlag; }).catch(function () { return true; }); }

  // ---------- LINEアプリで開き直してもらう画面 ----------
  var MOBILE = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
  function lineAppUrl() {
    var q = [];
    if (CH && CH !== 'none') q.push('ch=' + encodeURIComponent(CH));
    if (MODE) q.push('mode=' + encodeURIComponent(MODE));
    if (EV) q.push('ev=' + encodeURIComponent(EV));
    return 'https://liff.line.me/' + window.APP_CONFIG.LIFF_ID + (q.length ? '?' + q.join('&') : '');
  }
  function renderOpenInLine() {
    show('<section class="card center"><h1>LINEアプリで開いてください</h1>' +
      '<p>このページは、スマホのLINEアプリの中でお申込みいただけます。下のボタンを押すと、LINEアプリで開きます。</p>' +
      '<a class="btn" href="' + esc(lineAppUrl()) + '">LINEアプリで開く</a>' +
      '<p class="muted" style="margin-top:16px">うまく開かない場合は、先にイベント事務局のLINEを友だち追加してください。トークに届くリンクから、LINEアプリの中でお申込みいただけます。</p>' +
      '<a class="btn sub" href="https://line.me/R/ti/p/@316kpmzc">LINEで友だち追加する</a></section>');
  }
  function loginTried() { return new URLSearchParams(location.search).get('lr') === '1'; }
  function loginUrl() { var u = new URL(location.href); u.searchParams.set('lr', '1'); return u.toString(); }

  // ---------- 起動 ----------
  function load() {
    return api('init', { ch: CH, mode: MODE, ev: EV }).then(function (res) {
      if (!res.ok) throw new Error(res.error || 'エラー');
      state.init = res;
      return res;
    });
  }
  liff.init({ liffId: window.APP_CONFIG.LIFF_ID }).then(function () {
    readParams();
    if (!liff.isInClient() && MOBILE) { renderOpenInLine(); return; }
    if (!liff.isLoggedIn()) {
      if (loginTried()) { renderOpenInLine(); return; }
      liff.login({ redirectUri: loginUrl() });
      return;
    }
    state.idToken = liff.getIDToken();
    var dec = liff.getDecodedIDToken();
    state.sub = dec ? dec.sub : 'me';
    return load().then(route);
  }).catch(function (e) { showError(e.message || String(e)); });

  function route() {
    var I = state.init;
    if (I.applied) return MODE === 'change' ? renderChange() : renderApplied();
    return renderFriendThen(renderForm);
  }

  // ---------- 友だち確認 ----------
  function renderFriendThen(next) {
    friendship().then(function (ok) {
      if (ok) return next();
      show('<section class="card"><h1>はじめに友だち追加をお願いします</h1>' +
        '<p>ご案内は、すべて<b>株式会社エージェント イベント事務局のLINE</b>でお送りします。友だち追加がないと、面談のURLなどをお届けできません。</p>' +
        '<button class="btn" id="add">友だち追加する</button>' +
        '<button class="btn sub" id="re">追加しました（続ける）</button><p class="err" id="e"></p></section>');
      $('add').onclick = function () { liff.openWindow({ url: state.init.friendUrl, external: false }); };
      $('re').onclick = function () {
        friendship().then(function (ok2) { if (ok2) next(); else $('e').textContent = 'まだ友だち追加が確認できません。もう一度お試しください。'; });
      };
    });
  }

  // ---------- 面談の日程（共通の部品） ----------
  /** 日付を選ぶ → 時刻を選ぶ。最後に「合う日がない」（電話の希望） */
  function slotPickerHtml() {
    return '<div id="slotbox"></div>';
  }
  function dayKey(t) { var d = new Date(t); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  /** 枠の部品を描く。beforeDay：イベントの日（その日より前の枠だけ出す） */
  function drawSlots(beforeDay, keep) {
    var box = $('slotbox');
    if (!box) return;
    var slots = (state.init.slots || []).filter(function (s) { return !beforeDay || s.t < beforeDay; });
    if (!beforeDay) { box.innerHTML = '<p class="muted">先に参加する日を選んでください。</p>'; return; }
    var days = [], byDay = {};
    slots.forEach(function (s) {
      var k = dayKey(s.t);
      if (!byDay[k]) { byDay[k] = []; days.push({ k: k, label: s.label.replace(/\s.*$/, '') }); }
      byDay[k].push(s);
    });
    var cur = keep || {};
    var dayOpts = days.map(function (d) { return '<option value="' + d.k + '"' + (cur.day === d.k ? ' selected' : '') + '>' + esc(d.label) + '</option>'; }).join('');
    box.innerHTML =
      (days.length ? '<select id="sday"><option value="">日付を選んでください</option>' + dayOpts + '<option value="none"' + (cur.day === 'none' ? ' selected' : '') + '>合う日がない（お電話で5分）</option></select>'
        : '<p class="note">いまオンラインで選べる日程がありません。お電話（5分）でのご案内になります。</p><input type="hidden" id="sday" value="none">') +
      '<div id="stimes"></div>';
    function drawTimes() {
      var k = $('sday').value, el = $('stimes');
      if (k === 'none') {
        el.innerHTML = '<div class="note">平日10時〜19時の間で、お電話がつながりやすい曜日と時間帯を教えてください（複数選べます）。2営業日以内に、当社からお電話します。</div>' +
          '<label class="req">曜日</label><div class="radio" id="pdays">' + '月火水木金'.split('').map(function (d) { return '<label><input type="checkbox" value="' + d + '"' + ((cur.pdays || []).indexOf(d) >= 0 ? ' checked' : '') + '>' + d + '</label>'; }).join('') + '</div>' +
          '<label class="req">時間帯</label><div class="radio" id="ptimes">' + PHONE_TIMES.map(function (t) { return '<label><input type="checkbox" value="' + t + '"' + ((cur.ptimes || []).indexOf(t) >= 0 ? ' checked' : '') + '>' + t + '</label>'; }).join('') + '</div>';
        return;
      }
      if (!k) { el.innerHTML = ''; return; }
      el.innerHTML = '<div class="radio" style="margin-top:10px">' + byDay[k].map(function (s) {
        return '<label><input type="radio" name="slot" value="' + s.t + '"' + (String(cur.slot) === String(s.t) ? ' checked' : '') + '>' + esc(s.label.replace(/^.*\s/, '')) + '</label>';
      }).join('') + '</div>';
    }
    if ($('sday').tagName === 'SELECT') $('sday').onchange = function () { cur = {}; drawTimes(); };
    drawTimes();
  }
  /** 選んだ面談の日程。{slot} か {slot:'none', phone:{days,times}}。足りなければ文字のエラー */
  function readSlot() {
    var day = $('sday') ? $('sday').value : '';
    if (day === 'none') {
      var ds = [].slice.call(document.querySelectorAll('#pdays input:checked')).map(function (x) { return x.value; });
      var ts = [].slice.call(document.querySelectorAll('#ptimes input:checked')).map(function (x) { return x.value; });
      if (!ds.length || !ts.length) return 'お電話がつながりやすい曜日と時間帯を、それぞれ1つ以上選んでください';
      return { slot: 'none', phone: { days: ds, times: ts } };
    }
    var r = document.querySelector('input[name=slot]:checked');
    if (!r) return 'カジュアル面談の日程（日付と時刻）を選んでください';
    return { slot: r.value };
  }
  function eventDay(id) { var e = (state.init.events || []).filter(function (x) { return x.id === id; })[0]; return e ? e.day : 0; }

  // ---------- 申込画面 ----------
  var DKEY = function () { return 'evline_draft2_' + state.sub; };
  function loadDraft() { try { return JSON.parse(localStorage.getItem(DKEY()) || '{}'); } catch (e) { return {}; } }
  function saveDraft(d) { try { localStorage.setItem(DKEY(), JSON.stringify(d)); } catch (e) { } }
  function clearDraft() { try { localStorage.removeItem(DKEY()); } catch (e) { } }

  function renderForm(msg) {
    var I = state.init, s = I.student || {}, d = loadDraft();
    var v = function (k, fb) { return d[k] != null ? d[k] : (fb || ''); };
    if (!I.events.length) {
      show('<section class="card"><h1>受付中の日程がありません</h1><p>現在お申込みいただける日程はありません。次回の日程が決まりましたら、このLINEでご案内します。</p>' + closeBtn() + '</section>');
      return;
    }
    var evOpts = I.events.map(function (e) { return '<option value="' + esc(e.id) + '"' + (v('eventId', s.eventId) === e.id ? ' selected' : '') + '>' + esc(e.label) + '</option>'; }).join('');
    var radios = function (name, list, val) { return '<div class="radio" id="' + name + '">' + list.map(function (x) { return '<label><input type="radio" name="' + name + '" value="' + esc(x) + '"' + (val === x ? ' checked' : '') + '>' + esc(x) + '</label>'; }).join('') + '</div>'; };
    show('<section class="card"><h1>事業開発ワークのお申込み</h1>' +
      '<p class="muted">2分ほどで終わります。カジュアル面談（オンライン15分）の日程も、この画面で選べます。</p>' +
      (msg ? '<p class="err">' + esc(msg) + '</p>' : '') +
      (I.ch === 'none' ? '<label for="src">どこでこのイベントを知りましたか</label><select id="src"><option value="">選んでください</option>' + ['友人・知人の紹介', 'OfferBox', 'iroots', 'Wantedly', '学生団体', '大学', 'SNS', 'その他'].map(function (x) { return '<option' + (v('src') === x ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select>' : '') +
      '<div class="row2"><div><label class="req" for="sei">姓</label><input type="text" id="sei" autocomplete="family-name" placeholder="山田" value="' + esc(v('sei', s.sei)) + '"></div>' +
      '<div><label class="req" for="mei">名</label><input type="text" id="mei" autocomplete="given-name" placeholder="太郎" value="' + esc(v('mei', s.mei)) + '"></div></div>' +
      '<label class="req" for="univ">大学名・学部名</label><input type="text" id="univ" value="' + esc(v('univ', s.univ)) + '" placeholder="〇〇大学 〇〇学部">' +
      '<label class="req" for="grade">学年</label><select id="grade"><option value="">選んでください</option>' + I.grades.map(function (x) { return '<option' + (v('grade', s.grade) === x ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('') + '</select>' +
      '<label class="req">就職活動の状況</label>' + radios('job', I.jobs, v('job', s.job)) +
      '<label class="req" for="tel">電話番号</label><input type="tel" id="tel" inputmode="numeric" value="' + esc(v('tel', s.tel)) + '" placeholder="09012345678">' +
      '<label class="req" for="eventId">参加する日</label><select id="eventId"><option value="">選んでください</option>' + evOpts + '</select>' +
      '<label class="req">カジュアル面談の日程（オンライン15分・選考ではありません）</label>' + slotPickerHtml() +
      '<label class="req">個人情報の取り扱い</label><div class="consent"><input type="checkbox" id="consent"' + (d.consent ? ' checked' : '') + '><span>ご入力いただいた情報は、株式会社エージェントの<a href="https://agent-network.com/forinquiry/" target="_blank" rel="noopener">プライバシーポリシー</a>に基づき、採用活動およびイベントの運営（カジュアル面談・当日のご案内・お電話でのご連絡）のために利用します。また、お申込みの経路となった提携企業・団体へ、イベントへの参加状況をお知らせすることがあります。<br><b>プライバシーポリシーと上記の内容に同意する</b></span></div>' +
      '<button class="btn" id="send">申し込む</button><p class="err" id="e"></p></section>');

    var keep = { day: d.sday, slot: d.slot, pdays: d.pdays, ptimes: d.ptimes };
    drawSlots(eventDay($('eventId').value), keep);
    $('eventId').addEventListener('change', function () { drawSlots(eventDay(this.value)); });

    var ids = ['sei', 'mei', 'univ', 'grade', 'tel', 'eventId'];
    function collect() {
      var f = {}; ids.forEach(function (k) { f[k] = $(k).value.trim(); });
      if ($('src')) f.src = $('src').value;
      var j = document.querySelector('input[name=job]:checked'); f.job = j ? j.value : '';
      f.consent = $('consent').checked;
      return f;
    }
    function persist() {
      var f = collect();
      f.sday = $('sday') ? $('sday').value : '';
      var r = document.querySelector('input[name=slot]:checked'); f.slot = r ? r.value : '';
      f.pdays = [].slice.call(document.querySelectorAll('#pdays input:checked')).map(function (x) { return x.value; });
      f.ptimes = [].slice.call(document.querySelectorAll('#ptimes input:checked')).map(function (x) { return x.value; });
      saveDraft(f);
    }
    var timer = null;
    app.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(persist, 600); });
    app.addEventListener('change', persist);

    $('send').onclick = function () {
      var f = collect(), e = $('e'), btn = this;
      e.textContent = '';
      for (var i = 0; i < ids.length; i++) if (!f[ids[i]]) { e.textContent = '未入力の項目があります'; $(ids[i]).focus(); return; }
      if (!f.job) { e.textContent = '就職活動の状況を選んでください'; return; }
      if (!/^0\d{9,10}$/.test(f.tel.replace(/[^0-9０-９]/g, '').replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); }))) { e.textContent = '電話番号は半角数字10〜11桁で入力してください'; $('tel').focus(); return; }
      var sl = readSlot();
      if (typeof sl === 'string') { e.textContent = sl; return; }
      if (!f.consent) { e.textContent = '個人情報の取り扱いへの同意が必要です'; return; }
      f.slot = sl.slot; if (sl.phone) f.phone = sl.phone;
      btn.disabled = true; btn.textContent = '送信しています…';
      friendship().then(function (ok) {
        if (!ok) { btn.disabled = false; btn.textContent = '申し込む'; return renderFriendThen(renderForm); }
        return api('apply', { form: f, ch: CH, ev: EV }).then(function (res) {
          if (!res.ok) {
            if (res.slotTaken) { clearDraft(); return load().then(function () { renderChange('お申込みは受け付けました。ただ、選んだ面談の枠が埋まってしまったため、別の枠を選んでください。'); }); }
            if (res.applied) return load().then(route);
            btn.disabled = false; btn.textContent = '申し込む'; e.textContent = res.error; if (res.needFriend) renderFriendThen(renderForm); return;
          }
          clearDraft();
          show('<section class="card center"><div class="ok">✓</div><h1>お申込みを受け付けました</h1>' +
            (res.phone ? '<p>2営業日以内に、ご希望の時間帯に当社からお電話します（5分ほど）。</p>'
              : '<p>カジュアル面談：<b>' + esc(res.casual) + '</b></p><p class="muted">面談のURLは、このLINEにお送りしました。</p>') +
            closeBtn() + '</section>');
        });
      }).catch(function (err) { btn.disabled = false; btn.textContent = '申し込む'; e.textContent = '送信できませんでした。通信状況をご確認のうえ、もう一度お試しください。（' + err.message + '）'; });
    };
  }

  // ---------- 申込済み ----------
  function summaryHtml() {
    var s = state.init.student || {}, ev = (state.init.events || []).filter(function (x) { return x.id === s.eventId; })[0];
    return '<div class="note" style="text-align:left">・イベント：' + esc(ev ? ev.label : '') + '<br>・カジュアル面談：' +
      esc(s.casualDone ? '済み' : (s.method === '電話' ? 'お電話（' + (s.phonePref || '') + '）' : (s.casual || '日程を選んでください'))) + '</div>';
  }
  function renderApplied() {
    show('<section class="card center"><div class="ok">✓</div><h1>お申込み済みです</h1>' + summaryHtml() +
      '<button class="btn" id="chg">日程の変更・キャンセル</button>' + closeBtn() + '</section>');
    $('chg').onclick = function () { renderChange(); };
  }

  // ---------- 日程の変更・キャンセル ----------
  function renderChange(msg) {
    var I = state.init, s = I.student || {};
    if (!I.applied) return renderFriendThen(renderForm);
    var canSlot = !s.casualDone;
    show('<section class="card"><h1>日程の変更・キャンセル</h1>' + (msg ? '<p class="err">' + esc(msg) + '</p>' : '') + summaryHtml() +
      (canSlot ? '<button class="btn" id="m1">カジュアル面談の日程を変える</button>' : '') +
      '<button class="btn sub" id="m2">参加する日を変える</button>' +
      '<button class="btn sub" id="m3">参加をキャンセルする</button>' + closeBtn() + '</section>');
    if (canSlot) $('m1').onclick = changeSlot;
    $('m2').onclick = changeEvent;
    $('m3').onclick = cancelAll;
    if (msg && canSlot) changeSlot(msg);
  }
  function doneScreen(title, body) {
    return load().then(function () {
      show('<section class="card center"><div class="ok">✓</div><h1>' + esc(title) + '</h1>' + (body ? '<p>' + esc(body) + '</p>' : '') + summaryHtml() + '<p class="muted">受付のご連絡を、このLINEにお送りしました。</p>' + closeBtn() + '</section>');
    });
  }
  function changeSlot(msg) {
    var s = state.init.student || {};
    show('<section class="card"><h1>カジュアル面談の日程</h1>' + (typeof msg === 'string' && msg ? '<p class="err">' + esc(msg) + '</p>' : '') +
      '<p class="muted">オンライン15分です。合う日がなければ「合う日がない」を選ぶと、お電話（5分）でご案内します。</p>' + slotPickerHtml() +
      '<button class="btn" id="go">この日程にする</button><button class="btn sub" id="back">戻る</button><p class="err" id="e"></p></section>');
    drawSlots(eventDay(s.eventId));
    $('back').onclick = function () { renderChange(); };
    $('go').onclick = function () {
      var sl = readSlot(), e = $('e'), btn = this;
      if (typeof sl === 'string') { e.textContent = sl; return; }
      btn.disabled = true; btn.textContent = '送信しています…';
      api('change', { what: 'slot', slot: sl.slot, phone: sl.phone }).then(function (res) {
        if (!res.ok) {
          if (res.slotTaken) return load().then(function () { changeSlot(res.error); });
          btn.disabled = false; btn.textContent = 'この日程にする'; e.textContent = res.error; return;
        }
        return doneScreen(res.done === 'phone' ? 'お電話でのご案内に変更しました' : '面談の日程を変更しました', res.done === 'phone' ? '2営業日以内に、当社からお電話します。' : '');
      }).catch(function (err) { btn.disabled = false; btn.textContent = 'この日程にする'; e.textContent = '送信できませんでした（' + err.message + '）'; });
    };
  }
  function changeEvent() {
    var I = state.init, s = I.student || {};
    var others = I.events.filter(function (e) { return e.id !== s.eventId; });
    if (!others.length) { show('<section class="card"><h1>参加する日を変える</h1><p>いま選べるほかの日程はありません。次回の日程が決まりましたら、このLINEでご案内します。</p><button class="btn sub" id="back">戻る</button></section>'); $('back').onclick = function () { renderChange(); }; return; }
    show('<section class="card"><h1>参加する日を変える</h1><select id="ev"><option value="">選んでください</option>' + others.map(function (e) { return '<option value="' + esc(e.id) + '">' + esc(e.label) + '</option>'; }).join('') + '</select>' +
      '<button class="btn" id="go">この日に変える</button><button class="btn sub" id="back">戻る</button><p class="err" id="e"></p></section>');
    $('back').onclick = function () { renderChange(); };
    $('go').onclick = function () {
      var id = $('ev').value, e = $('e'), btn = this;
      if (!id) { e.textContent = '日程を選んでください'; return; }
      btn.disabled = true;
      api('change', { what: 'event', eventId: id, ev: EV }).then(function (res) {
        if (!res.ok) { btn.disabled = false; e.textContent = res.error; return; }
        if (res.needSlot) return load().then(function () { changeSlot('参加する日を変更しました。面談がイベントの日より後になるため、面談の日程も選び直してください。'); });
        return doneScreen('参加する日を変更しました', '');
      }).catch(function (err) { btn.disabled = false; e.textContent = '送信できませんでした（' + err.message + '）'; });
    };
  }
  function cancelAll() {
    show('<section class="card"><h1>参加をキャンセルする</h1><p>イベントとカジュアル面談のご予約を取り消します。よろしいですか。</p>' +
      '<button class="btn" id="go">キャンセルする</button><button class="btn sub" id="back">戻る</button><p class="err" id="e"></p></section>');
    $('back').onclick = function () { renderChange(); };
    $('go').onclick = function () {
      var btn = this; btn.disabled = true;
      api('change', { what: 'cancel' }).then(function (res) {
        if (!res.ok) { btn.disabled = false; $('e').textContent = res.error; return; }
        show('<section class="card center"><div class="ok">✓</div><h1>キャンセルを承りました</h1><p>また別の日程でお会いできればうれしいです。</p>' + closeBtn() + '</section>');
      }).catch(function (err) { btn.disabled = false; $('e').textContent = '送信できませんでした（' + err.message + '）'; });
    };
  }
})();
