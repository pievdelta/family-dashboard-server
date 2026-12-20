// Family Dashboard for Samsung TVs (Tizen) and LG TVs (webOS). The LG app
// (lg-tv/) is built from these same files.
//
// 1. Finds the family's Family Dashboard Server: the last one it used, or by
//    asking every address on this TV's network (port 3000) for /api/hello, the
//    same question the phone apps ask. Or the person types the address.
// 2. Shows the server's TV page (/tv) full screen in a frame. That page does
//    everything else, with the remote, exactly as in a TV's browser.
// 3. With no server, offers the demo: the app's own copy of the TV page with a
//    made-up family (tv/tv.html?demo=1). This is also what Samsung's reviewers see.
// Back on the dashboard's home screen asks whether to leave (the TV page tells
// this frame with postMessage, since it can't close the app itself).
//
// Plain ES5, so it runs on 2018 TVs (Tizen 4) and newer.
(function () {
  'use strict';

  var DEFAULT_PORT = 3000;
  var KEY = { left: 37, up: 38, right: 39, down: 40, enter: 13, back: 10009, webosBack: 461, esc: 27, bksp: 8 };
  var $ = function (id) { return document.getElementById(id); };
  var stage = $('stage'), setup = $('setup'), title = $('title'), lead = $('lead'), bar = $('bar'),
    barFill = bar.getElementsByTagName('i')[0], choices = $('choices'), entry = $('entry'),
    addrBox = $('addr'), pad = $('pad'), help = $('help'), dash = $('dash'), ask = $('ask'), askChoices = $('askChoices');

  var mode = 'setup';     // setup | entry | dash | ask
  var current = null;     // the server shown ('http://192.168.1.20:3000'), or 'demo'
  var addr = '';          // what's typed on the address screen
  var scanning = 0;       // bumps to cancel an old scan
  var watch = null, misses = 0;

  // ---- the 1920 x 1080 screen, scaled to the TV ------------------------------------------
  function fit() {
    var s = Math.min(window.innerWidth / 1920, window.innerHeight / 1080) || 1;
    stage.style.transform = 'scale(' + s + ')';
  }
  window.addEventListener('resize', fit);
  fit();

  function load(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function save(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* private mode */ } }

  // ---- the TV ------------------------------------------------------------------------------
  function registerKeys() {
    try {
      var want = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'MediaPlayPause', 'MediaPlay', 'MediaPause',
        'MediaStop', 'MediaTrackNext', 'MediaTrackPrevious', 'MediaFastForward', 'MediaRewind',
        'ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue'];
      var have = {};
      window.tizen.tvinputdevice.getSupportedKeys().forEach(function (k) { have[k.name] = true; });
      want.forEach(function (n) { if (have[n]) { try { window.tizen.tvinputdevice.registerKey(n); } catch (e) { /* skip */ } } });
    } catch (e) { /* not a Samsung TV */ }
  }
  function keepScreenOn() {
    try { window.webapis.appcommon.setScreenSaver(window.webapis.appcommon.AppCommonScreenSaverState.SCREEN_SAVER_OFF); } catch (e) { /* not a Samsung TV */ }
  }
  function exitApp() {
    try { if (window.tizen) return window.tizen.application.getCurrentApplication().exit(); } catch (e) { /* next */ }
    // LG webOS: back to the TV's home screen
    try { if (window.PalmSystem && window.PalmSystem.platformBack) return window.PalmSystem.platformBack(); } catch (e) { /* next */ }
    try { if (window.webOS && window.webOS.platformBack) return window.webOS.platformBack(); } catch (e) { /* next */ }
    window.close();
  }
  function isBack(c) { return c === KEY.back || c === KEY.webosBack; }
  // LG webOS: the TV's own network status (wired first, then Wi-Fi)
  function webosAddress(cb) {
    try {
      if (typeof window.PalmServiceBridge !== 'function') return cb(null);
      var bridge = new window.PalmServiceBridge(), done = false;
      var finish = function (ip) { if (!done) { done = true; cb(ip); } };
      bridge.onservicecallback = function (msg) {
        try {
          var j = JSON.parse(msg), w = j.wired || {}, f = j.wifi || {};
          finish((w.state === 'connected' && w.ipAddress) || (f.state === 'connected' && f.ipAddress) || null);
        } catch (e) { finish(null); }
      };
      bridge.call('luna://com.palm.connectionmanager/getStatus', '{}');
      setTimeout(function () { finish(null); }, 3000);
      window.fdBridge = bridge; // keep it alive until it answers
    } catch (e) { cb(null); }
  }
  // this TV's address on the home network, like 192.168.1.37
  function myAddress(cb) {
    if (window.FD_TEST_IP !== undefined) return cb(window.FD_TEST_IP);
    try { var ip = window.webapis.network.getIp(); if (ip && ip !== '0.0.0.0') return cb(ip); } catch (e) { /* next way */ }
    if (!window.tizen) return webosAddress(cb);
    var tries = ['ETHERNET_NETWORK', 'WIFI_NETWORK'];
    (function next() {
      var p = tries.shift();
      if (!p) return cb(null);
      try {
        window.tizen.systeminfo.getPropertyValue(p, function (n) {
          if (n && n.ipAddress && n.ipAddress !== '0.0.0.0') cb(n.ipAddress); else next();
        }, next);
      } catch (e) { cb(null); }
    })();
  }

  // ---- "are you a Family Dashboard server?" --------------------------------------------------
  function hello(base, timeout, cb) {
    var x = new XMLHttpRequest(), done = false;
    function finish(v) { if (!done) { done = true; cb(v); } }
    try {
      x.open('GET', base + '/api/hello', true);
      x.timeout = timeout;
      x.onload = function () {
        try { var j = JSON.parse(x.responseText); finish(j && j.app === 'family-dashboard' ? j : null); } catch (e) { finish(null); }
      };
      x.onerror = x.ontimeout = x.onabort = function () { finish(null); };
      x.send();
      setTimeout(function () { try { x.abort(); } catch (e) { /* gone */ } finish(null); }, timeout + 500);
    } catch (e) { finish(null); }
  }

  function portOf(base) { var m = /:(\d+)$/.exec(base || ''); return m ? Number(m[1]) : DEFAULT_PORT; }

  // ask every address on this network; calls back with the servers that answered
  function scan(ip, ports, cb) {
    var run = ++scanning;
    var parts = ip.split('.'), prefix = parts.slice(0, 3).join('.') + '.';
    var todo = [], found = [], active = 0, total, finished = 0, settle = null;
    for (var i = 1; i < 255; i++) {
      if (String(i) === parts[3]) continue;
      for (var p = 0; p < ports.length; p++) todo.push('http://' + prefix + i + ':' + ports[p]);
    }
    total = todo.length;
    function end() { if (run !== scanning) return; scanning++; cb(found); }
    function pump() {
      if (run !== scanning) return;
      while (active < 40 && todo.length) {
        active++;
        (function (base) {
          hello(base, 1800, function (info) {
            active--; finished++;
            barFill.style.width = Math.round(100 * finished / total) + '%';
            if (info) {
              found.push({ base: base, info: info });
              // the rest have a moment to answer too (a second server is rare)
              if (!settle) settle = setTimeout(end, 2000);
            }
            if (!todo.length && !active) end(); else pump();
          });
        })(todo.shift());
      }
    }
    pump();
  }

  // ---- screens ---------------------------------------------------------------------------------
  function button(parent, label, fn, cls) {
    var b = document.createElement('div');
    b.className = 'btn' + (cls ? ' ' + cls : '');
    b.innerHTML = label;
    b.onclick = fn;
    parent.appendChild(b);
    return b;
  }
  function showSetup(t, l, opts) {
    opts = opts || {};
    stopWatch();
    mode = 'setup';
    dash.hidden = true; ask.hidden = true; setup.hidden = false; entry.hidden = true;
    title.textContent = t;
    lead.textContent = l || '';
    bar.style.display = opts.busy ? '' : 'none';
    barFill.style.width = '0';
    choices.innerHTML = '';
    choices.style.display = opts.busy ? 'none' : '';
    help.style.display = opts.help === false ? 'none' : '';
    window.focus();
  }

  function start() {
    var saved = load('fd-server');
    if (!saved) return search();
    showSetup('Connecting to your server…', saved.replace(/^http:\/\//, ''), { busy: true, help: false });
    hello(saved, 4000, function (info) {
      if (info) open(saved); else search(saved);
    });
  }

  function search(saved) {
    showSetup('Looking for your Family Dashboard server…', 'Checking this Wi-Fi network. This takes a few seconds.', { busy: true });
    myAddress(function (ip) {
      if (!ip) return notFound('This TV didn\'t share its network address. Type the server\'s address instead.');
      var ports = [DEFAULT_PORT];
      if (saved && ports.indexOf(portOf(saved)) < 0) ports.unshift(portOf(saved));
      scan(ip, ports, function (found) {
        if (found.length === 1) return open(found[0].base);
        if (found.length > 1) return pickServer(found);
        notFound(null, ip);
      });
    });
  }

  function notFound(why, ip) {
    showSetup('Couldn\'t find your server',
      why || 'Make sure the computer running Family Dashboard Server is on, and on the same network as this TV.');
    var first = button(choices, 'Try again', function () { search(load('fd-server')); });
    button(choices, 'Type the address', function () { typeAddress(ip); });
    button(choices, 'See a demo', function () { open('demo'); });
    focus(first);
  }

  function changeServer() {
    showSetup('Connect to a server', 'Look for it again, or type its address. It\'s on the server\'s setup page.');
    var first = button(choices, 'Look for it', function () { search(load('fd-server')); });
    button(choices, 'Type the address', function () { typeAddress(); });
    button(choices, 'See a demo', function () { open('demo'); });
    focus(first);
  }

  function pickServer(found) {
    showSetup('Which server is yours?', 'More than one Family Dashboard server answered on this network.');
    var first = null;
    found.slice(0, 6).forEach(function (f) {
      var b = button(choices, f.base.replace(/^http:\/\//, '') + (f.info.version ? ' <small>version ' + f.info.version + '</small>' : ''), function () { open(f.base); });
      first = first || b;
    });
    focus(first);
  }

  // ---- typing an address with the remote ---------------------------------------------------------
  function typeAddress(ip) {
    showSetup('Type your server\'s address', 'Like 192.168.1.20 (the port, :3000, is added for you).', { help: false });
    choices.style.display = 'none';
    entry.hidden = false;
    mode = 'entry';
    var saved = (load('fd-server') || '').replace(/^http:\/\//, '').replace(/:3000$/, '');
    addr = saved || (ip ? ip.split('.').slice(0, 3).join('.') + '.' : '');
    drawAddr();
    pad.innerHTML = '';
    '1234567890'.split('').concat(['.', ':']).forEach(function (c) { button(pad, c, function () { typeKey(c); }); });
    button(pad, 'Delete', function () { typeKey('del'); }, 'wide');
    button(pad, 'Back', function () { start2(); }, 'wide');
    button(pad, 'Connect', connectTyped, 'go');
    focus(pad.children[0]);
  }
  function start2() { if (load('fd-server')) changeServer(); else notFound(); }
  function drawAddr() { addrBox.textContent = addr; }
  function typeKey(c) {
    if (c === 'del') addr = addr.slice(0, -1);
    else if (addr.length < 21) addr += c;
    drawAddr();
  }
  function connectTyped() {
    var a = addr.trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
    if (!/^[0-9a-z.\-]+(:\d+)?$/i.test(a)) { lead.textContent = 'That doesn\'t look like an address. It should be like 192.168.1.20'; return; }
    if (!/:\d+$/.test(a)) a += ':' + DEFAULT_PORT;
    var base = 'http://' + a;
    lead.textContent = 'Checking ' + a + '…';
    hello(base, 5000, function (info) {
      if (info) open(base);
      else lead.textContent = 'Nothing answered at ' + a + '. Check the address on the server\'s setup page.';
    });
  }

  // ---- the dashboard -----------------------------------------------------------------------------
  function open(base) {
    current = base;
    if (base !== 'demo') save('fd-server', base);
    mode = 'dash';
    setup.hidden = true; ask.hidden = true; dash.hidden = false;
    dash.src = base === 'demo' ? 'tv/tv.html?demo=1' : base + '/tv';
    keepScreenOn();
    startWatch();
  }
  dash.addEventListener('load', function () { if (mode === 'dash') focusDash(); });
  function focusDash() { try { dash.focus(); dash.contentWindow.focus(); } catch (e) { /* later */ } }

  // if the server stops answering for a couple of minutes, say so instead of a frozen page
  function startWatch() {
    stopWatch();
    misses = 0;
    if (current === 'demo') return;
    watch = setInterval(function () {
      hello(current, 5000, function (info) {
        if (mode !== 'dash' && mode !== 'ask') return;
        misses = info ? 0 : misses + 1;
        if (misses >= 4) lost();
      });
    }, 30000);
  }
  function stopWatch() { if (watch) clearInterval(watch); watch = null; }
  function lost() {
    var was = current;
    showSetup('Lost touch with your server', 'It hasn\'t answered for a couple of minutes. Is its computer on?');
    var first = button(choices, 'Try again', function () {
      title.textContent = 'Connecting…';
      hello(was, 5000, function (info) { if (info) open(was); else search(was); });
    });
    button(choices, 'Look for another', function () { search(was); });
    button(choices, 'See a demo', function () { open('demo'); });
    focus(first);
    // and keep trying quietly, so the dashboard comes back by itself
    var again = setInterval(function () {
      if (mode !== 'setup' || title.textContent.indexOf('Lost') !== 0) return clearInterval(again);
      hello(was, 5000, function (info) { if (info && mode === 'setup') { clearInterval(again); open(was); } });
    }, 30000);
  }

  // the TV page says Back was pressed on its home screen
  window.addEventListener('message', function (e) {
    if (e.data && e.data.fd === 'back' && mode === 'dash') showAsk();
  });

  function showAsk() {
    mode = 'ask';
    ask.hidden = false;
    askChoices.innerHTML = '';
    var first = button(askChoices, 'Leave', exitApp);
    button(askChoices, current === 'demo' ? 'Connect to my server' : 'Change server', function () { save('fd-server', current === 'demo' ? load('fd-server') : null); changeServer(); });
    button(askChoices, 'Stay', closeAsk);
    try { dash.blur(); } catch (e) { /* fine */ }
    window.focus();
    focus(first);
  }
  function closeAsk() { ask.hidden = true; mode = 'dash'; focusDash(); }

  // ---- moving around with the remote ---------------------------------------------------------------
  var focused = null;
  function focus(el) {
    if (focused) focused.className = focused.className.replace(/ ?\bon\b/g, '');
    focused = el;
    if (el) el.className += ' on';
  }
  function visibleButtons() {
    var box = mode === 'ask' ? askChoices : mode === 'entry' ? pad : choices;
    return Array.prototype.slice.call(box.getElementsByClassName('btn'));
  }
  function move(dir) {
    var list = visibleButtons();
    if (!focused || list.indexOf(focused) < 0) return focus(list[0] || null);
    var a = focused.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2, best = null, bestD = Infinity;
    list.forEach(function (b) {
      if (b === focused) return;
      var r = b.getBoundingClientRect(), bx = r.left + r.width / 2, by = r.top + r.height / 2, dx = bx - ax, dy = by - ay;
      if (dir === 'left' && dx >= -1) return;
      if (dir === 'right' && dx <= 1) return;
      if (dir === 'up' && dy >= -1) return;
      if (dir === 'down' && dy <= 1) return;
      var along = dir === 'left' || dir === 'right' ? Math.abs(dx) : Math.abs(dy);
      var across = dir === 'left' || dir === 'right' ? Math.abs(dy) : Math.abs(dx);
      var d = along + across * 3;
      if (d < bestD) { bestD = d; best = b; }
    });
    if (best) focus(best);
  }

  document.addEventListener('keydown', function (e) {
    var c = e.keyCode, k = e.key;
    if (mode === 'dash') {
      // the dashboard lost the remote (it's in the frame): give it back
      if (isBack(c)) showAsk(); else focusDash();
      e.preventDefault();
      return;
    }
    if (isBack(c) || c === KEY.esc || (c === KEY.bksp && mode !== 'entry')) {
      e.preventDefault();
      if (mode === 'ask') return closeAsk();
      if (mode === 'entry') return start2();
      if (current) return open(current); // back to the dashboard it came from
      return exitApp();
    }
    if (c === KEY.left) move('left');
    else if (c === KEY.right) move('right');
    else if (c === KEY.up) move('up');
    else if (c === KEY.down) move('down');
    else if (c === KEY.enter) { if (focused) focused.onclick(); }
    else if (mode === 'entry' && c >= 48 && c <= 57) typeKey(String(c - 48));
    else if (mode === 'entry' && (k === '.' || c === 190)) typeKey('.');
    else if (mode === 'entry' && c === KEY.bksp) typeKey('del');
    else return;
    e.preventDefault();
  });

  registerKeys();
  keepScreenOn();
  document.addEventListener('visibilitychange', function () { if (!document.hidden) keepScreenOn(); });
  start();
})();
