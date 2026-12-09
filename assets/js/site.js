/* =========================================================
   Builds the pages from data.js.
   You normally don't need to edit this file.
   ========================================================= */

/* ---------- helpers ---------- */
const $ = (sel) => document.querySelector(sel);
const params = new URLSearchParams(location.search);

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}
const roomById = (id) => ROOMS.find((r) => r.id === id);
const workById = (id) => WORKS.find((w) => w.id === id);
const worksIn = (roomId) => WORKS.filter((w) => w.room === roomId);
/* the role line: your own words if you wrote them, otherwise the tags */
const roleText = (w) => w.role || (w.roles || []).join(" · ");

/* a small seeded random generator, so each work always gets the same shape */
function seeded(str) {
  let h = 2166136261;
  for (const ch of str) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return () => {
    h += 0x6D2B79F5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- the "sound object": a placeholder sculpture drawn from sound ----------
   An irregular stone-like outline, rings of waveform inside it, and a small
   glowing core whose color depends on the room. */
function soundObject(seedText, hue = 210) {
  const rnd = seeded(seedText);
  const cx = 200, cy = 200, N = 120;

  // a few low-frequency "harmonics" make the outline organic
  const harm = [2, 3, 5, 7].map((k) => ({ k, a: 6 + rnd() * 18, p: rnd() * Math.PI * 2 }));
  // shrink the whole shape so its widest point always fits inside the frame
  const peak = 160 + harm.reduce((s, h) => s + h.a, 0) * (160 / 150) + 2;
  const fit = Math.min(1, 182 / peak);
  const radius = (ang, base, jitter) =>
    (base + harm.reduce((s, h) => s + h.a * Math.sin(h.k * ang + h.p), 0) * (base / 150) + (rnd() - .5) * jitter) * fit;

  const ring = (base, jitter) => {
    let d = "";
    for (let i = 0; i <= N; i++) {
      const ang = (i / N) * Math.PI * 2;
      const r = radius(ang, base, jitter);
      d += (i ? "L" : "M") + (cx + r * Math.cos(ang)).toFixed(1) + " " + (cy + r * Math.sin(ang)).toFixed(1);
    }
    return d + "Z";
  };

  const id = "g" + Math.floor(rnd() * 1e9);
  const coreX = cx + (rnd() - .5) * 60, coreY = cy + (rnd() - .5) * 60;
  let rings = "";
  for (let i = 1; i <= 5; i++) {
    rings += `<path d="${ring(150 - i * 24, 2 + i * 1.6)}" fill="none" stroke="var(--object-edge)" stroke-width="${(1.1 - i * .12).toFixed(2)}" opacity="${(.9 - i * .12).toFixed(2)}"/>`;
  }
  const outer = ring(160, 3);   // the stone's outline (also keeps the glow inside it)

  return `
  <svg class="object" viewBox="0 0 400 400" role="img" aria-hidden="true" style="--hue:${hue}">
    <defs>
      <radialGradient id="${id}" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="hsl(${hue} 70% 62%)" stop-opacity=".95"/>
        <stop offset="45%" stop-color="hsl(${hue} 60% 70%)" stop-opacity=".35"/>
        <stop offset="100%" stop-color="hsl(${hue} 60% 70%)" stop-opacity="0"/>
      </radialGradient>
      <filter id="${id}s" x="-20%" y="-20%" width="140%" height="140%">
        <feDropShadow dx="0" dy="10" stdDeviation="12" flood-color="#000" flood-opacity=".10"/>
      </filter>
      <radialGradient id="${id}f" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="hsl(${hue} 95% 72%)" stop-opacity="1"/>
        <stop offset="35%" stop-color="hsl(${hue} 85% 66%)" stop-opacity=".75"/>
        <stop offset="100%" stop-color="hsl(${hue} 80% 66%)" stop-opacity="0"/>
      </radialGradient>
      <clipPath id="${id}c"><path d="${outer}"/></clipPath>
    </defs>
    <path class="stone" d="${outer}" fill="var(--object)" filter="url(#${id}s)"/>
    ${rings}
    <g clip-path="url(#${id}c)"><g class="core"><circle cx="${coreX.toFixed(1)}" cy="${coreY.toFixed(1)}" r="62" fill="url(#${id})"/></g><circle class="flare" cx="${coreX.toFixed(1)}" cy="${coreY.toFixed(1)}" r="150" fill="url(#${id}f)"/></g>
  </svg>`;
}

/* ---------- one exhibit on the floor ---------- */
function exhibit(work) {
  const room = roomById(work.room);
  const visual = work.image
    ? `<img class="object" src="${esc(work.image)}" alt="${esc(work.title)}" loading="lazy">`
    : soundObject(work.id, room?.hue);
  const second = work.year || roleText(work);
  return `
  <a class="exhibit" data-room="${work.room}" data-sid="${esc(work.id)}" href="work.html?id=${encodeURIComponent(work.id)}">
    ${visual}
    <span class="label"><span class="t">${esc(work.title)}</span><span class="y">${esc(second)}</span></span>
  </a>`;
}

/* ---------- media: turn each link into the right player ----------
   YouTube / Vimeo        -> video player
   SoundCloud             -> SoundCloud player
   .mp3 .wav .m4a .ogg    -> audio player (file in assets/audio/)
   anything else          -> a plain "Listen / watch" link            */
function mediaFor(url, title) {
  if (!url) return "";
  let m = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([\w-]{11})/);
  if (m) {
    const t = url.match(/[?&](?:t|start)=(\d+)/);   // start time, e.g. &t=322 starts at 5:22
    return `<iframe class="media" src="https://www.youtube-nocookie.com/embed/${m[1]}${t ? "?start=" + t[1] : ""}" title="${esc(title)}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen loading="lazy"></iframe>`;
  }
  m = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (m) return `<iframe class="media" src="https://player.vimeo.com/video/${m[1]}" title="${esc(title)}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen loading="lazy"></iframe>`;
  // short share links (on.soundcloud.com) can't load in the player, so they become a button
  if (/soundcloud\.com\//.test(url) && !/on\.soundcloud\.com/.test(url)) {
    const src = "https://w.soundcloud.com/player/?url=" + encodeURIComponent(url) +
      "&color=%231f1e1c&auto_play=false&hide_related=true&show_comments=false&show_user=true&show_reposts=false&visual=false";
    return `<iframe class="media-audio" src="${src}" title="${esc(title)}" loading="lazy" allow="autoplay"></iframe>`;
  }
  if (/\.(mp4|webm)(\?.*)?$/i.test(url)) {
    return `<video class="media" controls preload="metadata" playsinline src="${esc(url)}"></video>`;
  }
  if (/\.(mp3|wav|m4a|ogg)(\?.*)?$/i.test(url)) {
    return `<figure class="audio-file"><audio controls preload="none" src="${esc(url)}"></audio></figure>`;
  }
  if (/\.pdf(\?.*)?$/i.test(url)) {
    return `<p class="media-link"><a href="${esc(url)}" target="_blank" rel="noopener">View score (PDF) ↗</a></p>`;
  }
  // project pages (store, code, game jam) become a button
  const where = [
    [/github\.com/, "View the project on GitHub"],
    [/store\.steampowered\.com/, "View on Steam"],
    [/itch\.io/, "Play on itch.io"],
    [/instagram\.com/, "See more on Instagram"],
    [/calendar\.mit\.edu/, "View the event at MIT"],
    [/soundcloud\.com/, "Listen on SoundCloud"],
    [/spotify\.com/, "Listen on Spotify"],
    [/music\.163\.com/, "Listen on NetEase Cloud Music"],
    [/bandcamp\.com/, "Listen on Bandcamp"]
  ].find(([re]) => re.test(url));
  return `<p class="media-link"><a href="${esc(url)}" target="_blank" rel="noopener">${where ? where[1] : "Visit the project"} ↗</a></p>`;
}

function mediaBlock(work) {
  // only real links count; notes like "coming later" are ignored
  // each link can have a short caption (captions[0] for link, captions[1] for link2)
  const real = (u) => /^(https?:\/\/|assets\/)/.test(u || "");
  const caps = work.captions || [];
  const pairs = [[work.link, caps[0]], [work.link2, caps[1]], [work.video, ""]].filter(([u]) => real(u));
  const isButton = (h) => h.startsWith('<p class="media-link"');
  const parts = pairs.map(([u, cap]) => {
    const h = mediaFor(u, work.title);
    return cap && !isButton(h) ? `<figure class="media-fig"><figcaption>${esc(cap)}</figcaption>${h}</figure>` : h;
  });
  const players = parts.filter((h) => !isButton(h)).join("");
  const buttons = parts.filter(isButton).join("");
  // pictures: a swipeable carousel for 3 or more, a simple grid for 1 or 2
  const sets = (work.galleries || []).slice();
  if ((work.images || []).length) sets.unshift({ label: "", images: work.images });
  const gallery = sets.map((set) => set.images.length > 2 ? carousel(set, work.title) : simpleGallery(set.images, work.title)).join("");
  // order: players, then pictures, then project buttons
  return { html: players + gallery + buttons, buttons, hasPlayer: !!players, hasVideo: /class="media[" ]/.test(players), hasGallery: !!gallery };
}

const NUM = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight"];
const roomsLede = () => `${NUM[ROOMS.length] || ROOMS.length} rooms. Step into one.`;


/* ---------- pictures ---------- */
function picAttrs(im, title) {
  const src = typeof im === "string" ? im : im.src;
  const alt = (typeof im === "string" ? "" : im.alt) || title;
  return { src, alt };
}
function simpleGallery(images, title) {
  return `<div class="gallery">${images.map((im) => {
    const { src, alt } = picAttrs(im, title);
    return `<a href="${esc(src)}" target="_blank" rel="noopener"><img src="${esc(src)}" alt="${esc(alt)}" loading="lazy"></a>`;
  }).join("")}</div>`;
}
function carousel(set, title) {
  const n = set.images.length;
  return `
  <section class="carousel${set.shape === "tall" ? " tall" : ""}" aria-label="${esc(set.label || "Photos")}">
    <div class="carousel-head">
      <span class="carousel-label">${esc(set.label || "")}</span>
      <span class="carousel-nav">
        <button type="button" class="prev" aria-label="Previous picture">←</button>
        <span class="count" aria-live="polite">1 / ${n}</span>
        <button type="button" class="next" aria-label="Next picture">→</button>
      </span>
    </div>
    <div class="carousel-track" tabindex="0">
      ${set.images.map((im, i) => {
        const { src, alt } = picAttrs(im, title);
        return `<a href="${esc(src)}" target="_blank" rel="noopener"><img src="${esc(src)}" alt="${esc(alt)}" ${i > 1 ? 'loading="lazy"' : ""}></a>`;
      }).join("")}
    </div>
  </section>`;
}
function initCarousels(root) {
  root.querySelectorAll(".carousel").forEach((c) => {
    const track = c.querySelector(".carousel-track");
    const slides = [...track.children];
    const prev = c.querySelector(".prev"), next = c.querySelector(".next"), count = c.querySelector(".count");
    const current = () => {
      const x = track.scrollLeft;
      let best = 0;
      slides.forEach((s, i) => { if (Math.abs(s.offsetLeft - track.offsetLeft - x) < Math.abs(slides[best].offsetLeft - track.offsetLeft - x)) best = i; });
      return best;
    };
    const update = () => {
      const i = current();
      const laidOut = track.clientWidth > 0;   // a hidden tab has no width yet
      const atEnd = laidOut && track.scrollLeft + track.clientWidth >= track.scrollWidth - 4;
      count.textContent = `${atEnd ? slides.length : i + 1} / ${slides.length}`;
      prev.disabled = track.scrollLeft <= 4;
      next.disabled = atEnd;
    };
    const go = (d) => {
      const i = Math.max(0, Math.min(slides.length - 1, current() + d));
      track.scrollTo({ left: slides[i].offsetLeft - track.offsetLeft, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    };
    prev.addEventListener("click", () => go(-1));
    next.addEventListener("click", () => go(1));
    track.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight") { e.preventDefault(); go(1); }
      if (e.key === "ArrowLeft") { e.preventDefault(); go(-1); }
    });
    let t; track.addEventListener("scroll", () => { clearTimeout(t); t = setTimeout(update, 60); }, { passive: true });
    window.addEventListener("resize", update);
    track.querySelectorAll("img").forEach((img) => img.addEventListener("load", update));
    update();
  });
}

/* ---------- page renderers ---------- */
const pages = {
  main() {
    const list = (typeof FEATURED !== "undefined" ? FEATURED.map(workById).filter(Boolean) : WORKS.filter((w) => w.featured));
    $("#floor").innerHTML = list.map(exhibit).join("");
  },

  works() {
    // 1. the filter buttons
    const bar = $("#filters");
    const choices = ["All", ...FILTERS.map((f) => f.label)];
    bar.innerHTML = choices.map((c) =>
      `<button type="button" data-role="${esc(c)}">${esc(c)}</button>`).join("");

    // 2. every work on one floor (used when a filter is on)
    const floor = $("#floor");
    floor.innerHTML = WORKS.map(exhibit).join("");
    [...floor.children].forEach((el, i) => { el.dataset.roles = (WORKS[i].roles || []).join("|"); });

    // 3. show rooms for "All", or light up only the works with that role
    function show(role) {
      const group = FILTERS.find((f) => f.label === role);
      const all = !group;
      const has = (el) => !all && el.dataset.roles.split("|").some((r) => group.roles.includes(r));
      bar.querySelectorAll("button").forEach((b) =>
        b.setAttribute("aria-pressed", String(b.dataset.role === (all ? "All" : role))));
      $("#rooms").hidden = !all;
      floor.hidden = all;
      $("#works-lede").textContent = all ? roomsLede() : `Works in ${role}.`;
      if (!all) {
        // lit works move to the front of the wall, dimmed ones after
        const items = [...floor.children];
        const lit = has;
        [...items.filter(lit), ...items.filter((el) => !lit(el))].forEach((el) => floor.appendChild(el));
        items.forEach((el) => {
          const on = has(el);
          el.classList.toggle("dim", !on);
          el.tabIndex = on ? 0 : -1;
          el.setAttribute("aria-hidden", String(!on));
        });
      }
      const url = all ? "works.html" : `works.html?role=${encodeURIComponent(role)}`;
      history.replaceState(null, "", url);
    }
    bar.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (b) show(b.dataset.role);
    });

    // 4. the rooms
    $("#rooms").innerHTML = ROOMS.map((r) => {
      const n = worksIn(r.id).length;
      return `
      <li>
        <a class="exhibit room" data-room="${r.id}" data-sid="room-${r.id}" href="room.html?r=${encodeURIComponent(r.id)}">
          ${soundObject("room-" + r.id, r.hue)}
          <span class="label"><span class="t">${esc(r.title)}</span>
          <span class="y count">${n} ${n === 1 ? "work" : "works"}</span></span>
        </a>
      </li>`;
    }).join("");

    // open with the filter from the link, e.g. works.html?role=Composer
    show(params.get("role"));
  },

  room() {
    const room = roomById(params.get("r")) || ROOMS[0];
    document.title = `${room.title} · Anqi Wu`;
    $("#room-title").textContent = room.title;
    $("#room-blurb").textContent = room.blurb;
    $("#floor").innerHTML = worksIn(room.id).map(exhibit).join("");
  },

  work() {
    const work = workById(params.get("id"));
    const box = $("#work");
    if (!work) {
      box.innerHTML = `<a class="back" href="works.html">← All works</a><h1>This work isn't on view.</h1>`;
      return;
    }
    const room = roomById(work.room);
    document.title = `${work.title} · Anqi Wu`;

    const list = worksIn(work.room);
    const i = list.indexOf(work);
    const prev = list[(i - 1 + list.length) % list.length];
    const next = list[(i + 1) % list.length];

    const mb = mediaBlock(work);
    const embed = mb.hasVideo || mb.hasGallery;   // a video already shows the work, so skip the sound object
    const waiting = work.pending || (work.status ? "" : ({
      video: "Video coming soon", audio: "Audio coming soon", "audio+score": "Audio and score coming soon",
      "video+audio": "Video coming soon", images: "", none: "Coming soon"
    })[work.media || "none"]) || "";
    // nothing to watch or see yet: show the "coming soon" note, then any project buttons
    const media = (mb.hasPlayer || mb.hasGallery)
      ? mb.html
      : (waiting ? `<div class="media-pending">${esc(waiting)}</div>` : "") + mb.buttons;

    const visual = work.image
      ? `<img class="hero" src="${esc(work.image)}" alt="${esc(work.title)}">`
      : `<div class="hero">${soundObject(work.id, room?.hue)}</div>`;

    const meta = [work.year, work.status, roleText(work), room?.title].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join("");

    box.innerHTML = `
      <a class="back" data-room="${work.room}" data-sid="room-${work.room}" href="room.html?r=${encodeURIComponent(work.room)}">← ${esc(room?.title)}</a>
      <h1>${esc(work.title)}</h1>
      <p class="meta">${meta}</p>
      ${work.credit ? `<p class="credit">${esc(work.credit)}</p>` : ""}
      ${embed ? "" : visual}
      ${media}
      <h2>About this work</h2>
      <p>${esc(work.summary)}</p>
      ${(work.notes || []).map((p) => `<p>${esc(p)}</p>`).join("")}
      ${(work.sections || []).map((sec) => `
        <h2>${esc(sec.heading)}</h2>
        ${(sec.paras || []).map((p) => `<p>${esc(p)}</p>`).join("")}
        ${(sec.list || []).length ? `<ul class="points">${sec.list.map((li) => {
          const k = li.indexOf(": ");
          return k > 0 && k < 24 ? `<li><b>${esc(li.slice(0, k))}</b>${esc(li.slice(k))}</li>` : `<li>${esc(li)}</li>`;
        }).join("")}</ul>` : ""}`).join("")}
      ${work.tools?.length ? `<h2>Tools</h2><ul class="tools">${work.tools.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}
      ${list.length > 1 ? `
      <nav class="next-prev">
        ${list.length > 2 ? `<a href="work.html?id=${encodeURIComponent(prev.id)}">← ${esc(prev.title)}</a>` : "<span></span>"}
        <a href="work.html?id=${encodeURIComponent(next.id)}">${esc(next.title)} →</a>
      </nav>` : ""}`;
    initCarousels(box);
  }
};

/* run the renderer named on <body data-page="..."> */
document.addEventListener("DOMContentLoaded", () => {
  const page = document.body.dataset.page;
  if (pages[page]) pages[page]();
  const y = $("#year");
  if (y) y.textContent = new Date().getFullYear();
});
