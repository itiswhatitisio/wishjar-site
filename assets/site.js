/* Wishjar landing page: the live jar in the hero. No network use beyond this folder. */
(function () {
  'use strict';

  var doc = document.documentElement;

  // Pre-launch: the App Store button goes nowhere while its href is "#".
  var store = document.querySelector('[data-appstore-link]');
  if (store) {
    store.addEventListener('click', function (e) {
      if (store.getAttribute('href') === '#') e.preventDefault();
    });
  }

  var stage = document.querySelector('[data-jar]');
  if (!stage || !doc.classList.contains('live')) return;
  if (!window.Jar || !window.Matter) { doc.classList.remove('live'); return; }

  // [file, width, height] at 200 px; "photo-" ones are real cut-outs made with the app's method.
  var STICKERS = [
    ['headphones', 200, 181], ['sneakers', 200, 99], ['teddy', 159, 200], ['camera', 200, 137],
    ['plant', 200, 195], ['photo-aloe', 240, 215], ['photo-cup', 240, 213], ['photo-lamp', 104, 240],
    ['mug', 200, 173], ['book', 142, 200], ['vinyl', 200, 153], ['watch', 102, 200],
    ['sunglasses', 200, 83], ['giftbox', 200, 192], ['bicycle', 200, 119], ['guitar', 97, 200],
    ['skateboard', 200, 83], ['candle', 144, 200], ['backpack', 145, 200], ['perfume', 138, 200],
    ['controller', 200, 133], ['tent', 200, 135], ['smartwatch', 108, 200], ['handbag', 194, 200],
    ['puzzle', 190, 200], ['ticket', 200, 125], ['yogamat', 200, 120], ['speaker', 145, 200],
    ['armchair', 200, 194], ['necklace', 175, 200], ['lamp', 165, 200]
  ];

  var dark = window.matchMedia('(prefers-color-scheme: dark)');
  function jarStyle() {
    return dark.matches
      ? { line: '238,235,229', lineA: 0.42, glass: 'rgba(255,255,255,0.03)', shine: 0.12 }
      : { line: '30,29,27', lineA: 0.5, glass: 'rgba(245,243,238,0.6)', shine: 0.95 };
  }

  var tiltBtn = stage.querySelector('[data-act="tilt"]');
  var shakeBtn = stage.querySelector('[data-act="shake"]');

  var jar;
  try {
    jar = Jar.create(stage.querySelector('.jar-live'), {
      style: jarStyle(),
      sizeScale: 1.25,
      // A tap on a sticker sets off a small burst (confetti, firework, sparkles or hearts).
      onTap: function (id) {
        var r = jar.getItemRect(id);
        if (r && window.Party) Party.burst(r.left + r.width / 2, r.top + r.height / 2);
      }
    });
  } catch (err) {
    doc.classList.remove('live');
    return;
  }
  doc.classList.add('jar-ready');
  window.wishjarDemo = jar;

  if (dark.addEventListener) dark.addEventListener('change', function () { jar.setStyle(jarStyle()); });

  // The jar starts part full; "Add a wish" drops the rest in, one tap at a time.
  var START = 20, MOST = 44;
  var pool = STICKERS.slice(), inJar = [], serial = 0;
  for (var i = pool.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1)), t = pool[i]; pool[i] = pool[j]; pool[j] = t;
  }
  function item(s, k) {
    serial += 1;
    return {
      id: s[0] + '-' + serial, img: 'assets/stickers/' + s[0] + '.webp', aspect: s[1] / s[2], shape: 'box',
      want: k % 7 === 0 ? 3 : (k % 3 === 0 ? 2 : 1)
    };
  }
  function nextSticker() {
    var s = pool.shift();
    pool.push(s);
    return s;
  }
  function items() {
    var list = [];
    for (var k = 0; k < START; k++) list.push(item(nextSticker(), k));
    inJar = list.map(function (it) { return it.id; });
    return list;
  }
  function addWish() {
    if (inJar.length >= MOST) jar.remove(inJar.shift());
    var it = item(nextSticker(), serial);
    inJar.push(it.id);
    jar.add(it);
  }

  // Drop the stickers in the first time the jar is on screen; pause while it is not.
  var dropped = false, visible = true;
  function onScreen(on) {
    visible = on;
    if (on && !document.hidden) {
      jar.resume();
      if (!dropped) { dropped = true; jar.setItems(items(), { animate: 'drop' }); planNudge(5200); }
    } else {
      jar.pause();
    }
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (entries) {
      onScreen(entries[entries.length - 1].isIntersecting);
    }, { threshold: 0.15 }).observe(stage);
  } else {
    onScreen(true);
  }
  document.addEventListener('visibilitychange', function () { onScreen(visible); });

  // Until someone touches the jar or a button, the top sticker wiggles now and then.
  var touched = false, nudges = 0, nudgeTimer = null;
  function planNudge(ms) {
    clearTimeout(nudgeTimer);
    if (touched || nudges >= 3) return;
    nudgeTimer = setTimeout(function () {
      if (touched) return;
      if (visible && !document.hidden && jar.nudge()) nudges += 1;
      planNudge(6500);
    }, ms);
  }
  stage.addEventListener('pointerdown', function () { touched = true; clearTimeout(nudgeTimer); }, true);

  stage.querySelector('[data-act="add"]').addEventListener('click', addWish);
  shakeBtn.addEventListener('click', function () { jar.shake(); });

  var canTilt = 'DeviceOrientationEvent' in window && window.matchMedia('(pointer: coarse)').matches;
  if (canTilt) {
    tiltBtn.hidden = false;
    tiltBtn.addEventListener('click', function () {
      if (tiltBtn.getAttribute('aria-pressed') === 'true') {
        jar.disableTilt();
        tiltBtn.setAttribute('aria-pressed', 'false');
        return;
      }
      jar.enableTilt().then(function (ok) {
        if (ok) tiltBtn.setAttribute('aria-pressed', 'true');
        else { tiltBtn.disabled = true; tiltBtn.textContent = 'Tilt is off on this device'; }
      });
    });
  }

  stage.querySelector('.controls').hidden = false;
})();
