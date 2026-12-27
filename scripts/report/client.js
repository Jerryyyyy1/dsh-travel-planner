(function () {
  "use strict";

  var root = document.documentElement;
  var body = document.body;
  var topbar = document.getElementById("topbar");
  var progress = document.getElementById("read-progress-fill");
  var progressWrap = document.getElementById("read-progress");
  var topNav = document.getElementById("site-nav");
  var backtop = document.getElementById("backtop");
  var revealAll = function () {
    document.querySelectorAll(".reveal").forEach(function (el) {
      el.classList.add("is-in");
    });
  };
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* Only hide reveal items when scripting is actually running. */
  root.classList.add("js");

  /* Scroll chrome: reading progress, chapter-aware navigation, and back-to-top. */
  var navLinks = topNav ? Array.prototype.slice.call(topNav.querySelectorAll('a[href^="#"]')) : [];
  var navTargets = navLinks.map(function (link) {
    return document.querySelector(link.getAttribute("href"));
  });
  var activeNavId = "";
  function setActiveNav(id) {
    if (id === activeNavId) return;
    activeNavId = id;
    navLinks.forEach(function (link) {
      var active = link.getAttribute("href") === "#" + id;
      link.classList.toggle("is-active", active);
      if (active) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
    if (!topNav) return;
    var activeLink = topNav.querySelector("a.is-active");
    if (activeLink && topNav.scrollWidth > topNav.clientWidth) {
      var target = activeLink.offsetLeft - topNav.offsetLeft - (topNav.clientWidth - activeLink.offsetWidth) / 2;
      if (typeof topNav.scrollTo === "function") {
        topNav.scrollTo({ left: Math.max(0, target), behavior: reduced ? "auto" : "smooth" });
      } else {
        topNav.scrollLeft = Math.max(0, target);
      }
    }
  }

  var ticking = false;
  function paintScroll() {
    ticking = false;
    var top = window.scrollY || window.pageYOffset || 0;
    if (topbar) topbar.classList.toggle("is-scrolled", top > 24);
    if (progress) {
      var max = Math.max(1, root.scrollHeight - window.innerHeight);
      var pct = Math.min(100, Math.max(0, (top / max) * 100));
      progress.style.width = pct + "%";
      if (progressWrap) progressWrap.setAttribute("aria-valuenow", String(Math.round(pct)));
    }
    var currentId = "";
    if (top > window.innerHeight * 0.42) {
      for (var i = 0; i < navTargets.length; i += 1) {
        var target = navTargets[i];
        if (target && target.getBoundingClientRect().top <= 132) {
          currentId = navLinks[i].getAttribute("href").slice(1);
        }
      }
    }
    setActiveNav(currentId);
    if (backtop) backtop.classList.toggle("is-visible", top > Math.max(700, window.innerHeight * 0.85));
  }
  function requestScrollPaint() {
    if (!ticking) {
      ticking = true;
      window.requestAnimationFrame(paintScroll);
    }
  }
  window.addEventListener("scroll", requestScrollPaint, { passive: true });
  window.addEventListener("resize", requestScrollPaint);
  paintScroll();

  /* Native print dialog is progressively enhanced: the control appears only when JS is alive. */
  var printButton = document.getElementById("print-report");
  if (printButton) {
    printButton.hidden = false;
    printButton.addEventListener("click", function () { window.print(); });
  }
  window.addEventListener("beforeprint", revealAll);

  /* Restrained editorial reveals. Content is fully visible if scripting or observers fail. */
  var reveals = Array.prototype.slice.call(document.querySelectorAll(".reveal"));
  if (!reduced && "IntersectionObserver" in window) {
    var revealCounts = new Map();
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var el = entry.target;
        var group = el.getAttribute("data-reveal-group") || "default";
        var count = revealCounts.get(group) || 0;
        revealCounts.set(group, count + 1);
        el.style.transitionDelay = Math.min(count * 55, 275) + "ms";
        el.classList.add("is-in");
        observer.unobserve(el);
      });
    }, { rootMargin: "0px 0px -7% 0px", threshold: 0.04 });
    reveals.forEach(function (el) { observer.observe(el); });
    /* Only hide below-fold reveals after the observer is safely wired up. */
    root.classList.add("reveal-ready");
    window.setTimeout(function () {
      reveals.forEach(function (el) { el.classList.add("is-in"); });
    }, 2800);
  } else {
    revealAll();
  }

  /* Offline checklist: state lives only in this browser's localStorage. */
  var boxes = Array.prototype.slice.call(document.querySelectorAll(".check-item input[data-check-id]"));
  if (boxes.length) {
    var reportId = body.getAttribute("data-report-id") || "report";
    var storageKey = "dsh-travel-report:v1:" + reportId + ":checklist";
    var fill = document.getElementById("check-progress-fill");
    var count = document.getElementById("check-count");
    var reset = document.getElementById("check-reset");
    var saved = [];
    try {
      var parsed = JSON.parse(window.localStorage.getItem(storageKey) || "[]");
      if (Array.isArray(parsed)) saved = parsed.filter(function (id) { return typeof id === "string"; });
    } catch (err) {
      saved = [];
    }
    var checkedIds = new Set(saved);
    boxes.forEach(function (box) {
      box.checked = checkedIds.has(box.getAttribute("data-check-id"));
    });
    function syncChecklist(persist) {
      var done = 0;
      var ids = [];
      boxes.forEach(function (box) {
        var item = box.closest(".check-item");
        if (box.checked) {
          done += 1;
          ids.push(box.getAttribute("data-check-id"));
          if (item) item.classList.add("is-done");
        } else if (item) {
          item.classList.remove("is-done");
        }
      });
      if (fill) fill.style.width = Math.round((done / boxes.length) * 100) + "%";
      if (count) count.textContent = done + " / " + boxes.length + " 已勾选";
      if (reset) reset.disabled = done === 0;
      if (persist) {
        try {
          window.localStorage.setItem(storageKey, JSON.stringify(ids));
        } catch (err) {
          /* Private mode or disabled storage: the checkboxes still work for this view. */
        }
      }
    }
    boxes.forEach(function (box) {
      box.addEventListener("change", function () { syncChecklist(true); });
    });
    if (reset) {
      reset.addEventListener("click", function () {
        boxes.forEach(function (box) { box.checked = false; });
        syncChecklist(true);
      });
    }
    syncChecklist(false);
  }

  /* Weather charts: a quiet hover / keyboard readout over the static SVG curves. */
  function setupWeatherChart(chart) {
    var svg = chart.querySelector("svg");
    var tip = chart.querySelector(".wc-tooltip");
    var cursor = chart.querySelector(".wc-cursor");
    if (!svg || !tip || !cursor) return;
    var temp = (chart.getAttribute("data-temp") || "").split(",").map(Number);
    var feels = (chart.getAttribute("data-feels") || "").split(",").map(Number);
    var hours = (chart.getAttribute("data-hours") || "").split(",");
    if (!temp.length || temp.length !== feels.length) return;
    function numberAttr(name, fallback) {
      var value = Number(chart.getAttribute(name));
      return isFinite(value) ? value : fallback;
    }
    var W = numberAttr("data-w", 640);
    var H = numberAttr("data-h", 252);
    var left = numberAttr("data-left", 50);
    var right = numberAttr("data-right", 18);
    var top = numberAttr("data-top", 36);
    var bottom = numberAttr("data-bottom", 40);
    var plotW = W - left - right;
    var plotH = H - top - bottom;
    var step = plotW / Math.max(temp.length - 1, 1);
    var all = temp.concat(feels);
    var low = Math.floor(Math.min.apply(null, all) / 5) * 5;
    var high = Math.ceil(Math.max.apply(null, all) / 5) * 5;
    var span = Math.max(high - low, 1);
    var line = cursor.querySelector("line");
    var dotTemp = cursor.querySelector("circle.temp");
    var dotFeels = cursor.querySelector("circle.feels");
    var baseLabel = svg.getAttribute("aria-label") || "逐小时气温曲线";
    var index = -1;
    function xOf(i) { return left + i * step; }
    function yOf(v) { return top + ((high - v) / span) * plotH; }
    function fmt(value) { return (value > 0 ? "+" : "") + value.toFixed(1); }
    function hide() {
      chart.classList.remove("is-reading");
      svg.classList.remove("is-reading");
      svg.setAttribute("aria-label", baseLabel);
    }
    function show(i) {
      index = Math.max(0, Math.min(temp.length - 1, i));
      var x = xOf(index);
      line.setAttribute("x1", x);
      line.setAttribute("x2", x);
      dotTemp.setAttribute("cx", x);
      dotTemp.setAttribute("cy", yOf(temp[index]));
      dotFeels.setAttribute("cx", x);
      dotFeels.setAttribute("cy", yOf(feels[index]));
      tip.textContent = "";
      var time = document.createElement("strong");
      time.textContent = hours[index] || "";
      var a = document.createElement("span");
      a.innerHTML = '<i class="tip-dot temp"></i>气温 ';
      a.appendChild(document.createTextNode(fmt(temp[index]) + "°C"));
      var b = document.createElement("span");
      b.innerHTML = '<i class="tip-dot feels"></i>体感 ';
      b.appendChild(document.createTextNode(fmt(feels[index]) + "°C"));
      tip.appendChild(time);
      tip.appendChild(a);
      tip.appendChild(b);
      chart.classList.add("is-reading");
      svg.classList.add("is-reading");
      svg.setAttribute("aria-label", hours[index] + " 气温 " + fmt(temp[index]) + " 摄氏度，体感 " + fmt(feels[index]) + " 摄氏度。左右方向键逐时读取，Esc 退出。");
      var svgRect = svg.getBoundingClientRect();
      var chartRect = chart.getBoundingClientRect();
      var tipWidth = tip.offsetWidth || 178;
      var px = svgRect.left - chartRect.left + (x / W) * svgRect.width;
      tip.style.left = Math.max(4, Math.min(chartRect.width - tipWidth - 4, px - tipWidth / 2)) + "px";
    }
    svg.addEventListener("pointermove", function (event) {
      var rect = svg.getBoundingClientRect();
      var viewX = ((event.clientX - rect.left) / rect.width) * W;
      show(Math.round((viewX - left) / step));
    });
    svg.addEventListener("pointerdown", function (event) {
      var rect = svg.getBoundingClientRect();
      var viewX = ((event.clientX - rect.left) / rect.width) * W;
      show(Math.round((viewX - left) / step));
    });
    svg.addEventListener("pointerleave", function () {
      if (document.activeElement !== svg) hide();
    });
    svg.addEventListener("blur", hide);
    svg.addEventListener("keydown", function (event) {
      var next = index;
      if (event.key === "ArrowRight") next = index < 0 ? 0 : index + 1;
      else if (event.key === "ArrowLeft") next = index < 0 ? temp.length - 1 : index - 1;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = temp.length - 1;
      else if (event.key === "Escape") { hide(); return; }
      else return;
      event.preventDefault();
      show(next);
    });
  }
  Array.prototype.forEach.call(document.querySelectorAll(".weather-chart"), setupWeatherChart);

  /* Wide atlas plates: keep the route in view on narrow screens instead of opening on empty map edge. */
  var mapScroll = document.querySelector(".map-scroll[data-focus-x]");
  if (mapScroll) {
    var centerMap = function () {
      var max = mapScroll.scrollWidth - mapScroll.clientWidth;
      if (max <= 1) return;
      var frac = Number(mapScroll.getAttribute("data-focus-x")) / 100;
      mapScroll.scrollLeft = Math.max(0, Math.min(max, frac * mapScroll.scrollWidth - mapScroll.clientWidth / 2));
    };
    centerMap();
    window.addEventListener("resize", centerMap);
  }

  /* Photography lightbox. Every large image remains ordinary content without JS. */
  var dialog = document.getElementById("lightbox");
  if (dialog && typeof dialog.showModal === "function") {
    var dialogImg = document.getElementById("lightbox-img");
    var dialogCount = document.getElementById("lightbox-count");
    var dialogTitle = document.getElementById("lightbox-title");
    var dialogCaption = document.getElementById("lightbox-caption");
    var dialogCredit = document.getElementById("lightbox-credit");
    var dialogClose = document.getElementById("lightbox-close");
    var dialogPrev = document.getElementById("lightbox-prev");
    var dialogNext = document.getElementById("lightbox-next");
    var lightboxItems = [];
    var lightboxIndex = 0;
    var lightboxTrigger = null;
    function textOf(node) {
      return node ? String(node.textContent || "").replace(/\s+/g, " ").trim() : "";
    }
    function describeImage(img) {
      var figure = img.closest("figure");
      var titleNode = null;
      var captionNode = null;
      var creditNode = null;
      if (figure) {
        if (figure.classList.contains("gallery-card")) {
          titleNode = figure.querySelector("figcaption h3");
          captionNode = figure.querySelector("figcaption p:not(.gallery-credit)");
          creditNode = figure.querySelector(".gallery-credit");
        } else if (figure.classList.contains("hotel-feature-media")) {
          captionNode = figure.querySelector("figcaption");
        } else {
          titleNode = figure.querySelector("figcaption strong");
          captionNode = figure.querySelector("figcaption span");
        }
      } else {
        var coverCredit = document.querySelector(".cover-credit");
        if (coverCredit) {
          titleNode = coverCredit.querySelector("strong");
          creditNode = coverCredit;
        }
      }
      return {
        src: img.currentSrc || img.getAttribute("src") || "",
        alt: img.getAttribute("alt") || "",
        title: textOf(titleNode) || img.getAttribute("alt") || "旅行图片",
        caption: textOf(captionNode),
        credit: textOf(creditNode),
      };
    }
    function renderLightbox() {
      var item = lightboxItems[lightboxIndex];
      if (!item) return;
      dialogImg.src = item.src;
      dialogImg.alt = item.alt;
      dialogTitle.textContent = item.title;
      dialogCaption.textContent = item.caption;
      dialogCaption.hidden = !item.caption || item.caption === item.title;
      dialogCredit.textContent = item.credit;
      dialogCredit.hidden = !item.credit;
      dialogCount.textContent = (lightboxIndex + 1) + " / " + lightboxItems.length;
    }
    function stepLightbox(delta) {
      lightboxIndex = (lightboxIndex + delta + lightboxItems.length) % lightboxItems.length;
      renderLightbox();
    }
    function openLightbox(index, trigger) {
      lightboxIndex = index;
      lightboxTrigger = trigger;
      renderLightbox();
      if (!dialog.open) dialog.showModal();
      root.classList.add("lightbox-open");
      if (dialogClose) dialogClose.focus();
    }
    Array.prototype.forEach.call(
      document.querySelectorAll(".day-hero img, .gallery-frame img, .hotel-feature-media img, .cover-media img"),
      function (img) {
        var index = lightboxItems.length;
        lightboxItems.push(describeImage(img));
        img.classList.add("is-zoomable");
        img.setAttribute("tabindex", "0");
        img.setAttribute("role", "button");
        img.setAttribute("aria-label", "放大查看：" + (img.getAttribute("alt") || "旅行图片"));
        img.addEventListener("click", function () { openLightbox(index, img); });
        img.addEventListener("keydown", function (event) {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            openLightbox(index, img);
          }
        });
      }
    );
    if (dialogClose) dialogClose.addEventListener("click", function () { dialog.close(); });
    if (dialogPrev) dialogPrev.addEventListener("click", function () { stepLightbox(-1); });
    if (dialogNext) dialogNext.addEventListener("click", function () { stepLightbox(1); });
    dialog.addEventListener("click", function (event) {
      if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener("keydown", function (event) {
      if (event.key === "ArrowRight") { event.preventDefault(); stepLightbox(1); }
      else if (event.key === "ArrowLeft") { event.preventDefault(); stepLightbox(-1); }
    });
    dialog.addEventListener("close", function () {
      root.classList.remove("lightbox-open");
      dialogImg.removeAttribute("src");
      if (lightboxTrigger && typeof lightboxTrigger.focus === "function") lightboxTrigger.focus();
    });
  }
})();
