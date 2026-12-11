/* haydnmcintyre.ca v2 behaviour. No dependencies.
   The whole site is one document with two pages in it, one continuous push
   forward through the space scene, and every section arriving from the
   vanishing point as you scroll. Everything below reads scroll position
   once a frame and writes the result; nothing stores scroll state. */
(function () {
  "use strict";

  var doc = document;
  var root = doc.documentElement;
  var win = window;

  /* The browser toolbar on a phone or tablet slides away as you scroll, and window.innerHeight
     follows it. Every scroll distance on this page is measured in screens, so a moving
     innerHeight made the scene jump ahead and the previews snap back. #vh-probe is 100vh,
     which does not move with the toolbar, so it is the screen height used throughout. A resize
     that changes neither the width nor that height is only the toolbar, and is ignored. */
  var vhProbe = doc.getElementById("vh-probe");
  var lvh = function () { return (vhProbe && vhProbe.offsetHeight) || win.innerHeight; };
  var resizeGate = function () {
    var w = win.innerWidth, h = lvh();
    return function () {
      var nw = win.innerWidth, nh = lvh();
      if (nw === w && nh === h) return false;
      w = nw; h = nh; return true;
    };
  };

  var motionQuery = win.matchMedia("(prefers-reduced-motion: reduce)");
  /* Reduced motion pins every panel in place and skips the camera ride.
     ?still does the same on demand, so a headless capture can show every
     section rather than the eight percent specks they are before they land. */
  var capture = /[?&]still\b/.test(location.search);
  var still = motionQuery.matches || capture;
  var isFile = location.protocol === "file:";

  /* ---- Email, assembled at runtime so it is not sitting in the markup ---- */
  var mailUser = "contact";
  var mailHost = ["haydnmcintyre", "ca"].join(".");
  var EMAIL = mailUser + "@" + mailHost;
  doc.querySelectorAll("[data-mail]").forEach(function (el) {
    el.setAttribute("href", "mailto:" + EMAIL);
    if (el.getAttribute("data-mail") === "text") el.textContent = EMAIL;
  });

  var year = doc.getElementById("year");
  if (year) year.textContent = String(new Date().getFullYear());

  /* ---- Pages ------------------------------------------------------------
     Home and Portfolio are both in the document. The head script has already
     picked one from the URL before first paint; this keeps the choice, the
     title and the address bar in step from here on. */
  var pages = {
    home: doc.getElementById("home"),
    portfolio: doc.getElementById("portfolio-page")
  };
  /* Title, description and canonical URL per page. Both pages are one
     document, so switching between them has to move all three or the two
     URLs look like duplicates of each other to a crawler and only one of
     them gets indexed. ?p=portfolio points at the clean /portfolio for the
     same reason. */
  var SITE = "https://haydnmcintyre.ca";
  var meta = {
    home: {
      title: "Haydn McIntyre, Software Developer",
      description: "Haydn McIntyre, a software developer in Niagara, Ontario. Web, mobile, data and game projects with the skills behind each one, plus resume and contact details.",
      canonical: SITE + "/"
    },
    portfolio: {
      title: "Haydn McIntyre, Projects",
      description: "Five projects by Haydn McIntyre across web, mobile, data and games, each with what it does, the skills it highlights, and its code on GitHub.",
      canonical: SITE + "/portfolio"
    }
  };

  var setMeta = function (selector, attr, value) {
    var el = doc.head.querySelector(selector);
    if (el) el.setAttribute(attr, value);
  };

  var applyMeta = function (page) {
    var m = meta[page];
    doc.title = m.title;
    setMeta('link[rel="canonical"]', "href", m.canonical);
    setMeta('meta[name="description"]', "content", m.description);
    setMeta('meta[property="og:title"]', "content", m.title);
    setMeta('meta[property="og:description"]', "content", m.description);
    setMeta('meta[property="og:url"]', "content", m.canonical);
  };

  var current = null;

  var pageFromLocation = function () {
    if (/^\/portfolio\/?$/.test(location.pathname)) return "portfolio";
    if (/[?&]p=portfolio\b/.test(location.search)) return "portfolio";
    return "home";
  };
  var pathFor = function (page, anchor) {
    var base = page === "portfolio" ? "/portfolio" : "/";
    return base + (anchor ? "#" + anchor : "");
  };

  /* Anything that measures itself in pixels has to measure again once its
     page is showing; a hidden page lays out at zero. */
  var onPageShown = [];

  /* Anything that has to reconsider itself when the motion preference flips. */
  var onStillChange = [];

  /* ---- Pause motion -----------------------------------------------------
     One switch for everything that moves on its own: the work wheel's preview
     reels, the screenshot strips' drift, the drifting glows and the 3D
     scene's own motion (WCAG 2.2.2). It is separate from reduced motion,
     which also pins panels in place and skips the camera ride; the scroll
     driven camera keeps working while paused. The choice is kept in
     localStorage. With no saved choice it starts paused only if the visitor
     asked their system for reduced motion. */
  var PAUSE_KEY = "hm-motion";
  var savedChoice = false;
  var paused = motionQuery.matches;
  try {
    var savedMotion = win.localStorage.getItem(PAUSE_KEY);
    if (savedMotion === "paused" || savedMotion === "playing") {
      savedChoice = true;
      paused = savedMotion === "paused";
    }
  } catch (err) { /* storage blocked: the choice just lasts for this visit */ }
  var onPauseChange = [];
  var motionBtn = doc.getElementById("motion-toggle");
  var motionTip = doc.getElementById("motion-tip");
  var applyPause = function () {
    root.classList.toggle("motion-paused", paused);
    /* The scene reads this attribute each frame, the same way it reads reduced motion. */
    doc.querySelectorAll("space-scene").forEach(function (el) {
      if (paused) el.setAttribute("paused", ""); else el.removeAttribute("paused");
    });
    if (motionBtn) motionBtn.setAttribute("aria-pressed", paused ? "true" : "false");
    if (motionTip) motionTip.textContent = paused ? "Play motion" : "Pause motion";
    onPauseChange.forEach(function (fn) { fn(); });
  };
  if (motionBtn) {
    motionBtn.addEventListener("click", function () {
      paused = !paused;
      savedChoice = true;
      try { win.localStorage.setItem(PAUSE_KEY, paused ? "paused" : "playing"); } catch (err) { /* see above */ }
      applyPause();
    });
  }
  if (typeof motionQuery.addEventListener === "function") {
    motionQuery.addEventListener("change", function (e) {
      if (savedChoice) return;
      paused = e.matches;
      applyPause();
    });
  }
  applyPause();

  /* Set by the preview reels once they exist, so the scroll tick can start
     them the moment their panel finishes arriving. */
  var syncReels = null;

  /* Set by the section arrows once they exist, so the same tick decides which
     of the two still has somewhere to go. */
  var syncJump = null;

  var show = function (page) {
    if (page === current) return false;
    current = page;
    root.setAttribute("data-page", page);
    applyMeta(page);
    onPageShown.forEach(function (fn) { fn(); });
    return true;
  };

  /* A section's box begins at its top padding, and that padding is large on
     purpose: 260px everywhere, and a third of a screen above Websites so it is
     nowhere near the opening. Aiming at the box therefore stopped a screen or
     two short of the thing being linked to, worst of all for Websites. Aim at
     the panel that holds the content instead, and leave the fixed header its
     own height plus a little air. The nav links and the section arrows both
     land here, so there is one answer to where a section starts. */
  var HEAD_CLEAR = 110;

  var anchorTop = function (el) {
    if (!el) return 0;
    /* The panel carries a 3D transform until it lands, and a rect is the
       transformed box, so it cannot be measured directly. Its offsetTop is
       layout and is not affected, so read it off the section, which is
       never transformed. The scroll tick does the same thing. */
    var panel = el.querySelector(":scope > .approach");
    var base = el.getBoundingClientRect().top + win.scrollY;
    var top = base + (panel ? panel.offsetTop : 0);

    /* A panel shorter than the screen gets centred on it rather than parked
       under the header. Landing every section at the same small offset put
       the content hard against the header with all the slack underneath: on
       a 900px screen the services panel sat with 110px over it and 238px
       going spare below, which reads as top-heavy rather than composed.
       A panel taller than the screen has no middle to sit in, so it keeps
       the header clearance and starts at the top as before. */
    var h = panel ? panel.offsetHeight : 0;
    var lead = h && h < lvh()
      ? Math.max(HEAD_CLEAR, (lvh() - h) / 2)
      : HEAD_CLEAR;

    return Math.max(0, top - lead);
  };

  var scrollToAnchor = function (anchor, instant) {
    var el = anchor ? doc.getElementById(anchor) : null;
    win.scrollTo({ top: anchorTop(el), behavior: still || instant ? "auto" : "smooth" });
  };

  /* Prevents the default, sets the page, then after a frame scrolls to the
     anchor. The frame matters: the new page has to lay out before its
     anchor has a position. */
  /* A new view has to be announced, and keyboard focus should start in it:
     the heading takes focus (it carries tabindex="-1" and no ring) without
     scrolling, so the scroll below stays in charge of the position. */
  var focusView = function (page) {
    var h = pages[page] && pages[page].querySelector("h1");
    if (h) h.focus({ preventScroll: true });
  };

  var go = function (page, anchor) {
    var changed = show(page);
    if (!isFile) {
      history.pushState({ page: page, anchor: anchor || "" }, "", pathFor(page, anchor));
    }
    /* The dropdown opens on focus as well as hover. Dropping focus closes it. */
    if (doc.activeElement && doc.activeElement.blur) doc.activeElement.blur();
    if (changed) {
      win.requestAnimationFrame(function () { scrollToAnchor(anchor); kick(); focusView(page); });
    } else {
      scrollToAnchor(anchor);
    }
  };

  doc.addEventListener("click", function (e) {
    var a = e.target.closest ? e.target.closest("a[data-go]") : null;
    if (!a || e.defaultPrevented || e.button !== 0) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var parts = a.getAttribute("data-go").split(":");
    e.preventDefault();
    setMenu(false);
    go(parts[0], parts[1] || "");
  });

  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  win.addEventListener("popstate", function () {
    var page = pageFromLocation();
    var changed = show(page);
    var anchor = location.hash.slice(1);
    win.requestAnimationFrame(function () { scrollToAnchor(anchor, true); kick(); if (changed) focusView(page); });
  });

  show(pageFromLocation());

  /* ---- The menu on a narrow screen --------------------------------------
     A panel from the right, holding everything the wide nav can reach. It
     closes on a link, on the scrim, on Escape, and if the window grows wide
     enough for the real nav to come back. */
  var menuBtn = doc.getElementById("menu-toggle");
  var menuPanel = doc.getElementById("mobile-nav");
  var menuScrim = doc.getElementById("nav-scrim");
  /* While the panel is open the page behind it cannot be reached by Tab or a
     screen reader's browse keys, only the panel, the menu button and the
     Pause motion button. */
  var setBehindInert = function (on) {
    doc.querySelectorAll("#content, .jump, .brand").forEach(function (el) {
      if (on) el.setAttribute("inert", ""); else el.removeAttribute("inert");
    });
  };
  /* restore: put focus back on the menu button. Wanted when the menu is
     dismissed (button, scrim, Escape); not when a link inside it has been
     followed, since that moves focus to the new place itself. */
  var setMenu = function (open, restore) {
    if (!menuBtn || !menuPanel || !menuScrim) return;
    menuBtn.setAttribute("aria-expanded", open ? "true" : "false");
    doc.body.classList.toggle("is-locked", open);
    setBehindInert(open);
    if (open) {
      menuPanel.hidden = false;
      menuScrim.hidden = false;
      var firstLink = menuPanel.querySelector("a");
      if (firstLink) firstLink.focus({ preventScroll: true });
      /* A frame between unhiding and the class, or the transition has no
         start state to move from and the panel simply appears. */
      win.requestAnimationFrame(function () {
        menuPanel.classList.add("is-open");
        menuScrim.classList.add("is-open");
      });
    } else {
      if (restore) menuBtn.focus();
      menuPanel.classList.remove("is-open");
      menuScrim.classList.remove("is-open");
      win.setTimeout(function () {
        if (menuBtn.getAttribute("aria-expanded") === "false") {
          menuPanel.hidden = true;
          menuScrim.hidden = true;
        }
      }, 360);
    }
  };
  if (menuBtn && menuPanel && menuScrim) {
    menuBtn.addEventListener("click", function () {
      setMenu(menuBtn.getAttribute("aria-expanded") !== "true", true);
    });
    menuScrim.addEventListener("click", function () { setMenu(false, true); });
    doc.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && menuBtn.getAttribute("aria-expanded") === "true") {
        setMenu(false, true);
      }
    });
    win.addEventListener("resize", function () {
      if (win.innerWidth > 900) setMenu(false);
    }, { passive: true });
  }

  /* The Projects drop-down opens on hover and on focus. Escape closes it while
     the pointer or focus is still on it (WCAG 1.4.13); it comes back when the
     pointer leaves or focus moves away and returns. Focus inside it goes back
     to the Projects link first, so it is not left on a hidden link. */
  var navDrop = doc.querySelector(".nav-drop");
  if (navDrop) {
    doc.addEventListener("keydown", function (e) {
      if (e.key !== "Escape" || navDrop.classList.contains("is-dismissed")) return;
      if (!navDrop.matches(":hover") && !navDrop.matches(":focus-within")) return;
      navDrop.classList.add("is-dismissed");
      var lead = navDrop.firstElementChild;
      if (lead && navDrop.contains(doc.activeElement) && doc.activeElement !== lead) lead.focus();
    });
    navDrop.addEventListener("mouseleave", function () { navDrop.classList.remove("is-dismissed"); });
    navDrop.addEventListener("focusout", function (e) {
      if (!e.relatedTarget || !navDrop.contains(e.relatedTarget)) navDrop.classList.remove("is-dismissed");
    });
  }

  /* ---- Nav highlighting -------------------------------------------------
     The link for wherever you are. On the portfolio page that is Portfolio
     however far you have scrolled; on the home page it follows the section
     in view. The Contact button is left alone, it is already brass. */
  var navLinks = Array.prototype.slice.call(doc.querySelectorAll(".nav a[data-sec]"));
  var setCurrent = function (id) {
    navLinks.forEach(function (a) {
      a.classList.toggle("is-current", a.getAttribute("data-sec") === id);
    });
  };
  var syncCurrent = function () {
    if (current === "portfolio") setCurrent("portfolio");
    else setCurrent(win.scrollY < lvh() * 0.6 ? "top" : "");
  };
  if (navLinks.length && "IntersectionObserver" in win) {
    var spy = new win.IntersectionObserver(function (entries) {
      if (current !== "home") return;
      entries.forEach(function (entry) {
        if (entry.isIntersecting) setCurrent(entry.target.id);
      });
    }, { rootMargin: "-45% 0px -50% 0px", threshold: 0 });
    navLinks.forEach(function (a) {
      var sec = doc.getElementById(a.getAttribute("data-sec"));
      /* Portfolio also names a whole page; only watch it as a section here. */
      if (sec && sec.closest('main[data-page="home"]')) spy.observe(sec);
    });
  }
  onPageShown.push(syncCurrent);
  syncCurrent();

  /* ---- The scene, and the opening ---------------------------------------
     The cover lifts when the scene reports itself ready. A cap on the wait
     means a slow connection or a machine without WebGL still gets in rather
     than staring at the ground colour, and the static mark is only raised
     when the scene has actually said it failed. */
  /* The page's own scene, and not one of the small copies inside the
     previews of this site: those take their scroll from the reel around them. */
  var scene = doc.querySelector("space-scene:not([inset])");
  var fallback = doc.getElementById("mark-fallback");
  var booted = false;
  /* While the splash screen is up the page stays in its boot state, with every entrance paused at its
     first frame, so it all starts fresh the moment the splash lifts. */
  var waitingSplash = false;
  var splashHolds = function () {
    var sp = doc.getElementById("splash");
    if (!sp || sp.style.display === "none") return false;
    if (!waitingSplash) { waitingSplash = true; win.addEventListener("splash-lifted", function () { boot(); }); }
    return true;
  };
  var boot = function () {
    if (booted) return;
    if (splashHolds()) return;
    booted = true;
    win.clearTimeout(bootTimer);
    root.classList.remove("booting");
  };
  var bootTimer = win.setTimeout(boot, 2200);

  if (scene) {
    var sceneUp = function () { root.classList.add("has-scene"); boot(); };
    var sceneDown = function () { root.classList.add("no-scene"); boot(); };
    if (scene.hasAttribute("ready")) sceneUp();
    else if (scene.hasAttribute("failed")) sceneDown();
    scene.addEventListener("scene-ready", sceneUp);
    scene.addEventListener("scene-failed", sceneDown);
  } else {
    boot();
  }

  /* ---- One tick a frame ------------------------------------------------
     Coalesced from scroll, resize and page changes. Drives the camera, the
     hero beats, every approach panel and the nebula tint from scrollY. */
  var hero = doc.getElementById("top");
  var beats = [
    /* element, start, end, lift in px, whether it takes clicks */
    /* Outward from the name: whatever sits furthest from it goes first, so
       the two lines of the title are the last thing left as you approach. */
    [doc.getElementById("hero-ctas"),   0.05, 0.26, 24, true],
    [doc.getElementById("hero-lede"),   0.09, 0.30, 24, false],
    [doc.getElementById("hero-kicker"), 0.13, 0.34, 24, false],
    [doc.getElementById("hero-title"),  0.24, 0.52, 56, false],
    [doc.getElementById("hero-ann"),    0.28, 0.46, 0,  false]
  ];
  var neb = {
    green: doc.getElementById("neb-green"),
    electric: doc.getElementById("neb-electric"),
    brass: doc.getElementById("neb-brass")
  };
  var panels = Array.prototype.slice.call(doc.querySelectorAll("[data-approach]"));

  /* ---- How it works timeline ---------------------------------------------
     Each stop, and each of the two options under the last, is revealed once
     its panel has landed (the panel's own approach writes data-settled) and
     the item itself is on screen. Ordering inside a stop is CSS: the line
     segment after it draws once it has risen. On a wide screen the four stops
     share a row, so they go together and the CSS staggers them along the
     line; on a phone each is revealed as it is scrolled to. Reduced motion
     and ?still show everything at once. The hidden state only exists once
     .is-armed is on, so without this script the timeline is simply drawn. */
  var tlRoot = doc.querySelector("[data-timeline]");
  var tlItems = tlRoot ? Array.prototype.slice.call(tlRoot.querySelectorAll(".stop, .path")) : [];
  var tlWide = win.matchMedia("(min-width: 1180px)");
  var tlLeft = tlItems.length;
  if (tlRoot) tlRoot.classList.add("is-armed");
  var tlShow = function (el) {
    if (el.classList.contains("is-shown")) return;
    el.classList.add("is-shown");
    tlLeft--;
  };
  var syncTimeline = function (vh) {
    if (!tlLeft) return;
    tlItems.forEach(function (el) {
      if (el.classList.contains("is-shown")) return;
      if (still) { tlShow(el); return; }
      var panel = el.closest("[data-approach]");
      if (!panel || panel.dataset.settled !== "1") return;
      var r = el.getBoundingClientRect();
      if (r.top > vh * 0.88 || r.bottom < 0) return;
      tlShow(el);
      /* The options ride with their stop when the stops are in a row. */
      if (tlWide.matches && el.classList.contains("stop-fork")) {
        el.querySelectorAll(".path").forEach(tlShow);
      }
    });
  };


  /* ---- The paragraph you are reading ------------------------------------
     Whichever body paragraph sits over the middle of the screen goes chalk;
     the rest sit back in mist. A column of copy then reads a line at a time
     as it goes past, rather than all shouting at once. Kickers, the role line
     and the service cells are left out: the services are a grid, so several
     share a height and lighting one of them says nothing. */
  var litParas = Array.prototype.slice.call(
    doc.querySelectorAll(".prose p:not(.kicker):not(.role), .blurb")
  );
  var litNow = null;
  var lightParagraphs = function (vh) {
    var mid = vh / 2;
    var best = null;
    /* Nothing is lit unless something is genuinely near the middle, so the
       hero and the big empty runs between sections leave the copy alone. */
    var bestD = vh * 0.35;
    litParas.forEach(function (para) {
      /* offsetParent is null on the page you are not looking at. */
      if (!para.offsetParent) return;
      var r = para.getBoundingClientRect();
      /* Distance to the nearest edge, so a paragraph tall enough to span the
         middle counts as nought rather than being measured from its centre. */
      var d = mid < r.top ? r.top - mid : (mid > r.bottom ? mid - r.bottom : 0);
      if (d < bestD) { bestD = d; best = para; }
    });
    if (best === litNow) return;
    if (litNow) litNow.classList.remove("is-lit");
    if (best) best.classList.add("is-lit");
    litNow = best;
  };

  /* How much of the scene's small side mark is left. It belongs to the page
     with no hero, and runs down over the first half screen: the scene climbs it
     by the same amount, so it leaves with the copy it is standing beside.
     Written on the change only, so a still page is not rewriting an attribute. */
  var asideAt = null;

  var clamp = function (v) { return Math.max(0, Math.min(1, v)); };
  var ease = function (v) { return v * v * (3 - 2 * v); };   /* smoothstep */
  var PERSP = 1100;
  var raf = 0;

  var skillsAt = null;
  var tick = function () {
    raf = 0;
    var vh = lvh();
    var y = win.scrollY;
    var onHome = current === "home" && hero;
    /* A hero with data-gate (the split one on the job portfolio) is no taller
       than the screen, so the fly-through runs over that share of a screen of
       scroll instead of over the hero's own extra height. */
    var heroGate = hero && parseFloat(hero.getAttribute("data-gate"));
    var gate = onHome
      ? (heroGate ? Math.max(1, vh * heroGate) : Math.max(1, hero.offsetHeight - vh))
      : 1000;
    /* The camera must be through the mark before Skills reaches the screen. On a tall, narrow
       screen (a tablet or phone held upright) the wheel section is short, so Skills arrives well before
       0.85 of a screen of scroll: the gate is pulled in to finish with room to spare. */
    if (onHome && heroGate && win.innerHeight > win.innerWidth) {
      var nowMs = Date.now();
      if (!skillsAt || nowMs - skillsAt.t > 500) {
        var sk = doc.getElementById("skills");
        skillsAt = { t: nowMs, top: sk ? sk.offsetTop : 0 };
      }
      if (skillsAt.top) gate = Math.max(vh * 0.3, Math.min(gate, (skillsAt.top - vh) * 0.7));
    }

    /* Without a hero (the portfolio) the camera starts already past the mark,
       so that page gets the smaller one off to the side of its opening screen
       instead, gone with that screen. */
    if (scene) {
      /* The split hero hangs a smaller mark higher in the frame; the projects
         page keeps the scene's own framing. Written on the change only. */
      if (hero) {
        var narrowHero = win.innerWidth < 720 && hero.getAttribute("data-frame-y-narrow");
        var fy = onHome ? (narrowHero || hero.getAttribute("data-frame-y") || "0") : "0";
        var mh = onHome ? (hero.getAttribute("data-mark-h") || "0.4") : "0.4";
        if (scene.getAttribute("frame-y") !== fy) scene.setAttribute("frame-y", fy);
        if (scene.getAttribute("mark-h") !== mh) scene.setAttribute("mark-h", mh);
      }
      scene.setAttribute("gate", String(gate));
      scene.setAttribute("scroll", String(onHome ? y : y + gate * 1.6));
      var a = onHome ? 0 : clamp(1 - (y / vh) / 0.5);
      if (a !== asideAt) {
        asideAt = a;
        scene.setAttribute("aside", a.toFixed(3));
      }
    }

    /* Hero beats fade out in order as you approach the mark. */
    var p = clamp(y / gate);
    if (onHome) {
      beats.forEach(function (b) {
        var el = b[0];
        if (!el) return;
        var k = clamp((p - b[1]) / (b[2] - b[1]));
        el.style.opacity = String(1 - k);
        el.style.transform = "translateY(" + (-b[3] * k).toFixed(1) + "px)";
        if (b[4]) el.style.pointerEvents = k >= 1 ? "none" : "auto";
      });
    }
    if (fallback) fallback.style.opacity = onHome ? String(1 - ease(p)) : "0";

    /* Sections fly in from deep space: small, far back and tilted like a
       crawl, standing upright as they reach you, then sweeping past overhead.
       Layout position is read from the untransformed parent so the projection
       never feeds back into itself. */
    /* The wheel stays in front of an incoming panel until it has mostly scrolled
       away. Otherwise the panel, still faint and far off, is drawn over the
       previews and reads as seeing through them. */
    var wheelSec = doc.getElementById("portfolio");
    var wheelHolds = !!wheelSec && wheelSec.getBoundingClientRect().bottom > vh * 0.12;
    panels.forEach(function (el) {
      var h = el.offsetHeight;
      if (!h) return;   /* on the page that is not showing */
      var top = el.parentElement.getBoundingClientRect().top + el.offsetTop;
      var bottom = top + h;
      var start = parseFloat(el.getAttribute("data-approach")) || 1.7;
      var q = still ? 1 : ease(clamp((vh * start - top) / (vh * (start - 0.3))));
      var x = still ? 0 : ease(clamp((vh * 0.22 - bottom) / (vh * 0.4)));
      /* Arriving it grows from a speck to full size. Leaving it shrinks away
         again rather than swelling overhead: the handoff had it grow to 1.9 on
         the way out, which read as something lunging at you in the corner of
         your eye while it faded. Receding is quieter and says the same thing.  */
      var k = Math.pow(0.08, 1 - q) * (1 - 0.4 * x);   /* 8% far off, 1 landed, 0.6 leaving */
      var z = PERSP * (1 - 1 / k);
      var dy = (1 - q) * (vh * 0.5 - (top + h / 2)) / k;   /* far panels gather at the vanishing point */
      el.style.opacity = String(Math.pow(q, 0.6) * (1 - x));
      el.style.zIndex = wheelHolds ? "1" : String(1 + Math.round(q * 4 + x * 4));

      /* Standing still at full size, drop the transform entirely rather than
         write an identity one. Under perspective the panel keeps a composited
         layer that is re-rasterised every time the transform is rewritten, and
         the preview scrolling inside it flickered the whole way down the page.
         Only written on the change, so this is not a per-frame style write. */
      if (q >= 0.999 && x <= 0.001) {
        if (el.dataset.settled !== "1") {
          el.dataset.settled = "1";
          el.style.transform = "none";
          el.style.willChange = "auto";
        }
      } else {
        if (el.dataset.settled === "1") {
          el.dataset.settled = "";
          el.style.willChange = "transform, opacity";
        }
        el.style.transform =
          "perspective(" + PERSP + "px) translateY(" + dy.toFixed(1) + "px) translateZ(" + z.toFixed(1) + "px)" +
          " rotateX(" + (26 * (1 - q) - 12 * x).toFixed(2) + "deg)";
      }
    });

    syncTimeline(vh);

    /* The nebula shifts tint over the journey: green, then teal, then brass. */
    var total = Math.max(1, root.scrollHeight - vh);
    var P = clamp(y / total);
    if (neb.green) neb.green.style.opacity = String(1 - 0.55 * P);
    if (neb.electric) neb.electric.style.opacity = String(0.55 + 0.45 * Math.sin(P * Math.PI));
    if (neb.brass) neb.brass.style.opacity = String(0.4 + 0.6 * P);

    lightParagraphs(vh);

    /* Which arrow still has somewhere to go changes with scroll position and
       with the height of the page, both of which this tick already sees. */
    if (syncJump) syncJump();

    /* A preview only starts once its panel has actually arrived, so its
       scroll is not spent while it is still a speck at the vanishing point. */
    if (syncReels) syncReels();
  };

  var kick = function () {
    if (!raf) raf = win.requestAnimationFrame(tick);
  };
  win.addEventListener("scroll", kick, { passive: true });
  var gateKick = resizeGate();
  win.addEventListener("resize", function () { if (gateKick()) kick(); });
  win.addEventListener("load", kick);
  if (typeof motionQuery.addEventListener === "function") {
    motionQuery.addEventListener("change", function (e) { still = e.matches; kick(); onStillChange.forEach(function (fn) { fn(); }); });
  }
  /* One synchronous pass so the first paint already has every panel where
     it belongs, rather than a frame of everything sitting upright. */
  tick();

  /* Entrance animations hand control back to the scroll beats once they
     finish. An animation outranks an inline style for as long as it runs. */
  doc.querySelectorAll("[data-settle]").forEach(function (el) {
    el.addEventListener("animationend", function (e) {
      if (e.target === el) el.style.animation = "none";
    });
  });

  /* Deep links land on their section once the page has laid out. */
  if (location.hash.length > 1) {
    win.addEventListener("load", function () { scrollToAnchor(location.hash.slice(1), true); });
  }

  /* ---- Stepping through the sections ------------------------------------
     A flat chevron at each end of the screen, one section a press. They
     aim where the nav links aim, at the panel rather than at the top of the
     padding above it, so a press lands on the thing and not on the gap. The
     arrow with nowhere left to go is hidden outright rather than dimmed: at
     either end of a page the pair never offers a press that does nothing. */
  (function () {
    var up = doc.getElementById("jump-up");
    var down = doc.getElementById("jump-down");
    if (!up || !down) return;

    /* A landed section sits a pixel or so either side of its own stop, and a
       fractional device pixel ratio widens that. Anything inside this counts
       as already there, so the arrow offers the next one along instead of
       nudging you back onto the section you are looking at. Sections are at
       least a hundred pixels apart, so it cannot skip one. */
    var EPS = 8;

    /* How far the page can actually go. clientHeight, not innerHeight: the
       latter counts the horizontal scrollbar gutter, and the difference is
       enough that a stop clamped with it lands past the real foot of the
       page, which would leave the down arrow lit over a press that cannot
       move anything. */
    var maxScroll = function () {
      return Math.max(0, root.scrollHeight - root.clientHeight);
    };

    /* Every stop on the page showing, in document order. Measured on demand
       rather than cached: sections are never transformed, so this is layout
       the browser is holding anyway, and a cache would only go stale behind
       every image that finishes loading. Clamped to the scrollable range so
       a last section too close to the foot of the page still gets a press
       that goes somewhere. */
    var stops = function () {
      var main = pages[current];
      var out = [];
      if (!main) return out;
      var max = maxScroll();
      Array.prototype.forEach.call(main.children, function (sec) {
        if (sec.tagName !== "SECTION") return;
        /* The work wheel is the bottom half of the opening screen, so it is not a stop of its own: up from Skills goes to the very top. */
        if (sec.id === "portfolio" && sec.classList.contains("work-first")) return;
        out.push(Math.min(anchorTop(sec), max));
        /* On the Projects page every project is a stop, not just every section. */
        Array.prototype.forEach.call(sec.querySelectorAll(":scope > .sec-more"), function (more) {
          out.push(Math.min(anchorTop(more), max));
        });
      });
      return out;
    };

    /* The nearest stop past y in the given direction, or null for none. */
    var beyond = function (list, y, dir) {
      var found = null;
      for (var i = 0; i < list.length; i++) {
        if (dir > 0) {
          if (list[i] > y + EPS) { found = list[i]; break; }
        } else if (list[i] < y - EPS) {
          found = list[i];
        }
      }
      return found;
    };

    var step = function (dir) {
      var to = beyond(stops(), win.scrollY, dir);
      if (to === null) return;
      win.scrollTo({ top: to, behavior: still ? "auto" : "smooth" });
    };

    up.addEventListener("click", function () { step(-1); });
    down.addEventListener("click", function () { step(1); });

    /* Only written on the change. The tick runs this every frame the page
       moves, and setting hidden to what it already is still costs a style
       invalidation. */
    var reveal = function (el, gone) { if (el.hidden !== gone) el.hidden = gone; };

    syncJump = function () {
      var list = stops();
      var y = win.scrollY;
      /* Sitting on the last of the page is its own end, whatever the stops
         say. A section whose own stop is below the foot of the page would
         otherwise keep the arrow lit once you were already as far as the
         page goes. */
      reveal(up, beyond(list, y, -1) === null);
      /* On the split hero the work wheel runs along the foot of the opening
         screen, right where this arrow sits, so it waits until you scroll. */
      var overWheel = current === "home" && splitHero && y < lvh() * 0.4;
      reveal(down, overWheel || y >= maxScroll() - EPS || beyond(list, y, 1) === null);
    };
    var splitHero = doc.querySelector(".hero-split");
    syncJump();
  })();

  /* ---- The rule under a section label -----------------------------------
     Draws itself across once the label is on screen, and stays drawn. */
  (function () {
    var rules = Array.prototype.slice.call(
      doc.querySelectorAll(".prose > .kicker, .pf-head .kicker, .services-grid > header .kicker, .process-grid > header .kicker")
    );
    if (!rules.length) return;
    if (!("IntersectionObserver" in win)) {
      rules.forEach(function (r) { r.classList.add("is-drawn"); });
      return;
    }
    var watch = new win.IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-drawn");
        watch.unobserve(entry.target);
      });
    }, { rootMargin: "0px 0px -12% 0px" });
    rules.forEach(function (r) { watch.observe(r); });
  })();

  /* ---- Decode the captures before their panel arrives -------------------
     A panel at opacity 0 is never painted, so its images are never decoded.
     The first time the Projects panel faded in, all of its captures, several
     of them full-length pages, decoded at once while it was flying in, and
     the main thread that drives the approach stalled: the panel stopped
     mid-flight while the page kept scrolling, then snapped forward. First
     visit only, because after that they are already decoded.

     Each capture is decoded as soon as it has loaded. decode() does the work
     off the main thread and hands back a promise, so this costs the page
     nothing while it runs. It never fetches anything either: images still load
     lazily on their own schedule, which is what keeps the first load light on
     a phone. It only moves the decoding off the moment the panel appears. An
     idle-callback queue was tried first and was far too slow, because the
     scene redraws every frame and leaves almost no idle time. */
  Array.prototype.forEach.call(doc.querySelectorAll("main img"), function (img) {
    var decode = function () { if (img.decode) img.decode().catch(function () {}); };
    if (img.complete && img.naturalWidth) decode();
    else img.addEventListener("load", decode, { once: true });
  });

  /* ---- Lightbox ---------------------------------------------------------
     A capture at full size over the page. Returns focus to whatever opened
     it, which for a carousel is the capture you clicked. */
  var lightbox = (function () {
    var dialog = doc.getElementById("lightbox");
    var big = doc.getElementById("lightbox-img");
    var close = doc.getElementById("lightbox-close");
    if (!dialog || !big || !close || typeof dialog.showModal !== "function") {
      return { open: function () {} };
    }
    var opener = null;

    var shut = function () { if (dialog.open) dialog.close(); };
    close.addEventListener("click", shut);
    /* a click that lands on the dialog itself is a click on the backdrop */
    dialog.addEventListener("click", function (e) { if (e.target === dialog) shut(); });
    /* close is delivered asynchronously, so closing one capture and clicking
       the next in quick succession let this run after the new one had already
       opened: it wiped the image and unlocked the page, leaving an empty
       lightbox over an unscrollable-looking document. If it has been reopened
       by the time this arrives, there is nothing to tidy. */
    dialog.addEventListener("close", function () {
      if (dialog.open) return;
      doc.body.classList.remove("is-locked");
      big.removeAttribute("src");
      big.alt = "";
      if (opener) { opener.focus(); opener = null; }
    });

    return {
      open: function (img, from) {
        if (!img) return;
        opener = from || null;
        big.src = img.currentSrc || img.src;
        big.alt = img.alt || "";
        /* showModal throws if it is already open, which would abort the rest
           of this and leave the previous picture up. */
        if (!dialog.open) dialog.showModal();
        doc.body.classList.add("is-locked");
        close.focus();
      }
    };
  })();

  /* ---- Screenshot carousels ---------------------------------------------
     A slow endless drift. One capture holds the middle at full size; the rest
     sit further back, smaller and dimmer, and slide forward into focus as the
     strip moves. The cells are cloned so the run repeats seamlessly: when the
     scroll passes the end of the first set the position jumps back by exactly
     one set width, which is invisible because the pixels either side of the
     seam are identical, and it means there is no last picture that cannot
     reach the middle.

     The drift runs on scroll position rather than a transform, so a swipe, a
     trackpad and the arrows all share one coordinate system. It pauses on
     hover, on focus, while a pointer is down, when the tab is hidden, when
     the strip is off screen and while you are on the other page, and it does
     not run at all under reduced motion, where the strip is a plain scroller
     with working arrows. */
  doc.querySelectorAll("[data-strip]").forEach(function (strip) {
    var view = strip.querySelector(".car-view");
    var track = strip.querySelector(".car-track");
    var prev = strip.querySelector(".car-prev");
    var next = strip.querySelector(".car-next");
    if (!view || !track || !prev || !next) return;

    var originals = Array.prototype.slice.call(track.children);
    /* data-finite: each picture once, no copies, no drift; the arrows, a swipe or a drag move it. */
    var finite = strip.hasAttribute("data-finite");
    /* One picture: nothing to drift or step through, but a click still
       opens it full size, like every other strip. */
    if (originals.length < 2) {
      track.addEventListener("click", function (e) {
        var cell = e.target.closest && e.target.closest(".car-cell");
        if (!cell) return;
        var imgs = cell.querySelectorAll("img");
        lightbox.open(imgs[imgs.length - 1], cell);
      });
      return;
    }

    /* Three sets, with the drift held in the middle one, so there is always a
       whole set of pictures laid out to the left and to the right of the
       view. Two sets left a hole on the left every time the position wrapped
       back to the start, because nothing existed before the first cell. */
    for (var copies = 0; copies < (finite ? 0 : 2); copies++) {
      originals.forEach(function (cell) {
        var copy = cell.cloneNode(true);
        copy.setAttribute("aria-hidden", "true");
        copy.setAttribute("tabindex", "-1");
        copy.classList.add("is-clone");
        track.appendChild(copy);
      });
    }

    var cells = Array.prototype.slice.call(track.children);
    var setWidth = 0;
    /* A finite strip gets empty room after its last card, so the last card can be scrolled to the middle. */
    var endPad = null;
    if (finite) {
      endPad = doc.createElement("span");
      endPad.setAttribute("aria-hidden", "true");
      endPad.style.cssText = "flex:0 0 auto;display:block;height:1px;width:0";
      track.appendChild(endPad);
    }
    var measure = function () {
      if (endPad) {
        var cs = win.getComputedStyle(view), ts = win.getComputedStyle(track);
        var gap = parseFloat(ts.columnGap || ts.gap) || 0;
        var last = cells[cells.length - 1];
        endPad.style.width = Math.max(0, view.clientWidth / 2 - last.offsetWidth / 2 - gap - (parseFloat(cs.paddingRight) || 0)) + "px";
      }
      /* distance from the first cell to its own clone: one whole set */
      setWidth = finite ? 0 : cells[originals.length].offsetLeft - cells[0].offsetLeft;
    };

    /* The drift keeps its own position because a fractional increment written
       straight to scrollLeft can be rounded away, and at this speed every
       frame moves less than a quarter of a pixel: the rounding would eat the
       whole movement and the strip would sit still. Reset to null whenever
       something else moves the strip, so the next frame re-reads it. */
    var pos = null;
    var DRIFT = 40; /* px per second: about ten seconds a picture, so the
                       motion reads as motion straight away rather than as a
                       still that occasionally jumps */

    /* Held inside the middle set. The jump is invisible because the pixels a
       whole set apart are identical. */
    var wrap = function () {
      if (setWidth <= 0) return;
      if (pos === null) pos = view.scrollLeft;
      if (pos >= setWidth * 2) pos -= setWidth;
      else if (pos < setWidth) pos += setWidth;
      view.scrollLeft = pos;
    };

    /* Move the strip into the middle set from wherever it sits, so it opens
       with pictures on both sides instead of flush against nothing. */
    var normalise = function () {
      if (setWidth <= 0) return;
      var p = pos === null ? view.scrollLeft : pos;
      pos = setWidth + (((p % setWidth) + setWidth) % setWidth);
      view.scrollLeft = pos;
    };

    /* Depth: each cell shrinks and dims by how far it sits from the middle. */
    /* data-flat keeps every cell the same size and strength, the way the
       home page previews always looked: the work wheel uses it. */
    var flat = strip.hasAttribute("data-flat");
    var paint = function () {
      if (motionQuery.matches || flat) return;
      var mid = view.scrollLeft + view.clientWidth / 2;
      var span = view.clientWidth;
      if (!span) return;
      cells.forEach(function (cell) {
        var off = cell.offsetLeft + cell.offsetWidth / 2 - mid;
        var d = Math.abs(off) / span;
        var scale = Math.max(0.84, 1 - d * 0.38);
        var fade = Math.max(0.38, 1 - d * 1.5);
        /* Shrink towards the middle of the strip rather than towards each
           cell's own centre, which dragged the ones at the sides further out
           of the view and left barely a sliver of them showing. Sliding the
           origin across keeps it continuous: a cell passing the middle would
           otherwise jump the width of its own scale. */
        var t = Math.max(-1, Math.min(1, off / (span * 0.5)));
        cell.style.transformOrigin = (50 - t * 50).toFixed(1) + "% 50%";
        cell.style.transform = "scale(" + scale.toFixed(3) + ")";
        /* Dim with a filter, not opacity: a faded light preview is see-through, and the next section shows behind it. */
        cell.style.setProperty("--dim", (1 - fade).toFixed(3));
        cell.classList.toggle("is-focus", d < 0.14);
      });
    };

    /* Reasons the drift is currently stopped. It runs only when none hold. */
    var owner = strip.closest("main[data-page]");
    var held = {
      hover: false, press: false, hidden: doc.hidden, off: true, step: false,
      away: !!owner && owner.getAttribute("data-page") !== current
    };
    var running = false, last = 0, raf = 0;

    var frame = function (now) {
      if (!running) return;
      var dt = Math.min((now - last) / 1000, 0.05); /* clamp after a stall */
      last = now;
      if (pos === null) pos = view.scrollLeft;
      pos += DRIFT * dt;
      wrap();
      paint();
      raf = win.requestAnimationFrame(frame);
    };

    var sync = function () {
      var should = !finite && !motionQuery.matches && !capture && !paused &&
        !held.hover && !held.press && !held.hidden && !held.off &&
        !held.step && !held.away;
      if (should === running) return;
      running = should;
      if (running) {
        last = win.performance.now();
        pos = null; /* something else may have moved it while we were stopped */
        raf = win.requestAnimationFrame(frame);
      } else {
        win.cancelAnimationFrame(raf);
      }
    };

    var hold = function (key, on) { held[key] = on; sync(); };
    onPauseChange.push(sync);

    /* Arrows step one capture and hand back to the drift once it has landed. */
    var stepTimer = 0;
    var step = function (dir) {
      var mid = view.scrollLeft + view.clientWidth / 2;
      var best = null, dist = Infinity;
      cells.forEach(function (cell, i) {
        var d = Math.abs(cell.offsetLeft + cell.offsetWidth / 2 - mid);
        if (d < dist) { dist = d; best = i; }
      });
      var target = cells[Math.min(cells.length - 1, Math.max(0, best + dir))];
      if (!target) return;
      hold("step", true);
      view.scrollTo({
        left: target.offsetLeft + target.offsetWidth / 2 - view.clientWidth / 2,
        behavior: motionQuery.matches ? "auto" : "smooth"
      });
      win.clearTimeout(stepTimer);
      stepTimer = win.setTimeout(function () {
        /* the arrow moved it, so the drift position is stale: re-read before
           wrapping, or the wrap writes the old position straight back */
        pos = null;
        wrap();
        hold("step", false);
      }, 700);
    };
    prev.addEventListener("click", function () { step(-1); });
    next.addEventListener("click", function () { step(1); });
    view.addEventListener("keydown", function (e) {
      if (e.key === "ArrowLeft") { step(-1); e.preventDefault(); }
      if (e.key === "ArrowRight") { step(1); e.preventDefault(); }
    });

    /* Clicking a capture brings it to the middle and opens it full size, so a
       dim one at the edge is a target rather than something you have to walk
       the arrows to. The last image in a cell is the page itself; the first,
       where there are two, is the application header above it. */
    var centreOn = function (cell) {
      hold("step", true);
      view.scrollTo({
        left: cell.offsetLeft + cell.offsetWidth / 2 - view.clientWidth / 2,
        behavior: motionQuery.matches ? "auto" : "smooth"
      });
      win.clearTimeout(stepTimer);
      stepTimer = win.setTimeout(function () {
        pos = null;
        wrap();
        hold("step", false);
      }, 700);
    };
    track.addEventListener("click", function (e) {
      var cell = e.target.closest && e.target.closest(".car-cell");
      if (!cell) return;
      centreOn(cell);
      var imgs = cell.querySelectorAll("img");
      lightbox.open(imgs[imgs.length - 1], cell);
    });

    view.addEventListener("scroll", paint, { passive: true });
    strip.addEventListener("pointerenter", function () { hold("hover", true); });
    strip.addEventListener("pointerleave", function () { hold("hover", false); });
    strip.addEventListener("focusin", function () { hold("hover", true); });
    strip.addEventListener("focusout", function () { hold("hover", false); });
    view.addEventListener("pointerdown", function () { hold("press", true); });
    win.addEventListener("pointerup", function () { hold("press", false); }, { passive: true });
    doc.addEventListener("visibilitychange", function () { hold("hidden", doc.hidden); });

    var settle = function () {
      measure();
      normalise();
      if (motionQuery.matches) {
        cells.forEach(function (cell) {
          cell.style.transform = ""; cell.style.opacity = ""; cell.style.removeProperty("--dim");
          cell.classList.add("is-focus");
        });
      } else {
        paint();
      }
      sync();
    };
    var gateSettle = resizeGate();
    win.addEventListener("resize", function () { if (gateSettle()) win.setTimeout(settle, 120); }, { passive: true });
    if (typeof motionQuery.addEventListener === "function") {
      motionQuery.addEventListener("change", settle);
    }
    /* A strip on the page you are not looking at measures zero, so it has to
       measure again once that page is showing. */
    onPageShown.push(function () {
      held.away = !!owner && owner.getAttribute("data-page") !== current;
      settle();
    });

    if ("IntersectionObserver" in win) {
      new win.IntersectionObserver(function (entries) {
        entries.forEach(function (entry) { hold("off", !entry.isIntersecting); });
      }, { threshold: 0.15 }).observe(strip);
    } else {
      held.off = false;
    }

    /* Images arrive late, and the set width depends on them. */
    win.addEventListener("load", settle);
    settle();
  });

  /* ---- Animated previews ------------------------------------------------
     Each [data-reel] frame holds .reel-slide units. A slide is one page of
     the thing being shown: an optional .reel-head that stays pinned the way a
     real sticky header does, and a .reel-page that scrolls underneath it.

     Every slide runs on the same beat regardless of how tall its page is, so
     a desktop frame and the phone frame beside it stay in step while they
     browse the same site. The cursor moves to a real target named by the
     slide's data-click, clicks it, and only then does the next slide come up,
     so the cut reads as the click that caused it. Frames with no cursor wait
     out the same interval rather than running ahead.

     A frame only runs while it is on screen, on the page you are looking at,
     and in a foreground tab. Under reduced motion it still moves between
     slides, but it crossfades: no scrolling, no cursor.

     A frame showing this site has the space scene running live behind a
     transparent capture of the page. The reel does not know how that is
     drawn; it announces on the frame which slide has come up (reel-slide)
     and each scroll as it starts (reel-scroll, with the distance, the time
     and the curve), and the scene inside the frame flies its camera to match.
     Those slides carry their header over the page (reel-over) rather than
     above it, since the real header floats over a page that starts at the
     top of the screen, so a header like that takes nothing off the room the
     page has to scroll in. */
  (function () {
    var frames = Array.prototype.slice.call(doc.querySelectorAll("[data-reel]"));
    if (!frames.length || capture) return;
    if (!("IntersectionObserver" in win)) return;

    /* One slide: settle, scroll the page, rest, then point and click. A page
       with nothing to scroll skips only the scroll. */
    var HOLD_TOP = 450;
    var SCROLL_MS = 12000;
    var SCROLL_EASE = [0.4, 0, 0.35, 1];
    var HOLD_END = 1700;
    /* A page has to overflow its frame by a real amount to be worth
       scrolling. Below this it is held still, so a capture that only spills a
       few pixels does not crawl for twelve seconds. */
    var SCROLL_MIN = 0.25;
    var CURSOR_MOVE = 1000;
    var CLICK_HOLD = 620;
    var REDUCED_HOLD = 5000;

    function Reel(frame) {
      this.frame = frame;
      this.screen = frame.querySelector(".screen");
      this.slides = Array.prototype.slice.call(frame.querySelectorAll(".reel-slide"));
      this.cursor = frame.querySelector(".reel-cursor");
      this.panel = frame.closest("[data-approach]");
      this.owner = frame.closest("main[data-page]");
      this.index = 0;
      this.timer = 0;
      this.running = false;
      /* Pointer over it, or focus in it: it holds still while you look. */
      this.held = false;
    }

    /* Frames inside an approach panel spend most of their life tiny and faded
       at the vanishing point. Running there would burn the whole twelve second
       scroll before anyone could see it, and the preview would arrive parked
       at the bottom of its page, only ever crossfading. Wait until the panel
       has essentially landed. */
    /* Wait until the panel has landed flat, not merely become mostly opaque.
       At 85% opacity a panel is only about three quarters of the way through
       its approach, and a preview playing inside a panel that is still tilted
       and moving in 3D has its tall page captures redrawn at a new size every
       frame. That stalled the approach of the home Projects panel for about a
       second, every time, until it landed and snapped flat. The tick marks a
       landed panel with data-settled and drops its transform at that moment. */
    Reel.prototype.arrived = function () {
      if (!this.panel) return true;
      return this.panel.dataset.settled === "1";
    };

    Reel.prototype.wait = function (ms, next) {
      var self = this;
      this.timer = win.setTimeout(function () {
        if (self.running) next();
      }, ms);
    };

    /* How far this slide's page can travel before its bottom edge is reached.
       The pinned header takes its height out of the space the page gets. */
    Reel.prototype.overflow = function (slide) {
      var page = slide.querySelector(".reel-page");
      var head = slide.querySelector(".reel-head");
      if (!page) return 0;
      var over = slide.classList.contains("reel-over");
      var room = this.screen.clientHeight - (head && !over ? head.offsetHeight : 0);
      /* Nothing has laid out yet: the page this frame lives on is not showing,
         or the captures have not sized. Measuring now reads the image at its
         natural height and would scroll it thousands of pixels. */
      if (room <= 0) return 0;
      return Math.max(0, page.offsetHeight - room);
    };

    /* The slide names its click target as percentages of whichever element
       the target lives in: the pinned header if there is one, otherwise the
       screen. That keeps the cursor on the actual link at any frame size. */
    Reel.prototype.target = function (slide) {
      var spec = (slide.getAttribute("data-click") || "").split(",");
      if (spec.length !== 2) return null;
      var ref = slide.querySelector(".reel-head") || this.screen;
      var refBox = ref.getBoundingClientRect();
      var frameBox = this.frame.getBoundingClientRect();
      if (!refBox.width) return null;
      return {
        x: refBox.left - frameBox.left + (refBox.width * parseFloat(spec[0])) / 100,
        y: refBox.top - frameBox.top + (refBox.height * parseFloat(spec[1])) / 100
      };
    };

    Reel.prototype.click = function (slide, next) {
      var self = this;
      var spot = this.cursor && this.target(slide);
      /* No cursor, or nowhere honest to point: wait out the same beat so a
         paired frame does not run ahead. */
      if (!spot) return this.wait(CURSOR_MOVE + CLICK_HOLD, next);

      this.cursor.style.transition =
        "transform " + CURSOR_MOVE + "ms var(--ease-out), opacity 0.3s linear";
      this.cursor.style.transform = "translate(" + spot.x.toFixed(1) + "px," + spot.y.toFixed(1) + "px)";
      this.cursor.classList.add("is-on");
      this.wait(CURSOR_MOVE, function () {
        self.cursor.classList.remove("is-click");
        void self.cursor.offsetWidth; /* restart the ring on every click */
        self.cursor.classList.add("is-click");
        self.wait(CLICK_HOLD, next);
      });
    };

    /* The scroll is a CSS transition rather than a per-frame loop: it runs on
       the compositor and costs no JavaScript while it plays. Every slide
       takes the same time whatever its height, which is what keeps two frames
       showing the same site in step. */
    Reel.prototype.scroll = function (slide, distance, next) {
      var page = slide.querySelector(".reel-page");
      page.style.transition = "transform " + SCROLL_MS + "ms cubic-bezier(" + SCROLL_EASE.join(", ") + ")";
      page.style.transform = "translateY(" + -distance + "px)";
      /* For the stylesheet: the flat mark a frame falls back to when its scene
         never came fades with the hero, as the page's own does. */
      this.frame.classList.add("is-riding");
      this.tell("reel-scroll", { distance: distance, duration: SCROLL_MS, ease: SCROLL_EASE });
      this.wait(SCROLL_MS + 80, next);
    };

    /* What the frame is doing, for anything drawn inside it that wants to
       keep step. Nothing in here listens; the scene behind a capture of this
       site does. */
    Reel.prototype.tell = function (name, detail) {
      this.frame.dispatchEvent(new win.CustomEvent(name, { detail: detail }));
    };

    Reel.prototype.play = function () {
      var self = this;
      var slide = this.slides[this.index];
      var page = slide.querySelector(".reel-page");
      var distance = this.overflow(slide);

      if (page) {
        page.style.transition = "none";
        page.style.transform = "translateY(0)";
        void page.offsetWidth; /* commit the snap before a new transition is set */
        page.style.transition = "";
      }
      this.slides.forEach(function (s) { s.classList.toggle("is-live", s === slide); });
      this.frame.classList.remove("is-riding");
      this.tell("reel-slide", { page: slide.getAttribute("data-page") || "home" });

      if (motionQuery.matches) {
        this.wait(REDUCED_HOLD, function () { self.advance(); });
        return;
      }

      /* A slide can ask for its own dwell. A run of frames that differ by one
         ticked checkbox reads as the action happening, not as a slideshow,
         but only if they come through quickly. */
      var hold = parseInt(slide.getAttribute("data-hold"), 10);
      if (hold > 0) {
        this.wait(hold, function () { self.advance(); });
        return;
      }

      this.wait(HOLD_TOP, function () {
        if (distance > self.screen.clientHeight * SCROLL_MIN) {
          self.scroll(slide, distance, function () { self.rest(slide); });
        } else {
          self.rest(slide);
        }
      });
    };

    Reel.prototype.advance = function () {
      if (this.cursor) this.cursor.classList.remove("is-on");
      this.index = (this.index + 1) % this.slides.length;
      this.play();
    };

    Reel.prototype.rest = function (slide) {
      var self = this;
      this.wait(HOLD_END, function () {
        self.click(slide, function () { self.advance(); });
      });
    };

    Reel.prototype.start = function () {
      /* A frame on the page you are not looking at measures zero. Starting it
         there would set its scroll from nonsense and leave it wrong when you
         arrive; resyncAll brings it up once the page is showing. */
      if (this.running || !this.screen.clientHeight) return;
      this.running = true;
      this.frame.classList.add("is-running");
      this.tell("reel-start", {});
      this.play();
    };

    /* Told on the change only: the tick asks a stopped frame to stop again
       every time the page moves. */
    Reel.prototype.stop = function () {
      var was = this.running;
      this.running = false;
      this.frame.classList.remove("is-running");
      win.clearTimeout(this.timer);
      if (this.cursor) this.cursor.classList.remove("is-on", "is-click");
      if (was) {
        /* A scroll is a CSS transition and would carry on to the end on its
           own, so freeze the page where it is. Starting again replays the
           slide from the top. */
        var pg = this.slides[this.index] && this.slides[this.index].querySelector(".reel-page");
        if (pg) {
          var tf = win.getComputedStyle(pg).transform;
          pg.style.transition = "none";
          pg.style.transform = tf === "none" ? "translateY(0)" : tf;
        }
        this.tell("reel-stop", {});
      }
    };

    var reels = [];
    frames.forEach(function (frame) {
      var reel = new Reel(frame);
      if (!reel.screen || !reel.slides.length) return;
      reels.push(reel);
    });

    var syncOne = function (reel) {
      var onPage = !reel.owner || reel.owner.getAttribute("data-page") === current;
      if (reel.onScreen && !doc.hidden && onPage && reel.arrived() && !paused && !reel.held) reel.start();
      else reel.stop();
    };

    var watcher = new win.IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        reels.forEach(function (reel) {
          if (reel.frame !== entry.target) return;
          reel.onScreen = entry.isIntersecting;
          syncOne(reel);
        });
      });
    }, { threshold: 0.25 });
    reels.forEach(function (reel) { watcher.observe(reel.frame); });

    /* A background tab throws off the timers, a resize invalidates both the
       scroll distances and the cursor targets (measured in rendered pixels),
       and a page change means a frame that measured at zero can now measure
       properly. All three restart the frames from the top. */
    var refresh = function () { reels.forEach(syncOne); };
    syncReels = refresh;
    onPauseChange.push(refresh);

    /* Pause on hover and on keyboard focus, for the whole card it sits in. */
    reels.forEach(function (reel) {
      var host = reel.frame.closest("a.wheel-cell") || reel.frame;
      var hold = function (on) {
        if (reel.held === on) return;
        reel.held = on;
        syncOne(reel);
      };
      host.addEventListener("pointerenter", function () { hold(true); });
      host.addEventListener("pointerleave", function () { hold(false); });
      host.addEventListener("focusin", function () { hold(true); });
      host.addEventListener("focusout", function () { hold(false); });
    });

    var resyncAll = function () {
      reels.forEach(function (reel) { reel.stop(); syncOne(reel); });
    };
    doc.addEventListener("visibilitychange", resyncAll);
    if (typeof motionQuery.addEventListener === "function") {
      motionQuery.addEventListener("change", resyncAll);
    }
    onPageShown.push(resyncAll);
    var resizeTimer;
    var gateResync = resizeGate();
    win.addEventListener("resize", function () {
      if (!gateResync()) return;
      win.clearTimeout(resizeTimer);
      resizeTimer = win.setTimeout(resyncAll, 250);
    }, { passive: true });
    win.addEventListener("load", resyncAll);
  })();

  /* ---- Contact form ----------------------------------------------------- */
  var form = doc.getElementById("enquiry");
  if (!form) return;

  var status = doc.getElementById("form-status");
  var submit = form.querySelector('button[type="submit"]');

  var showError = function (input, show) {
    var msg = form.querySelector('.err[data-for="' + input.id + '"]');
    if (msg) msg.hidden = !show;
    if (show) input.setAttribute("aria-invalid", "true");
    else input.removeAttribute("aria-invalid");
  };

  var validate = function () {
    var ok = true;
    var first = null;
    ["f-name", "f-email", "f-msg"].forEach(function (id) {
      var input = doc.getElementById(id);
      if (!input) return;
      var bad = !input.value.trim() || (input.type === "email" && !input.checkValidity());
      showError(input, bad);
      if (bad && !first) first = input;
      if (bad) ok = false;
    });
    if (first) first.focus();
    return ok;
  };

  form.addEventListener("input", function (e) {
    if (e.target.getAttribute("aria-invalid") === "true") showError(e.target, false);
  });

  var setStatus = function (text, state) {
    if (!status) return;
    status.textContent = text;
    if (state) status.setAttribute("data-state", state);
    else status.removeAttribute("data-state");
  };

  /* Used by the spam trap in the endpoint: a real person cannot fill this in
     and submit within two seconds of the page loading. */
  var openedAt = Date.now();

  /* Cloudflare Turnstile. The public site key sits in data-sitekey on
     .ts-slot in index.html. Empty means not switched on yet: the script is never
     loaded and the form works exactly as before. The widget only appears if
     Cloudflare wants the visitor to do something (interaction-only). It loads
     when the form nears the screen, so nothing third party runs during the hero. */
  var tsSlot = form.querySelector(".ts-slot");
  var tsKey = tsSlot ? (tsSlot.getAttribute("data-sitekey") || "").trim() : "";
  var tsToken = "";
  var tsWidget = null;
  var tsRequested = false;

  var loadTurnstile = function () {
    if (!tsKey || tsRequested) return;
    tsRequested = true;
    var tag = doc.createElement("script");
    tag.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    tag.async = true;
    tag.onload = function () {
      if (!win.turnstile) return;
      tsWidget = win.turnstile.render(tsSlot, {
        sitekey: tsKey,
        action: "contact",
        theme: "dark",
        appearance: "interaction-only",
        callback: function (token) { tsToken = token; },
        "expired-callback": function () { tsToken = ""; },
        "error-callback": function () { tsToken = ""; }
      });
    };
    doc.head.appendChild(tag);
  };

  if (tsKey) {
    if ("IntersectionObserver" in win) {
      var tsWatch = new IntersectionObserver(function (entries) {
        if (entries.some(function (en) { return en.isIntersecting; })) {
          tsWatch.disconnect();
          loadTurnstile();
        }
      }, { rootMargin: "800px 0px" });
      tsWatch.observe(form);
    } else {
      loadTurnstile();
    }
    form.addEventListener("focusin", loadTurnstile);
  }

  /* A token is single use, so every attempt, sent or not, asks for a fresh one. */
  var resetTurnstile = function () {
    tsToken = "";
    if (tsWidget !== null && win.turnstile) win.turnstile.reset(tsWidget);
  };

  /* Gives the check up to eight seconds to finish if someone is quicker than it. */
  var withToken = function (go) {
    if (!tsKey || tsToken) { go(); return; }
    loadTurnstile();
    setStatus("Checking the form is safe to send...");
    var waited = 0;
    var timer = win.setInterval(function () {
      waited += 250;
      if (tsToken || waited >= 8000) {
        win.clearInterval(timer);
        go();
      }
    }, 250);
  };

  /* Last resort when the endpoint is missing or unreachable. The message the
     visitor typed is never thrown away, it just goes out through their own
     mail app instead. */
  var handOffToMailApp = function (data, note) {
    var body = "Name: " + data.name + "\n" + "Email: " + data.email + "\n\n" + data.message;
    win.location.href =
      "mailto:" + EMAIL +
      "?subject=" + encodeURIComponent("Message from " + data.name) +
      "&body=" + encodeURIComponent(body);
    setStatus(note || "Opening your email app with the message ready to send.");
  };

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (!validate()) {
      setStatus("Check the highlighted fields.", "bad");
      return;
    }

    var fields = new FormData(form);
    var data = {
      name: String(fields.get("name") || "").trim(),
      email: String(fields.get("email") || "").trim(),
      message: String(fields.get("message") || "").trim(),
      _gotcha: fields.get("_gotcha") || "",
      _t: openedAt
    };

    submit.disabled = true;
    withToken(function () {
      setStatus("Sending...");
      data["cf-turnstile-response"] = tsToken;

      fetch(form.action, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(data)
      })
        .then(function (res) {
          if (res.ok) {
            form.reset();
            setStatus("Sent. Thanks, I will get back to you.", "ok");
            return;
          }
          /* 501 means the endpoint is live but no mail provider is configured. */
          if (res.status === 501) {
            handOffToMailApp(data);
            return;
          }
          /* 403 is the Turnstile check failing or missing. */
          if (res.status === 403) {
            setStatus("Please try again. If it keeps failing, call or text me at (905) 347-0377.", "bad");
            return;
          }
          setStatus("That did not send. You can email me instead.", "bad");
        })
        .catch(function () {
          /* No endpoint at all: opened as a local file, or the network is down. */
          handOffToMailApp(data, "Could not reach the server. Opening your email app instead.");
        })
        .finally(function () {
          resetTurnstile();
          submit.disabled = false;
        });
    });
  });
})();


/* The splash screen. It shows on every load. It is held for at least 2.6 seconds, then lifted only once the page and the scene have loaded and the browser has been running smoothly for a moment, so the load stutter happens behind it. Never longer than 6 seconds. Skipped for a capture and for reduced motion. */
(function () {
  var splash = document.getElementById("splash");
  if (!splash) return;
  var skip = /[?&]still\b/.test(location.search) || (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  var gone = false;
  /* One fade, written inline so nothing else can change it: the backup animation is cancelled, the
     opacity is held at 0, and the moment the fade ends the splash is hidden and taken out of the page.
     The class is only a marker that it has lifted. */
  var lift = function () {
    if (gone) return;
    gone = true;
    splash.classList.add("is-done");
    /* The page's own cover goes at once, so only the splash fades over the scene. The entrances
       start when the fade has finished, so the fade and the name coming in never share frames. */
    document.documentElement.classList.add("splash-lifting");
    splash.style.animation = "none";
    splash.style.pointerEvents = "none";
    splash.style.transition = "opacity 0.45s ease";
    void splash.offsetWidth;
    splash.style.opacity = "0";
    var removed = false;
    var remove = function () {
      if (removed) return;
      removed = true;
      window.dispatchEvent(new Event("splash-lifted"));
      splash.style.display = "none";
      if (splash.parentNode) splash.parentNode.removeChild(splash);
    };
    splash.addEventListener("transitionend", remove);
    window.setTimeout(remove, 550);
  };
  if (skip) { lift(); return; }
  var minDone = false, loaded = document.readyState === "complete", sceneDone = false, smooth = false;
  var scene = document.querySelector("space-scene:not([inset])");
  var check = function () { if (minDone && loaded && sceneDone && smooth) lift(); };
  var sceneCheck = function () { if (!scene || scene.hasAttribute("ready") || scene.hasAttribute("failed")) { sceneDone = true; check(); } };
  window.setTimeout(function () { minDone = true; check(); }, 1200);
  window.setTimeout(lift, 3500);
  if (!loaded) window.addEventListener("load", function () { loaded = true; check(); });
  if (scene) { scene.addEventListener("scene-ready", function () { sceneDone = true; check(); }); scene.addEventListener("scene-failed", function () { sceneDone = true; check(); }); }
  sceneCheck();
  /* Smooth: twelve frames in a row that each took under 34 ms, counted from when the scene is up. */
  var last = 0, run = 0;
  var frame = function (t) {
    if (gone) return;
    if (sceneDone && loaded) {
      if (last && t - last < 34) run += 1; else run = 0;
      if (run >= 8) { smooth = true; check(); return; }
    }
    last = t;
    window.requestAnimationFrame(frame);
  };
  window.requestAnimationFrame(frame);
})();

/* Home: the buttons above the wheel slide it to the first project of their kind, centred, except
   Web applications, which goes back to the start so Movement Unlimited sits on the left. The wheel
   opens centred on Workout Tracker, so Movement Unlimited shows to its left from the first moment. */
(function () {
  var wheel = document.querySelector(".carousel.wheel");
  if (!wheel) return;
  var view = wheel.querySelector(".car-view");
  if (!view) return;
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var leftFor = function (id, opening) {
    if (id === "web-app") return 0;
    var cell = wheel.querySelector(".wheel-cell[href=\"/portfolio#" + id + "\"]");
    if (!cell) return null;
    var left = Math.max(0, cell.offsetLeft + cell.offsetWidth / 2 - view.clientWidth / 2);
    /* Never scroll so far that Movement Unlimited, the first card, is cut off at the left edge: on a
       narrow screen the wheel starts at the very beginning instead of centring this card. This applies only
       when the page opens; the buttons always centre their card. */
    var first = wheel.querySelector(".wheel-cell");
    if (first && opening) left = Math.min(left, Math.max(0, first.offsetLeft - 12));
    return left;
  };
  document.querySelectorAll("[data-wheel-to]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var left = leftFor(btn.getAttribute("data-wheel-to"));
      if (left !== null) view.scrollTo({ left: left, behavior: reduce ? "auto" : "smooth" });
    });
  });
  var touched = false;
  ["pointerdown", "wheel", "keydown"].forEach(function (ev) { view.addEventListener(ev, function () { touched = true; }, { passive: true }); });
  var open = function () {
    if (touched) return;
    var left = leftFor("mobile", true);
    if (left !== null) view.scrollLeft = left;
  };
  open();
  window.addEventListener("load", open);
  window.addEventListener("splash-lifted", open);
})();
