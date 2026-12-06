/*
 * Wishjar - the jar module (landing-page copy of the prototype's jar.js).
 * Changes for the landing page: jar colours come from options (light/dark),
 * a Magic mode (stickers lift into a slowly turning sphere; a touch drops
 * them), and empty glass lets the page scroll on touch screens.
 * Physics (Matter.js, vendor/matter.min.js), DOM rendering of stickers and
 * pointer interaction. Plain script, no modules: defines window.Jar.
 *
 *   var jar = Jar.create(containerEl, { onTap: function (id) {} });
 *
 * See the methods returned at the bottom of create().
 */
(function () {
  'use strict';

  var M = window.Matter;
  if (!M) { console.error('Jar: Matter.js must be loaded before jar.js'); }

  var STEP = 1000 / 60;          // fixed physics step (ms)
  var MAX_V = 24;                // px per step; walls are 90px thick so this cannot tunnel
  var MAX_AV = 0.32;             // rad per step
  var WALL_T = 90;
  var WANT_F = { 1: 1, 2: 1.22, 3: 1.5 };
  var INK = '29,23,48';          // #1D1730 (sticker shadow)
  var SHADOW = 'drop-shadow(0 1.2px 1.6px rgba(' + INK + ',0.26))';
  var STYLE = { line: '30,29,27', lineA: 0.55, glass: 'rgba(255,255,255,0.32)', shine: 0.5 };

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function easeInOut(t) { return 0.5 - 0.5 * Math.cos(Math.PI * clamp(t, 0, 1)); }
  function now() { return performance.now(); }

  /* ---------------------------------------------------------------- geometry */

  // All jar shapes come from this one description, so the drawn glass and
  // the physics walls are the same curve.
  function makeGeometry(W, H) {
    var pad = 3;
    var cx = W / 2;
    var bw = Math.max(40, Math.min(W / 2 - pad, H * 0.37));   // body half width
    var nw = bw * 0.78;                                        // neck half width
    var y0 = Math.round(Math.max(26, H * 0.075));              // rim
    var y1 = y0 + H * 0.03;                                    // end of neck
    var y2 = y1 + H * 0.085;                                   // end of shoulder
    var yb = H - pad;                                          // bottom
    var cr = Math.min(bw * 0.3, (yb - y2) * 0.4);              // bottom corner radius
    var k = 0.55;
    var dy = y2 - y1;
    var g = { W: W, H: H, cx: cx, bw: bw, nw: nw, y0: y0, y1: y1, y2: y2, yb: yb, cr: cr };

    // right half of the outline, rim -> bottom centre, offsets from cx
    var pts = [{ x: nw, y: y0 }, { x: nw, y: y1 }];
    var i, t, u;
    for (i = 1; i <= 16; i++) {
      t = i / 16; u = 1 - t;
      // cubic: (nw,y1) (nw,y1+k dy) (bw,y2-k dy) (bw,y2)
      pts.push({
        x: u * u * u * nw + 3 * u * u * t * nw + 3 * u * t * t * bw + t * t * t * bw,
        y: u * u * u * y1 + 3 * u * u * t * (y1 + k * dy) + 3 * u * t * t * (y2 - k * dy) + t * t * t * y2
      });
    }
    pts.push({ x: bw, y: yb - cr });
    for (i = 1; i <= 12; i++) {
      var a = (i / 12) * Math.PI / 2;
      pts.push({ x: bw - cr + cr * Math.cos(a), y: yb - cr + cr * Math.sin(a) });
    }
    pts.push({ x: 0, y: yb });
    g.pts = pts;

    g.outline = [
      'M', cx - nw, y0, 'L', cx - nw, y1,
      'C', cx - nw, y1 + k * dy, cx - bw, y2 - k * dy, cx - bw, y2,
      'L', cx - bw, yb - cr,
      'A', cr, cr, 0, 0, 0, cx - bw + cr, yb,
      'L', cx + bw - cr, yb,
      'A', cr, cr, 0, 0, 0, cx + bw, yb - cr,
      'L', cx + bw, y2,
      'C', cx + bw, y2 - k * dy, cx + nw, y1 + k * dy, cx + nw, y1,
      'L', cx + nw, y0
    ].map(function (v) { return typeof v === 'number' ? +v.toFixed(2) : v; }).join(' ');
    g.fill = g.outline + ' Z';

    // interior half width at height y (relative to cx)
    g.halfW = function (y) {
      if (y <= y1) return nw;
      if (y >= yb) return 0;
      for (var j = 1; j < pts.length; j++) {
        var p = pts[j - 1], q = pts[j];
        if (y <= q.y && q.y > p.y) {
          var f = (y - p.y) / (q.y - p.y);
          return p.x + (q.x - p.x) * f;
        }
      }
      return 0;
    };

    var area = 0;
    for (var yy = y1; yy < yb; yy += 2) area += 2 * g.halfW(yy + 1) * 2;
    g.area = area;

    // decorative pieces (all derived from the same numbers)
    var rimRy = Math.max(3, nw * 0.045);
    g.rimBack = 'M ' + (cx - nw) + ' ' + y0 + ' A ' + nw + ' ' + rimRy + ' 0 0 1 ' + (cx + nw) + ' ' + y0;
    g.rimFront = 'M ' + (cx - nw) + ' ' + y0 + ' A ' + nw + ' ' + rimRy + ' 0 0 0 ' + (cx + nw) + ' ' + y0;
    var hx = cx - bw + Math.max(10, bw * 0.12);
    var hTop = y2 + (yb - y2) * 0.06, hBot = y2 + (yb - y2) * 0.62;
    g.hl1 = 'M ' + hx + ' ' + hTop + ' L ' + hx + ' ' + hBot;
    g.hl2 = 'M ' + hx + ' ' + (hBot + 14) + ' L ' + hx + ' ' + (hBot + 30);
    var sx = cx + bw - Math.max(9, bw * 0.09);
    g.hl3 = 'M ' + sx + ' ' + (y2 + (yb - y2) * 0.1) + ' L ' + sx + ' ' + (y2 + (yb - y2) * 0.3);
    g.hlW = Math.max(3, bw * 0.03);
    return g;
  }

  // Drawing recipe shared by the SVG and the snapshot canvas.
  function jarLayers(g) {
    return {
      back: [
        { d: g.fill, fill: STYLE.glass },
        { d: g.rimBack, stroke: 'rgba(' + STYLE.line + ',' + (STYLE.lineA * 0.5) + ')', width: 1.4 }
      ],
      front: [
        { d: g.hl1, stroke: 'rgba(255,255,255,' + STYLE.shine + ')', width: g.hlW },
        { d: g.hl2, stroke: 'rgba(255,255,255,' + (STYLE.shine * 0.8) + ')', width: g.hlW },
        { d: g.hl3, stroke: 'rgba(255,255,255,' + (STYLE.shine * 0.7) + ')', width: g.hlW * 0.7 },
        { d: g.outline, stroke: 'rgba(' + STYLE.line + ',' + STYLE.lineA + ')', width: 1.6 },
        { d: g.rimFront, stroke: 'rgba(' + STYLE.line + ',' + STYLE.lineA + ')', width: 1.6 }
      ]
    };
  }

  function svgFor(g, layer) {
    var s = '<svg xmlns="http://www.w3.org/2000/svg" width="' + g.W + '" height="' + g.H +
      '" viewBox="0 0 ' + g.W + ' ' + g.H + '" style="position:absolute;left:0;top:0;overflow:visible;pointer-events:none">';
    layer.forEach(function (p) {
      s += '<path d="' + p.d + '" fill="' + (p.fill || 'none') + '"' +
        (p.stroke ? ' stroke="' + p.stroke + '" stroke-width="' + p.width +
          '" stroke-linecap="round" stroke-linejoin="round"' : '') + '/>';
    });
    return s + '</svg>';
  }

  function drawLayer(ctx, layer) {
    layer.forEach(function (p) {
      var path = new Path2D(p.d);
      if (p.fill) { ctx.fillStyle = p.fill; ctx.fill(path); }
      if (p.stroke) {
        ctx.strokeStyle = p.stroke; ctx.lineWidth = p.width;
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.stroke(path);
      }
    });
  }

  /* ------------------------------------------------------------------ create */

  function create(container, options) {
    options = options || {};
    var Engine = M.Engine, Bodies = M.Bodies, Body = M.Body, Composite = M.Composite,
      Sleeping = M.Sleeping, Constraint = M.Constraint, Query = M.Query;

    var root = document.createElement('div');
    root.className = 'jar-root';
    if (options.style) Object.assign(STYLE, options.style);
    root.style.cssText = 'position:absolute;left:0;top:0;right:0;bottom:0;touch-action:pan-y;' +
      '-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;';
    var backEl = document.createElement('div');
    var layerEl = document.createElement('div');
    layerEl.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;';
    var frontEl = document.createElement('div');
    backEl.style.cssText = frontEl.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;';
    root.appendChild(backEl); root.appendChild(layerEl); root.appendChild(frontEl);
    container.appendChild(root);

    var engine = Engine.create({
      gravity: { x: 0, y: 1, scale: 0.001 },
      enableSleeping: true,
      positionIterations: 10,
      velocityIterations: 8
    });
    var world = engine.world;

    var geo = null, walls = [], base = 40;
    var stickers = new Map();   // id -> sticker
    var dying = [];             // stickers fading out
    var order = [];             // stickers in insertion order (z order)
    var spawnQueue = [];        // { item, at }
    var pendingItems = null;    // setItems called before the container had a size
    var drags = new Map();      // pointerId -> drag
    var running = false, raf = 0, last = 0, acc = 0, stepCount = 0;
    var destroyed = false;
    var tilt = null;            // { tx, ty } target gravity from device
    var lastWakeG = { x: 0, y: 1 };
    var wakeAllFrames = 0;

    /* ---------- sizing */

    function computeBase(n) {
      var N = Math.max(n, 10);
      var F = Math.min(0.72, 0.6 * Math.pow(N / 25, 0.2));
      var s = Math.sqrt(F * geo.area / (N * 1.58 * 1.15));
      return clamp(s * (options.sizeScale || 1), 20, geo.nw * 0.62);
    }

    function dimsFor(item) {
      var L = base * (WANT_F[item.want] || 1);
      if (item.shape === 'circle') return { w: L, h: L };
      var a = clamp(+item.aspect || 1, 0.4, 2.5);
      return { w: L * Math.sqrt(0.8 * a), h: L * Math.sqrt(0.8 / a) };
    }

    function makeBody(shape, w, h, x, y, angle) {
      var opts = {
        restitution: 0.28, friction: 0.35, frictionStatic: 0.55, frictionAir: 0.014,
        density: 0.0015, angle: angle || 0, slop: 0.04
      };
      var b;
      if (shape === 'circle') b = Bodies.circle(x, y, Math.min(w, h) / 2 * 0.97, opts, 28);
      else b = Bodies.rectangle(x, y, w * 0.97, h * 0.97,
        Object.assign(opts, { chamfer: { radius: Math.min(w, h) * 0.16 } }));
      return b;
    }

    /* ---------- walls */

    function buildWalls() {
      if (walls.length) Composite.remove(world, walls);
      walls = [];
      var g = geo, pts = g.pts;
      var wallOpts = { isStatic: true, friction: 0.3, frictionStatic: 0.5, restitution: 0.2 };
      // ext: extra length along the tangent at both ends. Only safe where the
      // interior is convex (lower shoulder, sides, corners, bottom), where
      // the extended part lies outside the jar; it closes the joints.
      function seg(p, q, ext) {
        var dx = q.x - p.x, dy = q.y - p.y, L = Math.hypot(dx, dy);
        if (L < 0.01) return;
        var nx = dy / L, ny = -dx / L;           // outward normal for the right side
        var mx = (p.x + q.x) / 2 + nx * WALL_T / 2, my = (p.y + q.y) / 2 + ny * WALL_T / 2;
        var ang = Math.atan2(dy, dx);
        [1, -1].forEach(function (side) {
          walls.push(Bodies.rectangle(g.cx + side * mx, my, L + 2 * (ext || 3), WALL_T,
            Object.assign({ angle: side === 1 ? ang : Math.PI - ang }, wallOpts)));
        });
      }
      // invisible guides above the rim so stickers flung up fall back in
      seg({ x: g.nw, y: g.y0 - g.H * 2.5 }, { x: g.nw, y: g.y0 });
      for (var i = 1; i < pts.length; i++) seg(pts[i - 1], pts[i], i >= 14 ? Math.min(30, g.cr * 0.5) : 3);
      // big backing slabs: anything pushed deep into the thin walls meets a
      // large body whose shortest way out is back inside
      var S = 400, top = g.y2;
      [1, -1].forEach(function (side) {
        walls.push(Bodies.rectangle(g.cx + side * (g.bw + S / 2), (top + g.yb + S) / 2, S, g.yb + S - top, wallOpts));
      });
      walls.push(Bodies.rectangle(g.cx, g.yb + S / 2, g.W + 2 * S, S, wallOpts));
      Composite.add(world, walls);
    }

    function drawJar() {
      var L = jarLayers(geo);
      backEl.innerHTML = svgFor(geo, L.back);
      frontEl.innerHTML = svgFor(geo, L.front);
    }

    function measure() {
      var r = container.getBoundingClientRect();
      return { W: Math.round(r.width), H: Math.round(r.height) };
    }

    /* ---------- stickers */

    function makeSticker(item) {
      var d = dimsFor(item);
      var el = document.createElement('div');
      el.className = 'jar-sticker';
      el.setAttribute('data-id', item.id);
      el.style.cssText = 'position:absolute;left:0;top:0;will-change:transform;opacity:0;touch-action:none;' +
        'width:' + d.w + 'px;height:' + d.h + 'px;';
      var img = document.createElement('img');
      img.alt = '';
      img.draggable = false;
      img.decoding = 'async';
      img.style.cssText = 'display:block;width:100%;height:100%;object-fit:contain;pointer-events:none;' +
        'filter:' + SHADOW + ';-webkit-filter:' + SHADOW + ';';
      img.src = item.img;
      el.appendChild(img);
      return {
        id: item.id, item: item, el: el, img: img, body: null, shape: item.shape === 'circle' ? 'circle' : 'box',
        aspect: item.aspect,
        w: d.w, h: d.h, phys: 1, physTarget: 1, opacity: 0, fadeIn: null, removing: null,
        rx: NaN, ry: NaN, ra: NaN, rs: NaN, ro: NaN
      };
    }

    function attach(st, x, y, angle, scale) {
      st.phys = scale || 1;
      st.body = makeBody(st.shape, st.w * st.phys, st.h * st.phys, x, y, angle);
      st.body.plugin.jarId = st.id;
      Composite.add(world, st.body);
      layerEl.appendChild(st.el);
      stickers.set(st.id, st);
      order.push(st);
    }

    function spawnPoint(st) {
      var g = geo, r = Math.max(st.w, st.h) / 2;
      var span = Math.max(0, g.nw - r - 4);
      var y = g.y0 - r - 6;
      var best = g.cx, bestScore = -1;
      for (var i = 0; i < 7; i++) {
        var x = g.cx + rand(-1, 1) * span * 0.85;
        var score = 1e9;
        order.forEach(function (o) {
          if (!o.body || o === st) return;
          var p = o.body.position;
          if (p.y < y + r * 3) score = Math.min(score, Math.hypot(p.x - x, p.y - y));
        });
        if (score > bestScore) { bestScore = score; best = x; }
      }
      return { x: best, y: y };
    }

    function dropIn(item) {
      var st = makeSticker(item);
      var p = spawnPoint(st);
      attach(st, p.x, p.y, rand(-0.6, 0.6), 1);
      Body.setVelocity(st.body, { x: rand(-0.6, 0.6), y: rand(1.5, 3) });
      Body.setAngularVelocity(st.body, rand(-0.05, 0.05));
      st.fadeIn = now();
      return st;
    }

    function clearAll() {
      drags.forEach(function (d) { endDrag(d, false); });
      drags.clear();
      order.concat(dying).forEach(function (st) {
        if (st.body) Composite.remove(world, st.body);
        if (st.el.parentNode) st.el.parentNode.removeChild(st.el);
      });
      stickers.clear(); order = []; dying = []; spawnQueue = [];
    }

    function wakeAll(frames) {
      order.forEach(function (st) { if (st.body) Sleeping.set(st.body, false); });
      wakeAllFrames = Math.max(wakeAllFrames, frames || 0);
    }

    // re-derive every sticker's size from the current base; animate=false snaps
    function relayout(animate) {
      if (!geo) return;
      base = computeBase(stickers.size + spawnQueue.length);
      order.forEach(function (st) { resizeSticker(st, animate); });
    }

    function resizeSticker(st, animate) {
      var d = dimsFor(st.item);
      var shape = st.item.shape === 'circle' ? 'circle' : 'box';
      var oldLin = Math.sqrt(st.w * st.h) * st.phys;
      var newLin = Math.sqrt(d.w * d.h);
      var shapeChanged = shape !== st.shape || Math.abs(d.w / d.h - st.w / st.h) > 0.01;
      if (!shapeChanged && Math.abs(newLin - Math.sqrt(st.w * st.h)) < 0.05) return;
      st.w = d.w; st.h = d.h;
      st.el.style.width = d.w + 'px'; st.el.style.height = d.h + 'px';
      st.rx = NaN;
      if (shapeChanged) {
        var b = st.body, s0 = animate ? oldLin / newLin : 1;
        var nb = makeBody(shape, d.w * s0, d.h * s0, b.position.x, b.position.y, b.angle);
        nb.plugin.jarId = st.id;
        Body.setVelocity(nb, b.velocity);
        Body.setAngularVelocity(nb, b.angularVelocity);
        Composite.remove(world, b);
        Composite.add(world, nb);
        drags.forEach(function (dr) { if (dr.st === st) { dr.c.bodyB = nb; } });
        st.body = nb; st.shape = shape; st.phys = s0;
      } else if (animate) {
        st.phys = oldLin / newLin;
      } else {
        var k = newLin / oldLin;
        Body.scale(st.body, k, k);
        st.phys = 1;
      }
      st.physTarget = 1;
      wakeAll(30);
    }

    /* ---------- tilt */

    function applyGravity() {
      if (!tilt) return;
      var g = engine.gravity;
      g.x += (tilt.tx - g.x) * 0.12;
      g.y += (tilt.ty - g.y) * 0.12;
      if (Math.hypot(g.x - lastWakeG.x, g.y - lastWakeG.y) > 0.03) {
        lastWakeG = { x: g.x, y: g.y };
        wakeAll(0);
      }
    }

    function onOrientation(e) {
      if (e.beta == null || e.gamma == null) return false;
      var b = e.beta * Math.PI / 180, c = e.gamma * Math.PI / 180;
      var gx = Math.sin(c) * Math.cos(b), gy = Math.sin(b);
      var so = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
      var ra = -so * Math.PI / 180;
      var rx = gx * Math.cos(ra) - gy * Math.sin(ra), ry = gx * Math.sin(ra) + gy * Math.cos(ra);
      var m = Math.hypot(rx, ry);
      var mix = clamp(m / 0.45, 0, 1);
      var dx = m > 1e-3 ? rx / m : 0, dy = m > 1e-3 ? ry / m : 1;
      dx = dx * mix; dy = dy * mix + (1 - mix);
      var ang = Math.atan2(dx, dy);                 // 0 = straight down
      ang = clamp(ang, -1.2, 1.2);                  // never let gravity point out of the opening
      tilt = { tx: Math.sin(ang), ty: Math.cos(ang) };
      return true;
    }

    /* ---------- loop */

    function physicsStep() {
      // drags: keep the target inside the jar
      drags.forEach(function (d) {
        Sleeping.set(d.st.body, false);
        var b = d.st.body, off = d.c.pointB, bd = b.bounds;
        var ex = (bd.max.x - bd.min.x) / 2, ey = (bd.max.y - bd.min.y) / 2;
        var cxT = d.tx - off.x, cyT = d.ty - off.y;
        cyT = clamp(cyT, geo.y0 - geo.H * 0.5, geo.yb - ey);
        var hw = Math.max(0, Math.min(geo.halfW(cyT), geo.halfW(cyT + ey * 0.7)) - ex);
        cxT = clamp(cxT, geo.cx - hw, geo.cx + hw);
        // cap how far ahead of the sticker the target may run, which caps
        // the force a drag can apply (so it cannot crush others through walls)
        var gx = b.position.x + off.x, gy = b.position.y + off.y;
        var tx = cxT + off.x, ty = cyT + off.y, lx = tx - gx, ly = ty - gy, ll = Math.hypot(lx, ly);
        var LEAD = 36;
        if (ll > LEAD) { tx = gx + lx / ll * LEAD; ty = gy + ly / ll * LEAD; }
        d.c.pointA.x = tx; d.c.pointA.y = ty;
      });
      if (wakeAllFrames > 0) { wakeAllFrames--; wakeAll(0); }
      var bodies = order;
      for (var i = 0; i < bodies.length; i++) {
        var b = bodies[i].body;
        if (!b || b.isSleeping) continue;
        var v = b.velocity, sp = Math.hypot(v.x, v.y);
        if (sp > MAX_V) Body.setVelocity(b, { x: v.x / sp * MAX_V, y: v.y / sp * MAX_V });
        if (Math.abs(b.angularVelocity) > MAX_AV) Body.setAngularVelocity(b, clamp(b.angularVelocity, -MAX_AV, MAX_AV));
      }
      // two substeps per 60 Hz step: less penetration under pressure
      Engine.update(engine, STEP / 2);
      Engine.update(engine, STEP / 2);
      stepCount++;
      rescue();
    }

    function inside(p) {
      if (p.y > geo.yb + 2 || p.y < geo.y0 - geo.H * 2.4) return false;
      return Math.abs(p.x - geo.cx) <= geo.halfW(p.y) + 2;
    }

    function rescue() {
      order.forEach(function (st) {
        var b = st.body;
        if (!b || inside(b.position)) return;
        var p = spawnPoint(st);
        Body.setPosition(b, p);
        Body.setVelocity(b, { x: 0, y: 1 });
        Body.setAngularVelocity(b, 0);
        Sleeping.set(b, false);
      });
    }

    function animate(t, dt) {
      var any = false;
      // queued drops
      while (spawnQueue.length && spawnQueue[0].at <= t) {
        var q = spawnQueue.shift();
        if (!stickers.has(q.item.id)) dropIn(q.item);
      }
      order.forEach(function (st) {
        if (st.phys !== st.physTarget) {
          var np = st.phys + (st.physTarget - st.phys) * (1 - Math.exp(-dt / 120));
          if (Math.abs(np - st.physTarget) < 0.003) np = st.physTarget;
          Body.scale(st.body, np / st.phys, np / st.phys);
          st.phys = np; any = true;
        }
      });
      for (var i = dying.length - 1; i >= 0; i--) {
        var st = dying[i], e = easeInOut((t - st.removing) / 320);
        var target = 1 - 0.55 * e;
        if (st.body && target !== st.phys) {
          Body.scale(st.body, target / st.phys, target / st.phys);
          st.phys = target;
        }
        st.opacity = 1 - e; any = true;
        if (e >= 1) {
          if (st.body) Composite.remove(world, st.body);
          if (st.el.parentNode) st.el.parentNode.removeChild(st.el);
          dying.splice(i, 1);
        }
      }
      if (any) wakeAll(20);
    }

    function render(t) {
      var list = order.length && dying.length ? order.concat(dying) : (dying.length ? dying : order);
      for (var i = 0; i < list.length; i++) {
        var st = list[i], b = st.body;
        if (!b) continue;
        if (st.fadeIn != null) {
          var f = (t - st.fadeIn) / 180;
          st.opacity = f >= 1 ? 1 : easeInOut(f);
          if (f >= 1) st.fadeIn = null;
        }
        var x = b.position.x, y = b.position.y, a = b.angle, s = st.phys;
        if (magic.on) {
          var mp = magicPoint(st, i, list.length, t);
          x = mp.x; y = mp.y; a = mp.a; s = mp.s;
        }
        if (Math.abs(x - st.rx) > 0.02 || Math.abs(y - st.ry) > 0.02 || Math.abs(a - st.ra) > 0.0004 ||
          s !== st.rs || st.opacity !== st.ro || st.rx !== st.rx) {
          st.el.style.transform = 'translate3d(' + (x - st.w / 2).toFixed(2) + 'px,' + (y - st.h / 2).toFixed(2) +
            'px,0) rotate(' + a.toFixed(4) + 'rad)' + (s !== 1 ? ' scale(' + s.toFixed(4) + ')' : '');
          if (st.opacity !== st.ro) st.el.style.opacity = st.opacity >= 1 ? '' : st.opacity.toFixed(3);
          st.rx = x; st.ry = y; st.ra = a; st.rs = s; st.ro = st.opacity;
        }
      }
    }

    /* ---------- magic: a slowly turning sphere */

    var magic = { on: false, t0: 0 };
    magic.rot = 0;

    function magicPoint(st, i, n, t) {
      var b = st.body, g = geo;
      var m = easeInOut((t - magic.t0) / 1100);
      var yy = 1 - 2 * (i + 0.5) / n, r = Math.sqrt(Math.max(0, 1 - yy * yy));
      var th = i * 2.39996 + magic.rot;
      var z = r * Math.cos(th);
      var R = Math.min(g.bw, (g.yb - g.y2) / 2) * 0.8 - base * 0.4;
      var tx = g.cx + R * r * Math.sin(th), ty = (g.y2 + g.yb) / 2 + R * yy;
      var ts = 0.7 + 0.3 * (z + 1) / 2;
      st.el.style.zIndex = String(Math.round((z + 1) * 100));
      return {
        x: b.position.x + (tx - b.position.x) * m,
        y: b.position.y + (ty - b.position.y) * m,
        a: b.angle * (1 - m * 0.6),
        s: st.phys + (ts - st.phys) * m
      };
    }

    function setMagic(on) {
      on = !!on;
      if (on === magic.on || !geo) return magic.on;
      var t = now();
      if (on) {
        drags.forEach(function (d) { endDrag(d, false); });
        drags.clear();
        magic.t0 = t; magic.on = true;
      } else {
        // drop from where each sticker is drawn now, at the size it is drawn
        var n = order.length;
        order.forEach(function (st, i) {
          var mp = magicPoint(st, i, n, t);
          Body.setPosition(st.body, { x: mp.x, y: mp.y });
          Body.setAngle(st.body, mp.a);
          Body.scale(st.body, mp.s / st.phys, mp.s / st.phys);
          st.phys = mp.s; st.physTarget = 1;
          Body.setVelocity(st.body, { x: rand(-0.4, 0.4), y: rand(0, 0.6) });
          Body.setAngularVelocity(st.body, rand(-0.03, 0.03));
          st.el.style.zIndex = '';
          st.rx = NaN;
        });
        magic.on = false;
        wakeAll(30);
      }
      if (typeof options.onMagic === 'function') options.onMagic(magic.on);
      return magic.on;
    }

    function setStyle(style) {
      Object.assign(STYLE, style || {});
      if (geo) drawJar();
    }

    function frame(t) {
      if (!running) return;
      raf = requestAnimationFrame(frame);
      if (!geo) return;
      var dt = Math.min(100, t - (last || t)); last = t;
      acc += dt;
      animate(t, dt);
      applyGravity();
      var n = 0;
      if (magic.on) { acc = 0; magic.rot += dt * 0.00032; }
      while (acc >= STEP && n < 4) { physicsStep(); acc -= STEP; n++; }
      if (n === 4) acc = 0;
      render(t);
    }

    /* ---------- layout / resize */

    var lastSize = { W: 0, H: 0 };

    function resize() {
      if (destroyed) return;
      var s = measure();
      if (s.W < 60 || s.H < 80) return;
      if (s.W === lastSize.W && s.H === lastSize.H && geo) return;
      lastSize = s;
      var old = geo;
      geo = makeGeometry(s.W, s.H);
      root.style.width = ''; // fills container through inset
      buildWalls();
      drawJar();
      if (old) {
        var sx = geo.bw / old.bw;
        var sy = (geo.yb - geo.y0) / (old.yb - old.y0);
        order.forEach(function (st) {
          var p = st.body.position;
          Body.setPosition(st.body, { x: geo.cx + (p.x - old.cx) * sx, y: geo.yb - (old.yb - p.y) * sy });
        });
        relayout(false);
        wakeAll(10);
      }
      if (pendingItems) {
        var pi = pendingItems; pendingItems = null;
        setItems(pi.items, pi.opts);
      }
    }

    function settleInvisibly() {
      // scatter items loosely (no overlaps) from the bottom upwards, then let
      // them fall and settle so the pile looks like a natural, tumbled one
      var g = geo, placed = [];
      var list = order.slice().sort(function () { return Math.random() - 0.5; });
      var y = g.yb;
      list.forEach(function (st) {
        var r = Math.hypot(st.w, st.h) / 2 + 2, pos = null;
        for (var tries = 0; tries < 40 && !pos; tries++) {
          var yy = y - r - rand(0, r * 1.5);
          var hw = (yy < g.y1 ? g.nw : Math.min(g.halfW(yy - r * 0.7), g.halfW(yy + r * 0.7))) - r;
          if (hw < 0) continue;
          var xx = g.cx + rand(-hw, hw);
          var ok = placed.every(function (p) { return Math.hypot(p.x - xx, p.y - yy) > p.r + r; });
          if (ok) pos = { x: xx, y: yy, r: r };
          else if (tries % 8 === 7) y -= r * 0.5;
        }
        if (!pos) { y -= r; pos = { x: g.cx + rand(-1, 1) * Math.max(0, g.nw - r), y: Math.min(y, g.y0) - r, r: r }; y = pos.y + r; }
        placed.push(pos);
        Body.setPosition(st.body, { x: pos.x, y: pos.y });
        Body.setAngle(st.body, rand(-0.6, 0.6));
        Body.setVelocity(st.body, { x: 0, y: 0 });
        Body.setAngularVelocity(st.body, 0);
      });
      var calm = 0, steps = 0;
      engine.enableSleeping = false;
      for (var i = 0; i < 900; i++) {
        physicsStep(); steps++;
        var still = order.every(function (s) { return s.body.speed < 0.05 && Math.abs(s.body.angularVelocity) < 0.003; });
        calm = still ? calm + 1 : 0;
        if (i > 60 && calm > 25) break;
      }
      engine.enableSleeping = true;
      settleInvisibly.lastSteps = steps;
      order.forEach(function (s) { Sleeping.set(s.body, true); });
      order.forEach(function (st) { st.opacity = 1; st.fadeIn = null; st.rx = NaN; });
      render(now());
    }

    /* ---------- pointer interaction */

    function localPoint(e) {
      var r = root.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }

    function hitTest(p) {
      var bodies = order.map(function (s) { return s.body; });
      var hits = Query.point(bodies, p);
      if (hits.length) {
        // topmost = latest in z order
        var best = null, bi = -1;
        hits.forEach(function (b) { var i = order.findIndex(function (s) { return s.body === b; }); if (i > bi) { bi = i; best = order[i]; } });
        return best;
      }
      var near = null, nd = 14;
      order.forEach(function (st) {
        var r = Math.min(st.w, st.h) / 2 * st.phys;
        var d = Math.hypot(st.body.position.x - p.x, st.body.position.y - p.y) - r;
        if (d < nd) { nd = d; near = st; }
      });
      return near;
    }

    function onDown(e) {
      if (!geo || (e.pointerType === 'mouse' && e.button !== 0)) return;
      if (magic.on) { setMagic(false); return; }
      var p = localPoint(e);
      var st = hitTest(p);
      if (!st) return;
      for (var it of drags.values()) if (it.st === st) return;
      e.preventDefault();
      try { root.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      var b = st.body;
      Sleeping.set(b, false);
      var c = Constraint.create({
        pointA: { x: p.x, y: p.y }, bodyB: b,
        pointB: { x: p.x - b.position.x, y: p.y - b.position.y },
        stiffness: 0.2, damping: 0.1, length: 0
      });
      Composite.add(world, c);
      var d = {
        id: e.pointerId, st: st, c: c, sx: e.clientX, sy: e.clientY, t0: now(), moved: false,
        tx: p.x, ty: p.y, samples: [{ x: p.x, y: p.y, t: now() }], air: b.frictionAir
      };
      b.frictionAir = 0.06;
      drags.set(e.pointerId, d);
    }

    function onMove(e) {
      var d = drags.get(e.pointerId);
      if (!d) return;
      e.preventDefault();
      var p = localPoint(e), t = now();
      if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 8) d.moved = true;
      d.tx = p.x; d.ty = p.y;
      d.samples.push({ x: p.x, y: p.y, t: t });
      while (d.samples.length > 2 && t - d.samples[0].t > 120) d.samples.shift();
    }

    function endDrag(d, fling) {
      Composite.remove(world, d.c);
      var b = d.st.body;
      b.frictionAir = d.air;
      Sleeping.set(b, false);
      if (fling) {
        var t = now(), s = d.samples, lastS = s[s.length - 1], first = s[0];
        for (var i = 0; i < s.length; i++) if (t - s[i].t <= 100) { first = s[i]; break; }
        var vx = 0, vy = 0;
        if (t - lastS.t < 60 && lastS.t - first.t > 8) {
          vx = (lastS.x - first.x) / (lastS.t - first.t) * STEP;
          vy = (lastS.y - first.y) / (lastS.t - first.t) * STEP;
        } else {
          vx = b.velocity.x; vy = b.velocity.y;
        }
        var sp = Math.hypot(vx, vy);
        if (sp > MAX_V) { vx = vx / sp * MAX_V; vy = vy / sp * MAX_V; }
        Body.setVelocity(b, { x: vx, y: vy });
      }
    }

    function onUp(e) {
      var d = drags.get(e.pointerId);
      if (!d) return;
      drags.delete(e.pointerId);
      try { root.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      var isTap = e.type === 'pointerup' && !d.moved && now() - d.t0 < 300;
      endDrag(d, e.type === 'pointerup' && !isTap);
      if (isTap) {
        Body.setVelocity(d.st.body, { x: 0, y: 0 });
        if (typeof options.onTap === 'function') {
          try { options.onTap(d.st.id); } catch (err) { console.error(err); }
        }
      }
    }

    root.addEventListener('pointerdown', onDown);
    root.addEventListener('pointermove', onMove);
    root.addEventListener('pointerup', onUp);
    root.addEventListener('pointercancel', onUp);
    root.addEventListener('lostpointercapture', onUp);
    root.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    root.addEventListener('dragstart', function (e) { e.preventDefault(); });

    var ro = null;
    if (window.ResizeObserver) {
      ro = new ResizeObserver(function () { requestAnimationFrame(resize); });
      ro.observe(container);
    }

    /* ---------- public API */

    function setItems(items, opts) {
      opts = opts || {};
      items = (items || []).filter(function (it) { return it && it.id != null; });
      if (!geo) { resize(); }
      if (!geo) { pendingItems = { items: items, opts: opts }; return; }
      clearAll();
      base = computeBase(items.length);
      if (opts.animate === 'drop') {
        var t = now(), gap = Math.min(90, 2400 / Math.max(1, items.length));
        items.forEach(function (it, i) { spawnQueue.push({ item: it, at: t + i * gap + rand(0, gap * 0.4) }); });
      } else {
        items.forEach(function (it) {
          var st = makeSticker(it);
          attach(st, geo.cx, geo.yb - 10, 0, 1);
        });
        settleInvisibly();
      }
    }

    function add(item) {
      if (!item || item.id == null) return;
      if (!geo) { if (pendingItems) pendingItems.items.push(item); else pendingItems = { items: [item], opts: { animate: 'none' } }; return; }
      if (stickers.has(item.id)) { update(item); return; }
      var t = now();
      var lastAt = spawnQueue.length ? spawnQueue[spawnQueue.length - 1].at : 0;
      spawnQueue.push({ item: item, at: Math.max(t, lastAt + 80) });
      relayout(true);
    }

    function remove(id, opts) {
      var st = stickers.get(id);
      spawnQueue = spawnQueue.filter(function (q) { return q.item.id !== id; });
      if (!st) return;
      drags.forEach(function (d, k) { if (d.st === st) { endDrag(d, false); drags.delete(k); } });
      stickers.delete(id);
      order.splice(order.indexOf(st), 1);
      var animated = !opts || opts.animate !== false;
      if (animated && running) {
        st.removing = now();
        st.fadeIn = null;
        st.el.style.pointerEvents = 'none';
        dying.push(st);
      } else {
        Composite.remove(world, st.body);
        if (st.el.parentNode) st.el.parentNode.removeChild(st.el);
      }
      relayout(true);
      wakeAll(20);
    }

    function update(item) {
      var st = stickers.get(item && item.id);
      if (!st) {
        spawnQueue.forEach(function (q) { if (q.item.id === item.id) q.item = item; });
        return;
      }
      if (item.img !== st.item.img) st.img.src = item.img;
      st.item = item;
      resizeSticker(st, true);
      wakeAll(20);
    }

    function shake() {
      if (!geo) return;
      if (magic.on) setMagic(false);
      wakeAll(10);
      order.forEach(function (st) {
        var b = st.body;
        var depth = clamp((b.position.y - geo.y2) / (geo.yb - geo.y2), 0, 1);
        Body.setVelocity(b, { x: b.velocity.x + rand(-4, 4), y: -rand(5, 8) - depth * rand(1, 3) });
        Body.setAngularVelocity(b, rand(-0.18, 0.18));
      });
    }

    // A small hop and wiggle of the top sticker: an invitation to touch (landing page).
    function nudge() {
      if (!geo || magic.on || drags.size || spawnQueue.length || !order.length) return false;
      var top = order[0];
      order.forEach(function (st) { if (st.body.position.y < top.body.position.y) top = st; });
      var id = top.item.id;
      wakeAll(50);
      [[0, 0.075, -2.6], [190, -0.085, -1.2], [380, 0.05, 0]].forEach(function (k) {
        setTimeout(function () {
          if (stickers.get(id) !== top || magic.on || drags.size) return;
          Sleeping.set(top.body, false);
          Body.setAngularVelocity(top.body, k[1]);
          if (k[2]) Body.setVelocity(top.body, { x: top.body.velocity.x, y: k[2] });
        }, k[0]);
      });
      return true;
    }

    function enableTilt() {
      return new Promise(function (resolve) {
        var DOE = window.DeviceOrientationEvent;
        if (!DOE || !('ondeviceorientation' in window)) { resolve(false); return; }
        var req;
        try {
          req = typeof DOE.requestPermission === 'function' ? DOE.requestPermission() : Promise.resolve('granted');
        } catch (err) { resolve(false); return; }
        Promise.resolve(req).then(function (state) {
          if (state !== 'granted') { resolve(false); return; }
          if (tiltHandler) { resolve(true); return; }
          var done = false;
          tiltHandler = function (e) {
            if (destroyed) return;
            if (onOrientation(e) && !done) { done = true; resolve(true); }
          };
          window.addEventListener('deviceorientation', tiltHandler);
          setTimeout(function () {
            if (!done) {
              done = true;
              window.removeEventListener('deviceorientation', tiltHandler);
              tiltHandler = null;
              resolve(false);
            }
          }, 1500);
        }, function () { resolve(false); });
      });
    }
    var tiltHandler = null;

    function disableTilt() {
      if (tiltHandler) window.removeEventListener('deviceorientation', tiltHandler);
      tiltHandler = null; tilt = null;
      engine.gravity.x = 0; engine.gravity.y = 1;
      wakeAll(10);
    }

    function getItemRect(id) {
      var st = stickers.get(id);
      if (!st) return null;
      return st.el.getBoundingClientRect();
    }

    function snapshot(opts) {
      opts = opts || {};
      var scale = opts.scale || window.devicePixelRatio || 2;
      if (!geo) resize();
      var g = geo || makeGeometry(Math.max(60, lastSize.W || 390), Math.max(80, lastSize.H || 600));
      // capture state now, draw once images are ready
      var shots = order.concat(dying).filter(function (st) { return st.body; }).map(function (st) {
        return {
          img: st.img, src: st.item.img, x: st.body.position.x, y: st.body.position.y, a: st.body.angle,
          w: st.w, h: st.h, s: st.phys, o: st.opacity, aspect: +st.item.aspect || 0
        };
      });
      function ready(s) {
        return new Promise(function (res) {
          var im = s.img;
          if (im.complete && im.naturalWidth) { res(im); return; }
          var fresh = new Image();
          fresh.onload = function () { res(fresh); };
          fresh.onerror = function () { res(null); };
          fresh.src = s.src;
        });
      }
      return Promise.all(shots.map(ready)).then(function (imgs) {
        var c = document.createElement('canvas');
        c.width = Math.round(g.W * scale); c.height = Math.round(g.H * scale);
        var ctx = c.getContext('2d');
        ctx.scale(scale, scale);
        if (opts.background) { ctx.fillStyle = opts.background; ctx.fillRect(0, 0, g.W, g.H); }
        var L = jarLayers(g);
        drawLayer(ctx, L.back);
        shots.forEach(function (s, i) {
          var im = imgs[i];
          if (!im || s.o <= 0) return;
          var ar = s.aspect || (im.naturalWidth && im.naturalHeight ? im.naturalWidth / im.naturalHeight : 1);
          var dw = s.w, dh = s.w / ar;
          if (dh > s.h) { dh = s.h; dw = s.h * ar; }
          ctx.save();
          ctx.globalAlpha = s.o;
          ctx.translate(s.x, s.y);
          ctx.rotate(s.a);
          ctx.scale(s.s, s.s);
          ctx.shadowColor = 'rgba(' + INK + ',0.26)';
          ctx.shadowBlur = 1.6 * scale * s.s;
          ctx.shadowOffsetY = 1.2 * scale * s.s;
          try { ctx.drawImage(im, -dw / 2, -dh / 2, dw, dh); } catch (err) { /* broken image */ }
          ctx.restore();
        });
        drawLayer(ctx, L.front);
        return c;
      });
    }

    function pause() {
      running = false;
      cancelAnimationFrame(raf);
    }

    function resume() {
      if (running || destroyed) return;
      running = true; last = 0; acc = 0;
      raf = requestAnimationFrame(frame);
    }

    function destroy() {
      pause();
      destroyed = true;
      if (ro) ro.disconnect();
      if (tiltHandler) window.removeEventListener('deviceorientation', tiltHandler);
      clearAll();
      Composite.clear(world, false);
      Engine.clear(engine);
      if (root.parentNode) root.parentNode.removeChild(root);
    }

    resize();
    resume();

    return {
      setItems: setItems,
      add: add,
      remove: remove,
      update: update,
      shake: shake,
      nudge: nudge,
      setMagic: setMagic,
      isMagic: function () { return magic.on; },
      setStyle: setStyle,
      enableTilt: enableTilt,
      disableTilt: disableTilt,
      getItemRect: getItemRect,
      snapshot: snapshot,
      resize: resize,
      pause: pause,
      resume: resume,
      destroy: destroy,
      // for debugging / tests only
      _debug: function () {
        return { engine: engine, geo: geo, base: base, stickers: stickers, order: order, drags: drags };
      }
    };
  }

  window.Jar = { create: create };
})();
