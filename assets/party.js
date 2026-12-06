/*
 * Wishjar landing page: a small burst where a sticker is tapped.
 * Four effects, taken in a shuffled order so the same one never comes twice in a row:
 * confetti, firework, sparkles, hearts. The bursts are large on purpose: they spread well
 * past the jar and take a few seconds to fade. Plain DOM + Web Animations; nothing is loaded.
 *
 *   Party.burst(clientX, clientY);
 */
(function () {
  'use strict';

  var COLORS = ['#FF8FA3', '#FFB454', '#FFD84D', '#6ED3A6', '#6DB8F2', '#B79CF2'];
  var MOST = 420;                      // pieces on screen at once
  var layer = null, live = 0, bag = [], last = null;

  function rand(a, b) { return a + Math.random() * (b - a); }
  function pick(list) { return list[Math.floor(Math.random() * list.length)]; }

  function ensureLayer() {
    if (layer) return layer;
    layer = document.createElement('div');
    layer.setAttribute('aria-hidden', 'true');
    layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:50;contain:strict;';
    document.body.appendChild(layer);
    return layer;
  }

  // One piece: css is its look, frames its flight.
  function piece(x, y, css, frames, ms, delay) {
    if (live >= MOST) return;
    var el = document.createElement('i');
    el.style.cssText = 'position:absolute;left:' + x + 'px;top:' + y + 'px;display:block;will-change:transform,opacity;' + css;
    ensureLayer().appendChild(el);
    live += 1;
    frames[0].easing = 'cubic-bezier(0.22, 1, 0.36, 1)';   // fast out of the tap, then an even drift
    var a = el.animate(frames, { duration: ms, delay: delay || 0, easing: 'linear', fill: 'both' });
    function done() { if (el.parentNode) { el.parentNode.removeChild(el); live -= 1; } }
    a.onfinish = done; a.oncancel = done;
  }

  function move(x, y, r, s) { return 'translate(' + x + 'px,' + y + 'px) rotate(' + r + 'deg) scale(' + s + ')'; }

  // Paper pieces fly up and out, then fall.
  function confetti(x, y) {
    for (var i = 0; i < 60; i++) {
      var ang = rand(-Math.PI * 0.97, -Math.PI * 0.03), d = rand(120, 420) * K;
      var dx = Math.cos(ang) * d, dy = Math.sin(ang) * d, spin = rand(-540, 540);
      var w = rand(7, 12), h = rand(10, 18);
      piece(x, y,
        'width:' + w + 'px;height:' + h + 'px;margin:' + (-h / 2) + 'px 0 0 ' + (-w / 2) + 'px;border-radius:2px;background:' + pick(COLORS) + ';',
        [
          { transform: move(0, 0, 0, 0.4), opacity: 1 },
          { transform: move(dx, dy, spin * 0.5, 1), opacity: 1, offset: 0.3 },
          { transform: move(dx * 1.2, dy + rand(160, 300), spin * 0.85, 1), opacity: 1, offset: 0.72 },
          { transform: move(dx * 1.3, dy + rand(380, 620), spin, 0.9), opacity: 0 }
        ], rand(3000, 4200), rand(0, 140));
    }
  }

  // Two rings of dots, one after the other.
  function firework(x, y) {
    [[26, 330, 0], [20, 210, 220], [14, 110, 440]].forEach(function (ring, r) {
      var n = ring[0], color = pick(COLORS), turn = rand(0, Math.PI);
      for (var i = 0; i < n; i++) {
        var ang = turn + (i / n) * Math.PI * 2, d = ring[1] * K * rand(0.9, 1.1);
        var dx = Math.cos(ang) * d, dy = Math.sin(ang) * d;
        piece(x, y,
          'width:9px;height:9px;margin:-4.5px 0 0 -4.5px;border-radius:50%;background:' + (r === 1 ? pick(COLORS) : color) + ';',
          [
            { transform: move(0, 0, 0, 0.3), opacity: 1 },
            { transform: move(dx, dy, 0, 1), opacity: 1, offset: 0.4 },
            { transform: move(dx * 1.06, dy * 1.06 + 30, 0, 0.9), opacity: 0.9, offset: 0.7 },
            { transform: move(dx * 1.1, dy * 1.1 + 110, 0, 0.2), opacity: 0 }
          ], 2800, ring[2]);
      }
    });
  }

  var STAR = 'clip-path:polygon(50% 0,61% 39%,100% 50%,61% 61%,50% 100%,39% 61%,0 50%,39% 39%);';
  // Four-point stars that twinkle and drift up.
  function sparkles(x, y) {
    for (var i = 0; i < 30; i++) {
      var s = rand(14, 34), dx = rand(-340, 340) * K, dy = rand(-360, 160) * K;
      piece(x, y,
        'width:' + s + 'px;height:' + s + 'px;margin:' + (-s / 2) + 'px 0 0 ' + (-s / 2) + 'px;background:' + pick(['#FFD84D', '#FFB454', '#FF8FA3', '#B79CF2']) + ';' + STAR,
        [
          { transform: move(dx * 0.3, dy * 0.3, 0, 0), opacity: 0 },
          { transform: move(dx, dy, 45, 1.15), opacity: 1, offset: 0.3 },
          { transform: move(dx, dy - 14, 70, 0.75), opacity: 0.85, offset: 0.55 },
          { transform: move(dx, dy - 28, 100, 1.05), opacity: 1, offset: 0.75 },
          { transform: move(dx, dy - 50, 135, 0), opacity: 0 }
        ], rand(2400, 3400), rand(0, 700));
    }
  }

  var HEART = 'clip-path:path("M12 21 C5 15 1 11 1 6.5 A5.5 5.5 0 0 1 12 5 A5.5 5.5 0 0 1 23 6.5 C23 11 19 15 12 21 Z");';
  // A few hearts floating up.
  function hearts(x, y) {
    for (var i = 0; i < 22; i++) {
      var dx = rand(-300, 300) * K, up = rand(220, 520), s = rand(0.8, 1.9), tilt = rand(-25, 25);
      piece(x, y,
        'width:24px;height:22px;margin:-11px 0 0 -12px;background:' + pick(['#FF8FA3', '#FF6F91', '#FFB454', '#B79CF2']) + ';' + HEART,
        [
          { transform: move(0, 0, 0, 0.2), opacity: 0 },
          { transform: move(dx * 0.5, -up * 0.35, tilt, s), opacity: 1, offset: 0.25 },
          { transform: move(dx * 0.85, -up * 0.75, -tilt, s), opacity: 1, offset: 0.65 },
          { transform: move(dx, -up, tilt, s * 0.8), opacity: 0 }
        ], rand(3200, 4400), rand(0, 600));
    }
  }

  var K = 1;                           // spread, smaller on narrow screens
  var EFFECTS = [confetti, firework, sparkles, hearts];

  function next() {
    if (!bag.length) {
      bag = EFFECTS.slice();
      for (var i = bag.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1)), t = bag[i]; bag[i] = bag[j]; bag[j] = t;
      }
      if (bag[bag.length - 1] === last && bag.length > 1) bag.unshift(bag.pop());
    }
    last = bag.pop();
    return last;
  }

  window.Party = {
    burst: function (x, y) {
      if (!document.body || typeof document.body.animate !== 'function') return;
      K = Math.max(0.6, Math.min(1, window.innerWidth / 900));
      next()(x, y);
    }
  };
})();
