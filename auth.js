/* TradePulse license login gate (v23).
   Email + license key. Only the SHA-256 hash of the key is embedded —
   the plaintext key never appears in code. Session is remembered in
   localStorage on this device only. */
(function () {
  'use strict';

  var KEY_HASH = '492f050cf68aa66c9934a3fd8d6b65dca607af86dd26561408107799a99b912d';
  var HASH_VERSION = 'lic-v1';
  var SESSION_KEY = 'tradepulse_auth';
  var ATTEMPTS_KEY = 'tradepulse_auth_attempts';
  var MAX_TRIES = 5;
  var LOCK_MS = 60 * 1000;
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function el(id) { return document.getElementById(id); }
  function bn(n) { return String(n).replace(/\d/g, function (d) { return '০১২৩৪৫৬৭৮৯'[d]; }); }

  function validEmail(email) {
    return !!email && email.length <= 254 && EMAIL_RE.test(email) &&
      email.indexOf('..') === -1 && email.charAt(0) !== '.' &&
      email.charAt(email.length - 1) !== '.';
  }

  function readSession() {
    try {
      var s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
      if (s && s.activated === true && s.hashVersion === HASH_VERSION && validEmail(s.email || '')) return s;
    } catch (e) { /* corrupted session -> login again */ }
    return null;
  }

  function readAttempts() {
    try {
      var a = JSON.parse(localStorage.getItem(ATTEMPTS_KEY) || 'null');
      if (a && typeof a.count === 'number') return a;
    } catch (e) { /* ignore */ }
    return { count: 0, lockUntil: 0 };
  }
  function saveAttempts(a) {
    try { localStorage.setItem(ATTEMPTS_KEY, JSON.stringify(a)); } catch (e) { /* ignore */ }
  }

  function sha256Hex(text) {
    if (!window.crypto || !crypto.subtle || !window.TextEncoder) {
      return Promise.reject(new Error('no-crypto'));
    }
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)).then(function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf), function (b) {
        return ('0' + b.toString(16)).slice(-2);
      }).join('');
    });
  }

  var lockTimer = null;

  function setError(msg) {
    var box = el('authError');
    if (!box) return;
    box.textContent = msg || '';
    box.style.display = msg ? 'block' : 'none';
  }

  function paintLock() {
    var a = readAttempts();
    var left = Math.ceil((a.lockUntil - Date.now()) / 1000);
    var btn = el('authBtn'), email = el('authEmail'), key = el('authKey');
    if (left > 0) {
      if (btn) { btn.disabled = true; btn.querySelector('span').textContent = 'অপেক্ষা করুন (' + bn(left) + ' সেকেন্ড)'; }
      if (email) email.disabled = true;
      if (key) key.disabled = true;
      setError('অনেকবার ভুল হয়েছে। ' + bn(left) + ' সেকেন্ড পর আবার চেষ্টা করুন।');
      if (!lockTimer) lockTimer = setInterval(paintLock, 500);
      return true;
    }
    if (lockTimer) { clearInterval(lockTimer); lockTimer = null; }
    if (a.lockUntil) { a.count = 0; a.lockUntil = 0; saveAttempts(a); }
    if (btn) { btn.disabled = false; btn.querySelector('span').textContent = 'লগইন করুন'; }
    if (email) email.disabled = false;
    if (key) key.disabled = false;
    return false;
  }

  function fail(msg) {
    var a = readAttempts();
    a.count = (a.count || 0) + 1;
    if (a.count >= MAX_TRIES) {
      a.lockUntil = Date.now() + LOCK_MS;
      saveAttempts(a);
      paintLock();
      return;
    }
    saveAttempts(a);
    setError(msg + ' (আর ' + bn(MAX_TRIES - a.count) + ' বার চেষ্টা করা যাবে)');
    var card = el('authCard');
    if (card) { card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake'); }
  }

  function showApp(email) {
    var gate = el('authGate');
    if (gate) gate.style.display = 'none';
    document.body.classList.remove('auth-locked');
    ['authChip', 'authAccount'].forEach(function (id) {
      var n = el(id); if (n) n.style.display = '';
    });
    ['authChipEmail', 'authAccountEmail'].forEach(function (id) {
      var n = el(id); if (n) n.textContent = email;
    });
    window.tpAuthEmail = email;
  }

  function showGate() {
    var gate = el('authGate');
    if (gate) gate.style.display = 'flex';
    document.body.classList.add('auth-locked');
    ['authChip', 'authAccount'].forEach(function (id) {
      var n = el(id); if (n) n.style.display = 'none';
    });
    window.tpAuthEmail = null;
    paintLock();
    var email = el('authEmail');
    if (email && !email.disabled) setTimeout(function () { email.focus(); }, 60);
  }

  window.tpLogout = function () {
    try { localStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
    var key = el('authKey');
    if (key) key.value = '';
    setError('');
    showGate();
    window.scrollTo(0, 0);
  };

  function submit(ev) {
    if (ev) ev.preventDefault();
    if (paintLock()) return;
    var email = (el('authEmail').value || '').trim().toLowerCase();
    var key = el('authKey').value || '';
    if (!validEmail(email)) {
      fail('সঠিক ইমেইল দিন — যেমন name@example.com');
      el('authEmail').focus();
      return;
    }
    if (!key.trim()) {
      fail('লাইসেন্স কী দিন। কী ছাড়া অ্যাপ খুলবে না।');
      el('authKey').focus();
      return;
    }
    var btn = el('authBtn');
    btn.disabled = true;
    btn.querySelector('span').textContent = 'যাচাই হচ্ছে…';
    sha256Hex(key.trim()).then(function (hash) {
      btn.disabled = false;
      btn.querySelector('span').textContent = 'লগইন করুন';
      if (hash !== KEY_HASH) {
        el('authKey').value = '';
        fail('লাইসেন্স কী ভুল। সঠিক কী দিয়ে আবার চেষ্টা করুন।');
        el('authKey').focus();
        return;
      }
      saveAttempts({ count: 0, lockUntil: 0 });
      try {
        localStorage.setItem(SESSION_KEY, JSON.stringify({
          email: email, activated: true, hashVersion: HASH_VERSION, at: Date.now()
        }));
      } catch (e) { /* session just will not persist */ }
      setError('');
      el('authKey').value = '';
      showApp(email);
    }).catch(function () {
      btn.disabled = false;
      btn.querySelector('span').textContent = 'লগইন করুন';
      setError('এই ব্রাউজারে নিরাপদ যাচাই (HTTPS) পাওয়া যাচ্ছে না। HTTPS লিংক দিয়ে খুলুন।');
    });
  }

  function init() {
    var form = el('authForm');
    if (form) form.addEventListener('submit', submit);
    var session = readSession();
    if (session) showApp(session.email);
    else showGate();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
