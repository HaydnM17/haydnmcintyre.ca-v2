/* <space-scene> — fixed full-viewport three.js backdrop for the revamp:
   a star/triangle constellation you travel through, two undulating wave grids, and the
   HM mark in brass (geometry from favicon.svg) that the camera flies straight through.
   A second, smaller mark hangs off to one side for a page with no hero to fly
   through: same geometry, same brass, passed at a distance rather than through.
   Attributes: scroll (px) · gate (px of scroll at which the camera passes through the mark)
               stars (count) · glow (0–2) · waves (0–2 amplitude) · speed (sway, rad/s)
               aside (1–0 of the side mark, run down as the copy beside it scrolls away)

   The same element also runs small, inside a preview frame, as the space behind
   a capture of this site: put `inset` on it and it sizes itself to the frame
   instead of the window, comes up the first time it is on screen and sleeps
   whenever it is not, and takes its scroll from the reel playing around it
   rather than from the page. The frame tells it which page is up and how far
   that page is scrolling (`reel-slide` and `reel-scroll`, dispatched by
   script.js on the frame), and it flies the camera to match: through the mark
   as the hero scrolls away, past it from the start on the portfolio, with the
   side mark beside that page's opening. `view` is the width of the window the
   capture was taken in, which is what the side mark's clearances are measured
   against, since the copy in the capture is a share of that and not of the frame. */
(function () {
  // The 100vh probe in the page: it does not move when a browser toolbar slides away, unlike window.innerHeight.
  // Touch devices and narrow windows get a lighter scene: tablets stuttered under the full one. Same picture, fewer vertices and stars, one pixel per pixel.
  var LITE_TOUCH = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  var LITE = false;
  var STILL = /[?&]still\b/.test(location.search);
  function stableH() { var p = document.getElementById('vh-probe'); return (p && p.offsetHeight) || window.innerHeight; }
  if (window.customElements.get('space-scene')) return;
  var THREE_SRC = './vendor/three.module.min.js';
  var threeP = null;
  function loadThree() { return threeP || (threeP = import(THREE_SRC)); }

  // three.js is about 190 KB gzipped to draw a backdrop. On a metered or very
  // slow connection that is a bad trade, so it is never asked for: the static
  // brass mark that already covers a machine without WebGL covers this too.
  function tooExpensive() {
    var c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (c) {
      if (c.saveData) return true;
      if (/^(slow-2g|2g)$/.test(c.effectiveType || '')) return true;
    }
    return (navigator.deviceMemory || 8) <= 1;
  }

  // Decoration waits its turn. Without this the preload scanner pulled both
  // vendor files while the stylesheet, the fonts and the first screenshots were
  // still queued, which is the wrong order on a phone: the page is readable
  // before the scene matters.
  // The previews' own scenes are built one at a time, never two at once.
  var warmChain = Promise.resolve();

  function whenIdle(fn) {
    if (window.requestIdleCallback) { requestIdleCallback(fn, { timeout: 1200 }); return; }
    if (document.readyState === 'complete') { setTimeout(fn, 120); return; }
    window.addEventListener('load', function () { setTimeout(fn, 120); }, { once: true });
  }

  var H = [[1,6],[5,6],[5,15],[13,15],[13,6],[17,6],[17,28],[13,28],[13,19],[5,19],[5,28],[1,28]];
  var M = [[21,6],[25,6],[25,7.45],[29.5,15.07],[34,7.45],[34,6],[38,6],[38,28],[34,28],[34,15.31],[29.5,22.93],[25,15.31],[25,28],[21,28]];
  var CX = 19.5, CY = 17, W = 37, HGT = 22, DEPTH = 6.5;
  var GAP_X = -0.5;            // the corridor between the H and the M, in mark units
  var LIFT = 9;                // the mark rides high in frame so the copy sits below it
  var SPAN = 620;              // depth of the star tube that wraps around the camera
  var A_D = 130;               // how far ahead of the camera the side mark hangs at full strength
  var A_PASS = 65;             // how much of that it closes on the way out: it comes at you as it goes
  var A_W = 0.21, A_H = 0.26;  // its size, as a share of the frame (width, and a cap on height)
  var A_X = 0.42, A_Y = 0.2;   // where it sits, as a share of the half frame, right of and above centre
  var A_RISE = 1;              // half frames it climbs on the way out: enough to clear the top
  var A_CLEAR = 718;           // px the copy beside it runs to, plus air: the mark stays clear of that
  var A_MIN = 860;             // narrower than this there is nothing left of the frame worth putting it in
  var R_GATE = 0.9;            // inset: share of a frame height the reel scrolls before the camera is through the mark
  var BRASS = 0xE5B457, BRASS_DIM = 0xB98C33, ELECTRIC = 0x3FD9C0, GROUND = 0x0A100E;
  var PALETTE = [[0.93,0.95,0.93],[0.93,0.95,0.93],[0.93,0.95,0.93],[0.25,0.85,0.75],[0.9,0.71,0.34],[0.2,0.6,0.47]];

  function num(el, name, d) { var v = parseFloat(el.getAttribute(name)); return isNaN(v) ? d : v; }
  // A full turn that lingers facing front and whips through the back.
  function turnOf(phi) { var f = phi - Math.floor(phi), f3 = f * f * f, g3 = (1 - f) * (1 - f) * (1 - f); return Math.PI * 2 * (Math.floor(phi) + f3 / (f3 + g3)); }
  function smooth(x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }
  // The reel scrolls its page with a CSS transition, which costs no script while
  // it runs. To keep the camera on the same curve this evaluates the same
  // cubic-bezier: solve the x polynomial for the parameter, read y off it.
  function bezier(c, x) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    var t = x;
    for (var i = 0; i < 8; i++) {
      var u = 1 - t, bx = 3 * u * u * t * c[0] + 3 * u * t * t * c[2] + t * t * t - x;
      var dx = 3 * u * u * c[0] + 6 * u * t * (c[2] - c[0]) + 3 * t * t * (1 - c[2]);
      if (Math.abs(bx) < 1e-5 || dx === 0) break;
      t = Math.max(0, Math.min(1, t - bx / dx));
    }
    var v = 1 - t;
    return 3 * v * v * t * c[1] + 3 * v * t * t * c[3] + t * t * t;
  }

  class SpaceScene extends HTMLElement {
    static get observedAttributes() { return ['scroll', 'gate', 'stars', 'glow', 'waves', 'speed']; }
    constructor() {
      super();
      this._scroll = 0; this._gate = 1000; this._t = 0; this._raf = 0; this._last = 0; this._d0 = 100; this._z = 0; this._prevZ = 0;
      this._inset = false; this._shown = true; this._h = 1; this._page = 'home'; this._ride = null; this._snap = false;
    }
    connectedCallback() {
      this._inset = this.hasAttribute('inset');
      this.style.cssText += ';display:block;position:' + (this._inset ? 'absolute' : 'fixed') + ';inset:0;pointer-events:none';
      if (this._started) { this._resume(); return; }
      this._started = true;
      // Same signal as a machine with no WebGL, so script.js and the stylesheet
      // need to know nothing about why the scene is not coming.
      if (tooExpensive()) { this._down('space-scene: skipped, data saver or a very slow connection', null, this._inset); return; }
      if (this._inset) { this._watchInset(); return; }
      var self = this;
      whenIdle(function () { self._boot(); });
    }
    _boot() {
      var self = this;
      if (this._booting) return;
      this._booting = true;
      this._initP = this._init().catch(function (e) { self._down('space-scene: WebGL unavailable', e); });
    }
    // Inset: nothing is built until the frame can actually be seen, so the
    // copy on the page you are not looking at, and the previews far down the
    // one you are, cost nothing until they are reached; out of sight again,
    // the loop stops. The reel around the frame is what says so. It runs only
    // while the frame is on screen, in a panel that has landed, on the page
    // that is showing and in a tab that is in front, which is exactly when
    // the scene should run too, so its start and stop wake and sleep this.
    //
    // An observer on the element alone cannot tell: a panel on its way in is
    // a speck at the vanishing point, in the middle of the screen, and counts
    // as on screen from the moment its page shows. The observer is kept only
    // for a frame with no reel running (a still capture), and it looks at the
    // panel's opacity as well, which is how the reel tells landed from far.
    _watchInset() {
      var self = this;
      var frame = this.closest('[data-reel]');
      var panel = this.closest('[data-approach]');
      this._reelOn = false; this._seen = false;
      this._settle();
      this._warmAhead();
      if (frame) {
        frame.addEventListener('reel-start', function () { self._reelOn = true; self._settle(); });
        frame.addEventListener('reel-stop', function () { self._reelOn = false; self._settle(); });
        frame.addEventListener('reel-slide', function (e) {
          self._page = (e.detail && e.detail.page) || 'home';
          self._ride = null;
          self._snap = true;
          if (!self._reelOn) { self._reelOn = true; self._settle(); }
        });
        frame.addEventListener('reel-scroll', function (e) {
          var d = e.detail || {};
          self._ride = { t0: performance.now(), dist: d.distance || 0, dur: Math.max(1, d.duration || 1), ease: d.ease || [0.4, 0, 0.35, 1] };
        });
      }
      if (!('IntersectionObserver' in window)) {
        if (!frame) { this._seen = true; this._settle(); }
        return;
      }
      new IntersectionObserver(function (entries) {
        var on = false;
        entries.forEach(function (en) { on = en.isIntersecting; });
        var o = panel ? parseFloat(panel.style.opacity) : NaN;
        self._seen = on && (isNaN(o) || o >= 0.85);
        self._settle();
      }, { rootMargin: '25%' }).observe(this);
    }
    // Build ahead of time, not when the preview first starts. Building here
    // means a new WebGL context, the mark's geometry, its materials and their
    // shaders, all at once and on the main thread, and two previews start
    // together. Done at the moment the preview started, that froze the whole
    // page, the backdrop included, for about a second as the home Projects
    // panel landed. So once the page's own scene is up, each preview's scene
    // on the page that is showing is built in an idle moment, one after
    // another, with its shaders compiled off the main thread. The loop still
    // only runs while the preview does: _resume keeps an inset asleep until
    // it is shown, so building early costs nothing but the build.
    _warmAhead() {
      var self = this;
      var main = this.closest('main[data-page]');
      var mine = function () {
        return !main || main.getAttribute('data-page') === document.documentElement.getAttribute('data-page');
      };
      var go = function () {
        warmChain = warmChain.then(function () {
          return new Promise(function (done) {
            whenIdle(function () {
              if (!self._renderer && !self._booting) self._boot();
              (self._initP || Promise.resolve()).then(done, done);
            });
          });
        });
      };
      var whenMine = function () {
        if (mine()) { go(); return; }
        // A preview on the other page is built when that page is first shown.
        new MutationObserver(function (_, mo) {
          if (!mine()) return;
          mo.disconnect();
          go();
        }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-page'] });
      };
      // After the page's own scene, so this never competes with the hero.
      var page = document.querySelector('space-scene:not([inset])');
      if (!page || page.hasAttribute('ready') || page.hasAttribute('failed')) { whenMine(); return; }
      page.addEventListener('scene-ready', whenMine, { once: true });
      page.addEventListener('scene-failed', whenMine, { once: true });
    }
    _settle() {
      this._shown = !!(this._reelOn || this._seen);
      if (!this._shown) { this._pause(); return; }
      if (this._renderer) this._resume(); else this._boot();
    }
    _down(msg, e, quiet) {
      // The page's own scene has already said why when this is an inset copy
      // of it skipping for the same reason; one warning is enough.
      if (!quiet) console.warn(msg, e || '');
      this.setAttribute('failed', '');
      this.dispatchEvent(new CustomEvent('scene-failed'));
    }
    disconnectedCallback() { this._pause(); }
    attributeChangedCallback(name) {
      if (name === 'scroll') this._scroll = num(this, 'scroll', 0);
      else if (name === 'gate') this._gate = Math.max(1, num(this, 'gate', 1000));
      else if (name === 'stars') { if (this._THREE) this._buildStars(); }
      else if (name === 'glow') this._applyGlow();
    }

    async _init() {
      var THREE = await loadThree();
      this._THREE = THREE;
      var self = this, inset = this._inset;
      var canvas = document.createElement('canvas');
      canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
      this.appendChild(canvas);
      var renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: STILL });
      renderer.setClearColor(0x000000, 0);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      var scene = new THREE.Scene();
      scene.fog = new THREE.FogExp2(GROUND, 0.0056);
      var camera = new THREE.PerspectiveCamera(24, 1, 0.4, 1400);
      this._renderer = renderer; this._scene = scene; this._camera = camera; this._canvas = canvas;

      // The mark
      function shape(pts) { var s = new THREE.Shape(); pts.forEach(function (pt, i) { var x = pt[0] - CX, y = CY - pt[1]; i ? s.lineTo(x, y) : s.moveTo(x, y); }); s.closePath(); return s; }
      var geo = new THREE.ExtrudeGeometry([shape(H), shape(M)], { depth: DEPTH, bevelEnabled: true, bevelThickness: 0.3, bevelSize: 0.3, bevelSegments: 3, curveSegments: 2 });
      geo.translate(0, 0, -DEPTH / 2);
      var gold = new THREE.MeshStandardMaterial({ color: BRASS, metalness: 0.7, roughness: 0.3, emissive: BRASS_DIM, emissiveIntensity: 0.35 });
      gold.fog = false; gold.name = 'brass';
      var mark = new THREE.Mesh(geo, gold); mark.name = 'mark';
      var haloMat = new THREE.MeshBasicMaterial({ color: BRASS, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, side: THREE.BackSide, depthWrite: false, fog: false });
      var halo = new THREE.Mesh(geo, haloMat); halo.scale.setScalar(1.045); halo.name = 'halo';
      var glowMat = new THREE.SpriteMaterial({ map: this._glowTexture(THREE), transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
      var glow = new THREE.Sprite(glowMat); glow.scale.set(W * 3.2, W * 3.2, 1); glow.position.z = -DEPTH; glow.name = 'glow';
      var lamp = new THREE.PointLight(BRASS, 3200, 0, 2); lamp.position.set(0, 0, 8);
      var logo = new THREE.Group(); logo.add(mark); logo.add(halo); logo.add(glow); logo.add(lamp);
      scene.add(logo);
      this._goldBase = gold.color.clone(); this._logo = logo; this._gold = gold; this._haloMat = haloMat; this._glowMat = glowMat; this._lamp = lamp;

      // The same mark again, small and off to the side, for a page with no hero
      // to fly through. Same geometry and the same brass, but its own materials:
      // it fades as you pass it, and its halo is dialled back so a mark this
      // size does not bloom over the copy beside it.
      var aMat = gold.clone(); aMat.transparent = true; aMat.fog = false;
      var aHaloMat = haloMat.clone();
      var aGlowMat = new THREE.SpriteMaterial({ map: glowMat.map, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
      var aGlow = new THREE.Sprite(aGlowMat); aGlow.scale.set(W * 3.2, W * 3.2, 1); aGlow.position.z = -DEPTH;
      var aHalo = new THREE.Mesh(geo, aHaloMat); aHalo.scale.setScalar(1.045);
      var aside = new THREE.Group();
      aside.add(new THREE.Mesh(geo, aMat)); aside.add(aHalo); aside.add(aGlow);
      aside.name = 'aside'; aside.visible = false;
      scene.add(aside);
      this._aside = aside; this._aMat = aMat; this._aHaloMat = aHaloMat; this._aGlowMat = aGlowMat;

      // Lights: a warm key, cool fill from the teal side, rim from behind
      var key = new THREE.DirectionalLight(0xfff1d6, 2.6); key.position.set(-40, 50, 70); scene.add(key);
      var fill = new THREE.DirectionalLight(ELECTRIC, 0.7); fill.position.set(60, -20, 40); scene.add(fill);
      var rim = new THREE.DirectionalLight(0xffffff, 1.4); rim.position.set(30, 40, -60); scene.add(rim);
      scene.add(new THREE.HemisphereLight(0x3a5a52, 0x05080a, 0.5));

      // Wave grids: a floor and a ceiling, lit by the mark's lamp as you pass it.
      // The inset copies get a coarser mesh: every vertex is moved by script
      // each frame, and there can be several of these running beside the page's own.
      function grid(y) {
        var g = new THREE.PlaneGeometry(820, 460, inset ? 50 : 100, inset ? 28 : 56); g.rotateX(-Math.PI / 2);
        var m = new THREE.MeshStandardMaterial({ color: 0x0c332d, emissive: ELECTRIC, emissiveIntensity: 0.18, wireframe: true, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, roughness: 0.7, metalness: 0.1 });
        var mesh = new THREE.Mesh(g, m); mesh.position.y = y; mesh.userData.base = Float32Array.from(g.attributes.position.array);
        scene.add(mesh); return mesh;
      }
      this._floor = grid(-42); this._floor.material.opacity = 0.14; this._ceil = grid(44); this._ceil.material.opacity = 0.07;

      this._starTex = this._starTexture(THREE);
      this._buildStars();
      this._applyGlow();

      this._frame = function () {
        // An inset copy is the size of the frame it sits in; the page's own is
        // the window. A frame on the page that is not showing measures nothing,
        // and is left as it was until it can be measured.
        var w = inset ? self.clientWidth : window.innerWidth, h = inset ? self.clientHeight : stableH();
        if (!(w > 0 && h > 0)) return;
        self._h = h;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        var tan = Math.tan(camera.fov * Math.PI / 360);
        // mark-h is the mark's share of the frame height (0.4 unless the page
        // asks for a smaller one); frame-y lifts the whole picture by that share
        // of the frame, so a page can hang the mark higher than the middle.
        // Both are the page's own: an inset copy always frames as before.
        var mh = inset ? 0.4 : num(self, 'mark-h', 0.4), fy = inset ? 0 : num(self, 'frame-y', 0);
        self._mh = mh; self._fy = fy;
        var dW = (W / 0.56) / (2 * tan * camera.aspect), dH = (HGT / mh) / (2 * tan);
        self._d0 = Math.max(dW, dH);
        if (fy) camera.setViewOffset(w, h, 0, fy * h, w, h);
        else if (camera.view && camera.view.enabled) camera.clearViewOffset();
        // The side mark is measured off the frame too, so it keeps its share of
        // the screen at any size. The copy beside it runs to a fixed width
        // rather than a share of one, so on a narrow window the mark takes what
        // is left of the frame and sits hard against that copy instead of over it.
        // Inside a preview the copy is a capture scaled into the frame, so the
        // width that matters is the window the capture was taken in.
        var vw = inset ? num(self, 'view', w) : w;
        var aH = A_D * tan, aW = aH * camera.aspect;
        var clear = A_CLEAR / vw, share = Math.min(A_W, 0.95 - clear);
        self._aHalfW = aW; self._aHalfH = aH;
        self._aScale = Math.min((share * 2 * aW) / W, (A_H * 2 * aH) / HGT);
        var half = (self._aScale * W) / (4 * aW);          // its half width, as a share of the frame
        self._aXf = (Math.max(0.5 + A_X / 2 - half, clear) + half - 0.5) * 2;
        self._aRoom = vw >= A_MIN;
        camera.updateProjectionMatrix();
      };
      this._frame();
      var lastW = window.innerWidth, lastH = stableH();
      window.addEventListener('resize', function () {
        // A toolbar sliding away resizes the window without changing 100vh; redrawing for it makes the canvas flicker.
        var nw = window.innerWidth, nh = stableH();
        if (nw === lastW && nh === lastH) return;
        lastW = nw; lastH = nh; self._frame();
      });
      if (inset && 'ResizeObserver' in window) new ResizeObserver(this._frame).observe(this);
      this._reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      document.addEventListener('visibilitychange', function () { document.hidden ? self._pause() : self._resume(); });
      // A preview's scene compiles its shaders now, off the main thread, and
      // draws once so its buffers and textures are already on the GPU. Its
      // first real frame, when the preview starts, then has nothing to build.
      // Shaders compile now and one frame is drawn before the scene says it is ready, so the first
      // real frame has nothing to build. On the page this happens behind the splash screen.
      if (renderer.compileAsync) { try { await renderer.compileAsync(scene, camera); } catch (e) {} }
      renderer.render(scene, camera);
      this._resume();
      this.setAttribute('ready', '');
      this.dispatchEvent(new CustomEvent('scene-ready'));
    }

    _glowTexture(THREE) {
      var c = document.createElement('canvas'); c.width = c.height = 256; var g = c.getContext('2d');
      var r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
      r.addColorStop(0, 'rgba(255,225,160,0.75)'); r.addColorStop(0.25, 'rgba(229,180,87,0.38)'); r.addColorStop(0.6, 'rgba(229,180,87,0.08)'); r.addColorStop(1, 'rgba(229,180,87,0)');
      g.fillStyle = r; g.fillRect(0, 0, 256, 256);
      return new THREE.CanvasTexture(c);
    }
    _starTexture(THREE) {
      // An outlined triangle with a soft core: reads as a dot far away, a glyph up close.
      var c = document.createElement('canvas'); c.width = c.height = 64; var g = c.getContext('2d');
      var r = g.createRadialGradient(32, 34, 0, 32, 34, 30); r.addColorStop(0, 'rgba(255,255,255,0.45)'); r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r; g.fillRect(0, 0, 64, 64);
      g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 4; g.lineJoin = 'round';
      g.beginPath(); g.moveTo(32, 9); g.lineTo(55, 50); g.lineTo(9, 50); g.closePath(); g.stroke();
      return new THREE.CanvasTexture(c);
    }
    _buildStars() {
      var THREE = this._THREE, scene = this._scene;
      if (this._stars) { scene.remove(this._stars); this._stars.geometry.dispose(); }
      var n = Math.max(50, Math.round(num(this, 'stars', 2200)));
      var pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
      for (var i = 0; i < n; i++) {
        pos[i * 3] = (Math.random() - 0.5) * 360; pos[i * 3 + 1] = (Math.random() - 0.5) * 200; pos[i * 3 + 2] = this._z + 20 - Math.random() * SPAN;
        var c = PALETTE[Math.floor(Math.random() * PALETTE.length)], b = 0.55 + Math.random() * 0.45;
        col[i * 3] = c[0] * b; col[i * 3 + 1] = c[1] * b; col[i * 3 + 2] = c[2] * b;
      }
      var g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      var m = new THREE.PointsMaterial({ size: 2.6, map: this._starTex, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
      this._stars = new THREE.Points(g, m); this._stars.name = 'constellation';
      scene.add(this._stars);
    }
    _applyGlow() {
      if (!this._gold) return;
      var k = num(this, 'glow', 1);
      this._gold.emissiveIntensity = 0.42 * k;
      this._haloMat.opacity = 0.2 * k;
      this._glowMat.opacity = 0.85 * k;
      if (this._aMat) this._aMat.emissiveIntensity = 0.42 * k;
      this._lamp.intensity = 3200 * k;
    }
    _wave(mesh, t, camX, camZ) {
      var A = 3.4 * num(this, 'waves', 1);
      mesh.position.x = camX; mesh.position.z = camZ - 200;
      var p = mesh.geometry.attributes.position, arr = p.array, base = mesh.userData.base, gx = mesh.position.x, gz = mesh.position.z;
      for (var i = 0; i < arr.length; i += 3) {
        var wx = base[i] + gx, wz = base[i + 2] + gz;
        arr[i + 1] = A * Math.sin(wx * 0.05 + t * 0.7) * Math.cos(wz * 0.04 - t * 1.1) + 0.6 * A * Math.sin(wz * 0.1 + wx * 0.02 + t * 1.5);
      }
      p.needsUpdate = true;
    }

    _tick(now) {
      var self = this;
      this._raf = requestAnimationFrame(function (t) { self._tick(t); });
      if (!this._renderer) return;
      var dt = this._last ? Math.min((now - this._last) / 1000, 0.05) : 0; this._last = now;
      // Reduced motion and the page's Pause motion button (a paused attribute) both freeze the scene's own time; the scroll-driven camera below still runs.
      var halted = this._reduce || this.hasAttribute('paused');
      if (!halted) this._t += dt;
      var t = this._t;

      // The page changes mark-h and frame-y when it switches between home and
      // the projects page; re-frame on the change only.
      if (!this._inset && (num(this, 'mark-h', 0.4) !== this._mh || num(this, 'frame-y', 0) !== this._fy)) this._frame();

      // Camera: the whole page is one push forward. Lerped so the ride is smooth.
      // Inside a preview the push is the reel's: the page it is showing is a
      // frame tall in its hero, so the mark is passed within that first frame
      // of scroll, and the portfolio slide starts past it the way the real
      // page does. The side mark's strength runs down over the opening half
      // frame of that slide, as script.js does for the page itself.
      var scroll = this._scroll, ar;
      if (this._inset) {
        var gate = Math.max(1, this._h * R_GATE), r = this._ride, s = 0;
        if (r) s = r.dist * bezier(r.ease, (now - r.t0) / r.dur);
        this._gate = gate;
        scroll = s + (this._page === 'portfolio' ? gate * 1.6 : 0);
        ar = this._page === 'portfolio' ? Math.max(0, Math.min(1, 1 - (s / this._h) / 0.5)) : 0;
      } else {
        ar = Math.max(0, Math.min(1, num(this, 'aside', 0)));
      }
      var target = -scroll * (this._d0 / this._gate);
      // First frame lands where it belongs rather than lerping in from the
      // mark: loading /portfolio directly used to fly through it on arrival.
      // A preview cutting to its other page lands the same way, or the cut
      // would fly the camera back through the mark on every crossfade.
      if (!this._placed || this._snap) { this._z = target; this._placed = true; this._snap = false; }
      this._z += (target - this._z) * 0.14;
      var camZ = this._z, cam = this._camera;
      cam.position.set(GAP_X, 0, camZ);
      cam.lookAt(GAP_X, 0, camZ - 10);
      var vel = Math.abs(camZ - this._prevZ) / Math.max(dt, 1e-3); this._prevZ = camZ;

      // The mark sways until the camera is close, then squares up so you fly clean through the gap.
      var e = smooth(-camZ / this._d0), sway = num(this, 'speed', 0.5);
      var logo = this._logo; logo.position.set(0, LIFT, -this._d0);
      // Full turns that linger facing front and whip through the back; the spin winds down
      // and freezes before the square-up begins, so the fly-through target is always stable.
      // Dim the mark as the camera closes on it, so text the page brings in
      // over it (My work, then Skills) stays readable while the mark fills the frame.
      var dim = 1 - 0.6 * smooth(Math.min(1, Math.max(0, (e - 0.5) / 0.4)));
      var gkm = num(this, 'glow', 1);
      this._gold.color.copy(this._goldBase).multiplyScalar(dim);
      this._gold.emissiveIntensity = 0.42 * gkm * dim;
      this._lamp.intensity = 3200 * gkm * dim * dim;
      this._haloMat.opacity = 0.2 * gkm * dim;
      this._glowMat.opacity = 0.85 * gkm * dim;
      var spinGate = 1 - smooth(Math.min(1, e / 0.5));
      this._phi = (this._phi || 0) + (halted ? 0 : dt) * sway * 0.16 * spinGate;
      var turn = turnOf(this._phi);
      if (e > 0.5) { if (this._front == null) this._front = Math.round(turn / (Math.PI * 2)) * Math.PI * 2; } else this._front = null;
      var sq = smooth(Math.max(0, (e - 0.5) / 0.5));
      logo.rotation.y = (this._front == null ? turn : turn + (this._front - turn) * sq) + 0.35 * Math.sin(t * sway) * (1 - e);
      logo.rotation.x = (0.22 + 0.2 * Math.sin(t * sway * 0.7)) * (1 - e);
      logo.rotation.z = 0.16 * Math.sin(t * sway * 0.45 + 1.2) * (1 - e);
      logo.visible = camZ > -this._d0 - 40;

      // The side mark hangs beside the opening screen of a page with no hero,
      // turning the way the big one does, only smaller and lazier. The page
      // hands it a strength that runs down as the copy beside it scrolls away,
      // and it climbs by as much as the page has scrolled, so it leaves the
      // top of the frame with that copy rather than hanging on over the work.
      // The rise tracks the raw strength, so it keeps pace with the scroll;
      // only the fade is eased, and it waits until the mark is well on its way.
      //
      // It closes on the camera the whole time it is leaving, so it swells and
      // swings wide as it fades. The rise is measured out at the distance it
      // started from and then scaled back by how much of that is left, which
      // takes the swell out of the climb alone: it comes at you, but it still
      // goes up the frame at the speed of the copy beside it.
      var aside = this._aside;
      var ak = smooth(Math.min(1, ar / 0.5));
      if (aside) {
        aside.visible = ak > 0.004 && this._aRoom;
        if (aside.visible) {
          var gk = num(this, 'glow', 1);
          this._aMat.opacity = ak;
          this._aHaloMat.opacity = 0.2 * gk * ak;
          this._aGlowMat.opacity = 0.5 * gk * ak;
          this._aPhi = (this._aPhi || 0) + (halted ? 0 : dt) * sway * 0.11;
          var dist = A_D - (1 - ar) * A_PASS, near = dist / A_D;
          aside.scale.setScalar(this._aScale);
          aside.position.set(GAP_X + this._aHalfW * this._aXf, this._aHalfH * (A_Y + (1 - ar) * A_RISE + 0.045 * Math.sin(t * 0.55)) * near, camZ - dist);
          aside.rotation.y = turnOf(this._aPhi);
          aside.rotation.x = 0.16 + 0.12 * Math.sin(t * sway * 0.7);
          aside.rotation.z = 0.1 * Math.sin(t * sway * 0.45 + 1.2);
        }
      }

      // Stars drift toward you even at rest; faster travel makes them bigger, like streaks.
      var arr = this._stars.geometry.attributes.position.array, drift = halted ? 0 : 7 * dt;
      var lo = camZ - SPAN + 20, hi = camZ + 20;
      for (var i = 2; i < arr.length; i += 3) {
        var z = arr[i] + drift;
        if (z > hi) z -= SPAN; else if (z < lo) z += SPAN;
        arr[i] = z;
      }
      this._stars.geometry.attributes.position.needsUpdate = true;
      this._stars.material.size = 2.6 + Math.min(5, vel * 0.03);

      // Lite mode moves the waves every other frame.

      this._n = (this._n || 0) + 1;

      if (true) {

        this._wave(this._floor, t, GAP_X, camZ);

        this._wave(this._ceil, t * 0.8 + 2, GAP_X, camZ);

      }
      this._renderer.render(this._scene, cam);
    }
    _resume() {
      if (this._raf || !this._renderer) return;
      // An inset copy that has scrolled out of view stays asleep, whatever
      // else asks it to wake; the observer brings it back when it is seen.
      if (this._inset && !this._shown) return;
      this._last = 0; var self = this; this._raf = requestAnimationFrame(function (t) { self._tick(t); });
    }
    _pause() { cancelAnimationFrame(this._raf); this._raf = 0; }
  }
  window.customElements.define('space-scene', SpaceScene);
})();
