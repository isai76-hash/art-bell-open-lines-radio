/* =====================================================================
   KNYE 640 AM — High Desert Open Lines & Ghost to Ghost Radio Engine
   Streams verified Art Bell broadcasts strictly from archive.org.
   ===================================================================== */

(() => {
  "use strict";

  const CHANNELS = {
    all: {
      id: "all",
      freq: 640,
      label: "640 AM",
      name: "All Shows",
      filter: () => true,
    },
    "open-lines": {
      id: "open-lines",
      freq: 720,
      label: "720 AM",
      name: "Open Lines",
      filter: (s) => s.category === "open-lines",
    },
    classic: {
      id: "classic",
      freq: 840,
      label: "840 AM",
      name: "Classic ’93–’99",
      filter: (s) => s.year <= 1999,
    },
    mitd: {
      id: "mitd",
      freq: 910,
      label: "910 AM",
      name: "Midnight Desert",
      filter: (s) => s.year >= 2013,
    },
    "ghost-to-ghost": {
      id: "ghost-to-ghost",
      freq: 1031,
      label: "1031 AM",
      name: "Ghost to Ghost",
      filter: (s) => s.category === "ghost-to-ghost",
    },
  };

  // Same strict exclusion rules used by build_catalog.py for live archive.org sync
  const SYNC_COLLECTIONS = [
    "coast-to-coast-am-with-art-bell-ghost-to-ghost",
    "coast-to-coast-am-w-art-bell-open-lines-collection",
    "Art-Bell_Midnight_In_the_Desert",
    "ultimate-ultimate-art-bell-collection",
    "GhosttoGhost2of3",
    "AllGhosttoGhost3of3",
  ];

  const EXCLUDE_PATTERNS = [
    /\bpartial\b/i,
    /\bh1 only\b/i,
    /hour\s*1\s*&\s*2/i,
    /\(hour 1\)/i,
    /september 11, 2001 show/i,
    /farewell show/i,
    /retirement announcement/i,
    /show ends early/i,
    /christmas eve/i,
    /hoagland/i,
    /shostak/i,
    /roy spencer/i,
    /rick strassman/i,
    /michael lynch/i,
    /brian o'?leary/i,
    /alan keyes/i,
    /tom kasmer/i,
    /brian alexander/i,
    /hector armstrong/i,
    /peter davenport/i,
    /jim dilettoso/i,
    /stan deyo/i,
    /martin caidin/i,
    /sarah james/i,
    /randy eaton/i,
    /nick pope/i,
    /linda howe/i,
    /moulton howe/i,
    /timothy o'?reilly/i,
    /ed dames/i,
    /ray crowe/i,
    /david anderson/i,
    /charles watson/i,
    /ghost phenomenon/i,
    /paris attacks/i,
    /san bernardino/i,
    /react to 911/i,
    /to war or not/i,
    /terrorism/i,
    /coming gas crisis/i,
    /news,\s*commentary/i,
  ];

  const STORAGE_KEYS = {
    saved: "knye_saved_shows_v1",
    extraShows: "knye_synced_shows_v1",
    volume: "knye_volume_v1",
    sfx: "knye_sfx_v1",
    amEq: "knye_am_eq_v1",
    channel: "knye_channel_v1",
  };

  // ---------------- DOM References ----------------
  const el = {
    audio: document.getElementById("radioAudio"),
    headerFreq: document.getElementById("headerFreq"),
    utcClock: document.getElementById("utcClock"),
    syncBtn: document.getElementById("syncBtn"),
    syncBtnLabel: document.getElementById("syncBtnLabel"),
    auditBtn: document.getElementById("auditBtn"),
    auditDialog: document.getElementById("auditDialog"),
    closeAuditBtn: document.getElementById("closeAuditBtn"),
    auditStatsRow: document.getElementById("auditStatsRow"),
    excludedCountLabel: document.getElementById("excludedCountLabel"),
    excludedList: document.getElementById("excludedList"),

    signalLamp: document.getElementById("signalLamp"),
    statusText: document.getElementById("statusText"),
    modeBadge: document.getElementById("modeBadge"),
    categoryLabel: document.getElementById("categoryLabel"),
    showDate: document.getElementById("showDate"),
    showEra: document.getElementById("showEra"),
    archiveLink: document.getElementById("archiveLink"),
    showTitle: document.getElementById("showTitle"),
    showTags: document.getElementById("showTags"),

    scopeCanvas: document.getElementById("scopeCanvas"),
    scopeModeLabel: document.getElementById("scopeModeLabel"),
    vuReadout: document.getElementById("vuReadout"),
    vuFill: document.getElementById("vuFill"),

    dialTicks: document.getElementById("dialTicks"),
    dialMarkers: document.getElementById("dialMarkers"),
    dialNeedle: document.getElementById("dialNeedle"),
    dialFooter: document.getElementById("dialFooter"),

    elapsedTime: document.getElementById("elapsedTime"),
    durationTime: document.getElementById("durationTime"),
    remainingTime: document.getElementById("remainingTime"),
    streamNotice: document.getElementById("streamNotice"),
    liveOffsetHint: document.getElementById("liveOffsetHint"),
    seekSlider: document.getElementById("seekSlider"),
    scrubberFill: document.getElementById("scrubberFill"),

    prevBtn: document.getElementById("prevBtn"),
    back30Btn: document.getElementById("back30Btn"),
    playBtn: document.getElementById("playBtn"),
    playIcon: document.getElementById("playIcon"),
    pauseIcon: document.getElementById("pauseIcon"),
    playBtnLabel: document.getElementById("playBtnLabel"),
    fwd30Btn: document.getElementById("fwd30Btn"),
    nextBtn: document.getElementById("nextBtn"),
    liveBtn: document.getElementById("liveBtn"),
    randomBtn: document.getElementById("randomBtn"),

    muteBtn: document.getElementById("muteBtn"),
    volHighIcon: document.getElementById("volHighIcon"),
    volMuteIcon: document.getElementById("volMuteIcon"),
    volumeSlider: document.getElementById("volumeSlider"),
    speedSelect: document.getElementById("speedSelect"),
    sleepSelect: document.getElementById("sleepSelect"),
    amToneBtn: document.getElementById("amToneBtn"),
    sfxBtn: document.getElementById("sfxBtn"),

    channelBtns: Array.from(document.querySelectorAll(".channel-btn")),
    countAll: document.getElementById("countAll"),
    countOpenLines: document.getElementById("countOpenLines"),
    countGhost: document.getElementById("countGhost"),
    countClassic: document.getElementById("countClassic"),
    countMitd: document.getElementById("countMitd"),

    upNextDate: document.getElementById("upNextDate"),
    upNextTitle: document.getElementById("upNextTitle"),
    upNextTime: document.getElementById("upNextTime"),
    playUpNextBtn: document.getElementById("playUpNextBtn"),

    catalogSummary: document.getElementById("catalogSummary"),
    searchInput: document.getElementById("searchInput"),
    filterTabs: Array.from(document.querySelectorAll(".filter-tab")),
    showList: document.getElementById("showList"),
  };

  // ---------------- State ----------------
  const baseCatalog = window.ART_BELL_CATALOG || { shows: [], stats: {}, excludedSamples: [] };
  const state = {
    allShows: [],
    excludedSamples: [...(baseCatalog.excludedSamples || [])],
    rejectedTotal: baseCatalog.stats?.rejectedCount || 0,
    channelId: loadStorage(STORAGE_KEYS.channel, "all"),
    rotations: {},
    currentIndex: 0,
    currentShow: null,
    isLiveSynced: true,
    queuedShowId: null,
    pendingSeekSeconds: null,
    isSeeking: false,
    corsMode: true,
    corsFallbackTriedForId: null,
    libraryFilter: "all",
    searchQuery: "",
    savedIds: new Set(loadJSON(STORAGE_KEYS.saved, [])),
    sfxEnabled: loadJSON(STORAGE_KEYS.sfx, true),
    amEqEnabled: loadJSON(STORAGE_KEYS.amEq, false),
    sleepEndTime: null,
    sleepAtEnd: false,
    noticeTimer: null,
    lastVolume: 0.85,
  };

  // Web Audio graph
  let audioCtx = null;
  let mediaSourceNode = null;
  let analyserNode = null;
  let hpFilter = null;
  let lpFilter = null;
  let gainConnected = false;
  let scopeData = null;

  // ---------------- Utilities ----------------
  function loadStorage(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v !== null ? v : fallback;
    } catch {
      return fallback;
    }
  }

  function loadJSON(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v ? JSON.parse(v) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJSON(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {
      // ignore storage errors
    }
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    return [h, m, rem].map((n) => String(n).padStart(2, "0")).join(":");
  }

  function formatHours(sec) {
    return `${(sec / 3600).toFixed(1)} hrs`;
  }

  function formatShortDuration(sec) {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  }

  function hashString(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function seededShuffle(list, seed) {
    const arr = [...list];
    let s = seed >>> 0;
    const rand = () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[c]));
  }

  function showNotice(msg, durationMs = 4500) {
    el.streamNotice.textContent = msg;
    clearTimeout(state.noticeTimer);
    if (durationMs > 0) {
      state.noticeTimer = setTimeout(() => {
        if (el.streamNotice.textContent === msg) {
          el.streamNotice.textContent = "";
        }
      }, durationMs);
    }
  }

  // ---------------- Catalog & 24/7 Live Schedule ----------------
  function mergeCatalog() {
    const extras = loadJSON(STORAGE_KEYS.extraShows, []);
    const byId = new Map();
    for (const s of baseCatalog.shows || []) {
      byId.set(s.id, s);
    }
    for (const s of extras) {
      if (s && s.id && s.url && !byId.has(s.id)) {
        byId.set(s.id, s);
      }
    }
    state.allShows = Array.from(byId.values()).sort((a, b) =>
      a.date.localeCompare(b.date) || a.category.localeCompare(b.category)
    );
    buildRotations();
    updateCounts();
  }

  function buildRotations() {
    state.rotations = {};
    for (const [id, ch] of Object.entries(CHANNELS)) {
      const subset = state.allShows.filter(ch.filter);
      const shuffled = seededShuffle(subset, hashString(`KNYE-${id}-1997`));
      let cursor = 0;
      const entries = shuffled.map((show) => {
        const startOffset = cursor;
        const dur = Math.max(60, show.duration || 9600);
        cursor += dur;
        return { show, startOffset, duration: dur };
      });
      state.rotations[id] = { entries, totalDuration: cursor };
    }
  }

  function getLiveSlot(channelId = state.channelId) {
    const rot = state.rotations[channelId];
    if (!rot || !rot.entries.length || rot.totalDuration <= 0) {
      return { index: 0, show: null, offsetSec: 0 };
    }
    const nowSec = Math.floor(Date.now() / 1000);
    const pos = nowSec % rot.totalDuration;
    for (let i = 0; i < rot.entries.length; i++) {
      const entry = rot.entries[i];
      if (pos >= entry.startOffset && pos < entry.startOffset + entry.duration) {
        return {
          index: i,
          show: entry.show,
          offsetSec: pos - entry.startOffset,
        };
      }
    }
    return { index: 0, show: rot.entries[0].show, offsetSec: 0 };
  }

  function getNextShowInfo() {
    if (state.queuedShowId) {
      const q = state.allShows.find((s) => s.id === state.queuedShowId);
      if (q) return { show: q, queued: true };
    }
    const rot = state.rotations[state.channelId];
    if (!rot || !rot.entries.length) return { show: null, queued: false };
    const nextIdx = (state.currentIndex + 1) % rot.entries.length;
    return { show: rot.entries[nextIdx].show, queued: false };
  }

  function updateCounts() {
    const all = state.allShows.length;
    const ol = state.allShows.filter(CHANNELS["open-lines"].filter).length;
    const g2g = state.allShows.filter(CHANNELS["ghost-to-ghost"].filter).length;
    const classic = state.allShows.filter(CHANNELS.classic.filter).length;
    const mitd = state.allShows.filter(CHANNELS.mitd.filter).length;
    const totalSec = state.allShows.reduce((acc, s) => acc + (s.duration || 0), 0);

    el.countAll.textContent = `${all} verified shows`;
    el.countOpenLines.textContent = `${ol} pure call-in nights`;
    el.countGhost.textContent = `${g2g} ghost specials`;
    el.countClassic.textContent = `${classic} broadcasts`;
    el.countMitd.textContent = `${mitd} broadcasts`;
    el.catalogSummary.textContent = `${all} shows · ${formatHours(totalSec)}`;
  }

  // ---------------- Analog Frequency Dial ----------------
  function initDial() {
    const minFreq = 540;
    const maxFreq = 1600;
    const freqToPct = (f) => ((f - minFreq) / (maxFreq - minFreq)) * 100;

    el.dialTicks.innerHTML = "";
    const tickCount = 54;
    for (let i = 0; i <= tickCount; i++) {
      const tick = document.createElement("span");
      tick.className = "dial-tick" + (i % 6 === 0 ? " is-major" : "");
      el.dialTicks.appendChild(tick);
    }

    el.dialMarkers.innerHTML = "";
    for (const ch of Object.values(CHANNELS)) {
      const m = document.createElement("span");
      m.className = "dial-marker";
      m.dataset.channel = ch.id;
      m.style.left = `${freqToPct(ch.freq)}%`;
      m.textContent = ch.freq;
      el.dialMarkers.appendChild(m);
    }

    if (el.dialFooter) {
      el.dialFooter.innerHTML = "";
      const labels = [
        { freq: 540, text: "540", cls: "is-edge-left" },
        { freq: 700, text: "700" },
        { freq: 840, text: "840" },
        { freq: 1000, text: "1000" },
        { freq: 1200, text: "1200" },
        { freq: 1400, text: "1400" },
        { freq: 1600, text: "1600 kHz", cls: "is-edge-right" },
      ];
      for (const item of labels) {
        const span = document.createElement("span");
        if (item.cls) span.className = item.cls;
        span.style.left = `${freqToPct(item.freq)}%`;
        span.textContent = item.text;
        el.dialFooter.appendChild(span);
      }
    }
    updateDialNeedle();
  }

  function updateDialNeedle() {
    const ch = CHANNELS[state.channelId] || CHANNELS.all;
    const pct = ((ch.freq - 540) / (1600 - 540)) * 100;
    el.dialNeedle.style.left = `${pct}%`;
    el.headerFreq.textContent = ch.label;
    for (const m of el.dialMarkers.querySelectorAll(".dial-marker")) {
      m.classList.toggle("is-active", m.dataset.channel === state.channelId);
    }
    for (const btn of el.channelBtns) {
      btn.classList.toggle("is-active", btn.dataset.channel === state.channelId);
    }
  }

  // ---------------- Web Audio API (Scope, AM EQ, Tuning Static) ----------------
  function ensureAudioContext() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function connectMediaGraph() {
    if (gainConnected || !state.corsMode) return;
    const ctx = ensureAudioContext();
    if (!ctx) return;
    try {
      mediaSourceNode = ctx.createMediaElementSource(el.audio);
      hpFilter = ctx.createBiquadFilter();
      hpFilter.type = "highpass";
      lpFilter = ctx.createBiquadFilter();
      lpFilter.type = "lowpass";
      analyserNode = ctx.createAnalyser();
      analyserNode.fftSize = 512;
      analyserNode.smoothingTimeConstant = 0.78;
      scopeData = new Uint8Array(analyserNode.fftSize);

      mediaSourceNode.connect(hpFilter);
      hpFilter.connect(lpFilter);
      lpFilter.connect(analyserNode);
      analyserNode.connect(ctx.destination);
      gainConnected = true;
      applyAmEq();
    } catch {
      // Fallback safely if browser blocks createMediaElementSource
      analyserNode = null;
    }
  }

  function applyAmEq() {
    if (!hpFilter || !lpFilter || !audioCtx) return;
    const now = audioCtx.currentTime;
    if (state.amEqEnabled) {
      hpFilter.frequency.setTargetAtTime(220, now, 0.08);
      lpFilter.frequency.setTargetAtTime(3400, now, 0.08);
      lpFilter.Q.setTargetAtTime(1.1, now, 0.08);
    } else {
      hpFilter.frequency.setTargetAtTime(20, now, 0.08);
      lpFilter.frequency.setTargetAtTime(20000, now, 0.08);
      lpFilter.Q.setTargetAtTime(0.7, now, 0.08);
    }
  }

  function playTuningStatic() {
    if (!state.sfxEnabled) return;
    const ctx = ensureAudioContext();
    if (!ctx) return;
    try {
      const dur = 0.28;
      const sampleRate = ctx.sampleRate;
      const buffer = ctx.createBuffer(1, Math.floor(sampleRate * dur), sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        const env = Math.sin((i / data.length) * Math.PI);
        data[i] = (Math.random() * 2 - 1) * env * 0.28;
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;

      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(900, ctx.currentTime);
      bp.frequency.exponentialRampToValueAtTime(2400, ctx.currentTime + dur);
      bp.Q.value = 1.6;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.18, ctx.currentTime + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);

      src.connect(bp);
      bp.connect(gain);
      gain.connect(ctx.destination);
      src.start();
    } catch {
      // non-fatal
    }
  }

  // ---------------- Oscilloscope & VU Renderer ----------------
  const scopeCtx = el.scopeCanvas.getContext("2d");
  let animPhase = 0;

  function drawScope() {
    const w = el.scopeCanvas.width;
    const h = el.scopeCanvas.height;
    const mid = h / 2;
    animPhase += 0.04;

    scopeCtx.clearRect(0, 0, w, h);

    // Subtle graticule crosshair
    scopeCtx.strokeStyle = "rgba(237, 232, 222, 0.06)";
    scopeCtx.lineWidth = 1;
    scopeCtx.beginPath();
    scopeCtx.moveTo(0, mid);
    scopeCtx.lineTo(w, mid);
    for (let x = w / 6; x < w; x += w / 6) {
      scopeCtx.moveTo(x, 0);
      scopeCtx.lineTo(x, h);
    }
    scopeCtx.stroke();

    const isPlaying = !el.audio.paused && !el.audio.ended;
    const isGhost = state.currentShow?.category === "ghost-to-ghost";
    const traceColor = isGhost ? "#9ec4ac" : "#f5be70";
    const glowColor = isGhost ? "rgba(127, 169, 143, 0.45)" : "rgba(245, 190, 112, 0.45)";

    let rms = 0;
    scopeCtx.beginPath();
    scopeCtx.strokeStyle = traceColor;
    scopeCtx.lineWidth = 1.75;
    scopeCtx.shadowColor = glowColor;
    scopeCtx.shadowBlur = isPlaying ? 8 : 3;

    if (isPlaying && analyserNode && scopeData && state.corsMode) {
      analyserNode.getByteTimeDomainData(scopeData);
      const step = w / (scopeData.length - 1);
      for (let i = 0; i < scopeData.length; i++) {
        const v = (scopeData[i] - 128) / 128;
        rms += v * v;
        const y = mid + v * (h * 0.42) * 1.45;
        if (i === 0) scopeCtx.moveTo(0, y);
        else scopeCtx.lineTo(i * step, y);
      }
      rms = Math.min(1, Math.sqrt(rms / scopeData.length) * 3.8);
      el.scopeModeLabel.textContent = state.amEqEnabled ? "LIVE AUDIO · AM EQ" : "LIVE AUDIO SCOPE";
    } else if (isPlaying) {
      // Gentle carrier modulation fallback if stream is playing without CORS analyser
      for (let x = 0; x <= w; x += 3) {
        const nx = x / w;
        const env = Math.sin(nx * Math.PI);
        const mod =
          Math.sin(nx * 24 + animPhase * 3.4) * 0.45 +
          Math.sin(nx * 53 - animPhase * 5.2) * 0.25 +
          (Math.random() - 0.5) * 0.14;
        const y = mid + mod * env * (h * 0.26);
        if (x === 0) scopeCtx.moveTo(x, y);
        else scopeCtx.lineTo(x, y);
      }
      rms = 0.34 + 0.18 * Math.abs(Math.sin(animPhase * 1.9));
      el.scopeModeLabel.textContent = "CARRIER SIGNAL";
    } else {
      // Quiet desert night carrier idle trace
      for (let x = 0; x <= w; x += 4) {
        const nx = x / w;
        const y = mid + Math.sin(nx * 10 + animPhase * 0.8) * 1.8;
        if (x === 0) scopeCtx.moveTo(x, y);
        else scopeCtx.lineTo(x, y);
      }
      rms = 0.02;
      el.scopeModeLabel.textContent = "STANDBY CARRIER";
    }

    scopeCtx.stroke();
    scopeCtx.shadowBlur = 0;

    const pct = Math.round(rms * 100);
    el.vuFill.style.width = `${pct}%`;
    el.vuReadout.textContent = isPlaying
      ? `${pct > 75 ? "PEAK" : pct > 30 ? "STRONG" : "LOCK"} ${pct}%`
      : "STANDBY";

    requestAnimationFrame(drawScope);
  }

  // ---------------- Player Engine ----------------
  function setStatus(kind, text) {
    el.signalLamp.dataset.state = kind;
    el.statusText.textContent = text;
  }

  function updatePlayButton() {
    const playing = !el.audio.paused && !el.audio.ended;
    el.playIcon.toggleAttribute("hidden", playing);
    el.pauseIcon.toggleAttribute("hidden", !playing);
    el.playBtnLabel.textContent = playing ? "ON AIR" : "TUNE IN";
    el.playBtn.setAttribute("aria-label", playing ? "Pause broadcast" : "Tune in and play radio stream");
  }

  function renderCurrentShow() {
    const s = state.currentShow;
    if (!s) return;

    el.showDate.textContent = s.date;
    el.showEra.textContent = s.era;
    el.showTitle.textContent = s.title;
    el.archiveLink.href = s.detailsUrl || `https://archive.org/details/${s.archiveId}`;

    const isGhost = s.category === "ghost-to-ghost";
    el.categoryLabel.textContent = isGhost ? "GHOST TO GHOST" : "OPEN LINES";
    el.categoryLabel.classList.toggle("is-ghost", isGhost);

    el.modeBadge.textContent = state.isLiveSynced ? "LIVE ROTATION" : "ON DEMAND";
    el.modeBadge.classList.toggle("is-live", state.isLiveSynced);
    el.liveBtn.classList.toggle("is-synced", state.isLiveSynced);
    el.liveBtn.textContent = state.isLiveSynced ? "LIVE" : "SYNC LIVE";

    el.showTags.innerHTML = (s.tags || [])
      .map((t) => `<span class="show-tag">${escapeHtml(t)}</span>`)
      .join("");

    document.title = `${s.title} (${s.date}) — KNYE ${CHANNELS[state.channelId].label}`;
    updateUpNext();
    renderLibrary();
    updateMediaSession();
  }

  function updateUpNext() {
    const { show: next, queued } = getNextShowInfo();
    if (!next) {
      el.upNextDate.textContent = "----.--.--";
      el.upNextTitle.textContent = "—";
      el.upNextTime.textContent = "";
      return;
    }
    el.upNextDate.textContent = next.date;
    el.upNextTitle.textContent = queued ? `[Queued] ${next.title}` : next.title;
    const dur = state.currentShow?.duration || el.audio.duration || 0;
    const cur = el.audio.currentTime || 0;
    const rem = Math.max(0, dur - cur);
    el.upNextTime.textContent = rem > 0 ? `in ${formatShortDuration(rem)}` : formatShortDuration(next.duration);
  }

  function updateMediaSession() {
    if (!("mediaSession" in navigator) || !state.currentShow) return;
    const s = state.currentShow;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: s.title,
        artist: `Art Bell · ${s.era}`,
        album: s.category === "ghost-to-ghost" ? "Ghost to Ghost AM (archive.org)" : "Open Lines (archive.org)",
      });
      navigator.mediaSession.setActionHandler("play", () => togglePlay());
      navigator.mediaSession.setActionHandler("pause", () => togglePlay());
      navigator.mediaSession.setActionHandler("nexttrack", () => playNextShow());
      navigator.mediaSession.setActionHandler("previoustrack", () => playPrevShow());
    } catch {
      // ignore unsupported handlers
    }
  }

  function loadShow(show, { offsetSec = 0, autoplay = false, isLive = false, index = null } = {}) {
    if (!show) return;
    state.currentShow = show;
    state.isLiveSynced = isLive;
    state.pendingSeekSeconds = Math.max(0, offsetSec);
    state.corsFallbackTriedForId = null;

    if (index !== null) {
      state.currentIndex = index;
    } else {
      const rot = state.rotations[state.channelId];
      const found = rot ? rot.entries.findIndex((e) => e.show.id === show.id) : -1;
      if (found >= 0) state.currentIndex = found;
    }

    // Use CORS mode initially so oscilloscope & AM EQ tap real audio if analyser isn't blocked
    if (!gainConnected) {
      el.audio.crossOrigin = state.corsMode ? "anonymous" : null;
    }

    el.audio.src = show.url;
    el.audio.load();

    el.durationTime.textContent = formatTime(show.duration || 0);
    el.elapsedTime.textContent = formatTime(offsetSec);
    const pct = show.duration ? Math.min(100, (offsetSec / show.duration) * 100) : 0;
    el.seekSlider.value = Math.round(pct * 10);
    el.scrubberFill.style.width = `${pct}%`;

    renderCurrentShow();

    if (autoplay) {
      setStatus("buffering", "CONNECTING TO ARCHIVE.ORG…");
      if (state.corsMode) connectMediaGraph();
      el.audio.playbackRate = parseFloat(el.speedSelect.value) || 1;
      el.audio.play().catch((err) => {
        if (err && err.name === "NotAllowedError") {
          setStatus("standby", "CLICK TUNE IN TO START AUDIO");
          updatePlayButton();
        } else {
          setStatus("error", "STREAM INTERRUPTED — RETRY OR SKIP");
          showNotice("Could not auto-start stream. Click Tune In or try another show.");
        }
      });
    } else {
      setStatus("standby", isLive ? "READY · LIVE ROTATION POSITION" : "READY · ON DEMAND");
      updatePlayButton();
    }
  }

  function tuneToChannel(channelId, autoplay = true) {
    if (!CHANNELS[channelId]) return;
    state.channelId = channelId;
    saveJSON(STORAGE_KEYS.channel, channelId);
    updateDialNeedle();
    if (autoplay) playTuningStatic();

    const slot = getLiveSlot(channelId);
    if (!slot.show) {
      showNotice("No verified shows available in this channel.");
      return;
    }
    showNotice(`Tuned to ${CHANNELS[channelId].label} — ${CHANNELS[channelId].name} (live position ${formatTime(slot.offsetSec)})`);
    loadShow(slot.show, { offsetSec: slot.offsetSec, autoplay, isLive: true, index: slot.index });
  }

  function syncToLive() {
    const slot = getLiveSlot(state.channelId);
    if (!slot.show) return;
    playTuningStatic();
    showNotice(`Synced to 24/7 live clock · ${slot.show.title} @ ${formatTime(slot.offsetSec)}`);
    if (state.currentShow && state.currentShow.id === slot.show.id && el.audio.readyState >= 1) {
      state.isLiveSynced = true;
      el.audio.currentTime = Math.min(slot.offsetSec, (el.audio.duration || slot.show.duration) - 5);
      el.audio.play().catch(() => {});
      renderCurrentShow();
    } else {
      loadShow(slot.show, { offsetSec: slot.offsetSec, autoplay: true, isLive: true, index: slot.index });
    }
  }

  function playNextShow() {
    if (state.queuedShowId) {
      const q = state.allShows.find((s) => s.id === state.queuedShowId);
      state.queuedShowId = null;
      if (q) {
        playTuningStatic();
        loadShow(q, { offsetSec: 0, autoplay: true, isLive: false });
        return;
      }
    }
    const rot = state.rotations[state.channelId];
    if (!rot || !rot.entries.length) return;
    const nextIdx = (state.currentIndex + 1) % rot.entries.length;
    playTuningStatic();
    loadShow(rot.entries[nextIdx].show, {
      offsetSec: 0,
      autoplay: true,
      isLive: false,
      index: nextIdx,
    });
  }

  function playPrevShow() {
    const rot = state.rotations[state.channelId];
    if (!rot || !rot.entries.length) return;
    const prevIdx = (state.currentIndex - 1 + rot.entries.length) % rot.entries.length;
    playTuningStatic();
    loadShow(rot.entries[prevIdx].show, {
      offsetSec: 0,
      autoplay: true,
      isLive: false,
      index: prevIdx,
    });
  }

  function playRandomShow() {
    const rot = state.rotations[state.channelId];
    if (!rot || !rot.entries.length) return;
    const idx = Math.floor(Math.random() * rot.entries.length);
    const chosen = rot.entries[idx].show;
    // Drop into a random point in the first 60% or start of show
    const offset = Math.random() < 0.45 ? 0 : Math.floor(Math.random() * chosen.duration * 0.5);
    playTuningStatic();
    loadShow(chosen, { offsetSec: offset, autoplay: true, isLive: false, index: idx });
    showNotice(`Dropped into ${chosen.date} @ ${formatTime(offset)}`);
  }

  function togglePlay() {
    ensureAudioContext();
    if (el.audio.paused || el.audio.ended) {
      if (!state.currentShow) {
        tuneToChannel(state.channelId, true);
        return;
      }
      if (state.corsMode) connectMediaGraph();
      setStatus("buffering", "TUNING IN…");
      el.audio.playbackRate = parseFloat(el.speedSelect.value) || 1;
      el.audio.play().catch(() => {
        setStatus("error", "PLAYBACK FAILED — TRY ANOTHER SHOW");
        showNotice("Stream failed to start. Trying fallback or skip to next show.");
      });
    } else {
      el.audio.pause();
    }
  }

  function seekRelative(delta) {
    if (!state.currentShow) return;
    const dur = el.audio.duration || state.currentShow.duration || 0;
    const target = Math.max(0, Math.min(dur - 2, (el.audio.currentTime || 0) + delta));
    el.audio.currentTime = target;
    state.isLiveSynced = false;
    renderCurrentShow();
  }

  // ---------------- Audio Event Wiring ----------------
  el.audio.addEventListener("loadedmetadata", () => {
    if (state.pendingSeekSeconds !== null && state.pendingSeekSeconds > 0) {
      const safeDur = isFinite(el.audio.duration) ? el.audio.duration : state.currentShow?.duration || 0;
      if (safeDur > 10) {
        el.audio.currentTime = Math.min(state.pendingSeekSeconds, safeDur - 5);
      }
      state.pendingSeekSeconds = null;
    }
    if (isFinite(el.audio.duration) && el.audio.duration > 0) {
      el.durationTime.textContent = formatTime(el.audio.duration);
    }
  });

  el.audio.addEventListener("playing", () => {
    const ch = CHANNELS[state.channelId];
    setStatus("playing", `ON AIR · ${ch.label} · ${ch.name.toUpperCase()}`);
    updatePlayButton();
  });

  el.audio.addEventListener("pause", () => {
    if (!el.audio.ended) {
      setStatus("standby", "PAUSED · STANDING BY");
    }
    updatePlayButton();
  });

  el.audio.addEventListener("waiting", () => {
    setStatus("buffering", "BUFFERING FROM ARCHIVE.ORG…");
  });

  el.audio.addEventListener("timeupdate", () => {
    const cur = el.audio.currentTime || 0;
    const dur = isFinite(el.audio.duration) && el.audio.duration > 0
      ? el.audio.duration
      : state.currentShow?.duration || 0;
    el.elapsedTime.textContent = formatTime(cur);
    if (dur > 0) {
      el.durationTime.textContent = formatTime(dur);
      el.remainingTime.textContent = `-${formatTime(Math.max(0, dur - cur))} remaining`;
      if (!state.isSeeking) {
        const pct = Math.min(100, (cur / dur) * 100);
        el.seekSlider.value = Math.round(pct * 10);
        el.scrubberFill.style.width = `${pct}%`;
      }
    }
    if (state.isLiveSynced && state.currentShow) {
      const slot = getLiveSlot(state.channelId);
      if (slot.show?.id === state.currentShow.id) {
        const drift = Math.abs(cur - slot.offsetSec);
        el.liveOffsetHint.textContent = drift < 20 ? "Synced to live clock" : `${formatShortDuration(drift)} behind live`;
      } else {
        el.liveOffsetHint.textContent = "";
      }
    } else {
      el.liveOffsetHint.textContent = "Manual playback";
    }
  });

  el.audio.addEventListener("ended", () => {
    if (state.sleepAtEnd) {
      state.sleepAtEnd = false;
      el.sleepSelect.value = "0";
      setStatus("standby", "SLEEP TIMER COMPLETE — GOOD NIGHT");
      showNotice("Sleep timer ended playback at end of broadcast.");
      updatePlayButton();
      return;
    }
    playNextShow();
  });

  el.audio.addEventListener("error", () => {
    // Graceful non-CORS retry in case a specific archive.org redirect lacks CORS headers
    if (
      state.currentShow &&
      !gainConnected &&
      state.corsMode &&
      state.corsFallbackTriedForId !== state.currentShow.id
    ) {
      state.corsFallbackTriedForId = state.currentShow.id;
      const resumeAt = state.pendingSeekSeconds || el.audio.currentTime || 0;
      el.audio.removeAttribute("crossorigin");
      state.corsMode = false;
      el.audio.src = state.currentShow.url;
      el.audio.load();
      state.pendingSeekSeconds = resumeAt;
      el.audio.play().catch(() => {});
      showNotice("Switched to direct stream compatibility mode.");
      return;
    }
    setStatus("error", "ARCHIVE MIRROR ERROR — SKIP OR RETRY");
    showNotice("Could not load MP3 from archive.org. Try another show or click Next.");
    updatePlayButton();
  });

  // ---------------- Library Rendering & Filtering ----------------
  function getFilteredLibrary() {
    const q = state.searchQuery.trim().toLowerCase();
    return state.allShows.filter((s) => {
      if (state.libraryFilter === "open-lines" && s.category !== "open-lines") return false;
      if (state.libraryFilter === "ghost-to-ghost" && s.category !== "ghost-to-ghost") return false;
      if (state.libraryFilter === "saved" && !state.savedIds.has(s.id)) return false;
      if (!q) return true;
      const hay = `${s.title} ${s.date} ${s.year} ${s.era} ${(s.tags || []).join(" ")}`.toLowerCase();
      return hay.includes(q);
    });
  }

  function renderLibrary() {
    const items = getFilteredLibrary();
    if (!items.length) {
      el.showList.innerHTML = `<li class="empty-state">No verified broadcasts match your filter.</li>`;
      return;
    }
    el.showList.innerHTML = items
      .map((s) => {
        const isCurrent = state.currentShow?.id === s.id;
        const isGhost = s.category === "ghost-to-ghost";
        const isSaved = state.savedIds.has(s.id);
        const isQueued = state.queuedShowId === s.id;
        return `
          <li class="show-row ${isCurrent ? "is-current" : ""}" data-id="${escapeHtml(s.id)}">
            <div class="show-row-main">
              <div class="show-row-top">
                <span>${escapeHtml(s.date)}</span>
                <span class="show-row-cat ${isGhost ? "is-ghost" : ""}">${isGhost ? "Ghost to Ghost" : "Open Lines"}</span>
                <span>${formatShortDuration(s.duration)}</span>
              </div>
              <div class="show-row-title" title="${escapeHtml(s.title)}">${escapeHtml(s.title)}</div>
            </div>
            <div class="show-row-actions">
              <button class="row-action-btn ${isQueued ? "is-saved" : ""}" type="button" data-action="queue" data-id="${escapeHtml(s.id)}" title="${isQueued ? "Queued next" : "Queue next"}" aria-label="Queue next">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/></svg>
              </button>
              <button class="row-action-btn ${isSaved ? "is-saved" : ""}" type="button" data-action="save" data-id="${escapeHtml(s.id)}" title="${isSaved ? "Remove bookmark" : "Save broadcast"}" aria-label="Bookmark broadcast">
                <svg viewBox="0 0 24 24" fill="${isSaved ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
              </button>
            </div>
          </li>
        `;
      })
      .join("");
  }

  el.showList.addEventListener("click", (e) => {
    const actionBtn = e.target.closest("[data-action]");
    if (actionBtn) {
      e.stopPropagation();
      const id = actionBtn.dataset.id;
      const action = actionBtn.dataset.action;
      if (action === "save") {
        if (state.savedIds.has(id)) state.savedIds.delete(id);
        else state.savedIds.add(id);
        saveJSON(STORAGE_KEYS.saved, Array.from(state.savedIds));
        renderLibrary();
      } else if (action === "queue") {
        state.queuedShowId = state.queuedShowId === id ? null : id;
        const target = state.allShows.find((s) => s.id === id);
        showNotice(state.queuedShowId ? `Queued next: ${target?.title}` : "Cleared queued show.");
        updateUpNext();
        renderLibrary();
      }
      return;
    }
    const row = e.target.closest(".show-row");
    if (!row) return;
    const show = state.allShows.find((s) => s.id === row.dataset.id);
    if (!show) return;
    playTuningStatic();
    loadShow(show, { offsetSec: 0, autoplay: true, isLive: false });
  });

  // ---------------- Live Sync directly from archive.org ----------------
  function parseDuration(val) {
    if (!val) return 0;
    const s = String(val).trim();
    if (s.includes(":")) {
      const p = s.split(":").map(Number);
      if (p.length === 3) return Math.round(p[0] * 3600 + p[1] * 60 + p[2]);
      if (p.length === 2) return Math.round(p[0] * 60 + p[1]);
    }
    const n = parseFloat(s);
    return Number.isFinite(n) ? Math.round(n) : 0;
  }

  function extractDate(name) {
    const m = name.match(/(19\d\d|20\d\d)[-_.](\d{1,2})[-_.](\d{1,2})/);
    if (!m) return null;
    const y = Number(m[1]);
    let mo = Number(m[2]);
    const da = Number(m[3]);
    if (mo === 9 && da === 31) mo = 10;
    mo = Math.min(12, Math.max(1, mo));
    return `${y}-${String(mo).padStart(2, "0")}-${String(Math.min(31, Math.max(1, da))).padStart(2, "0")}`;
  }

  function cleanTitle(name) {
    return name
      .replace(/\.mp3$/i, "")
      .replace(/^(19\d\d|20\d\d)[-_.\s]*(\d{1,2})[-_.\s]*(\d{1,2})\s*[-–—]?\s*/, "")
      .replace(/Coast to Coast AM with Art Bell\s*[-–—]?\s*/i, "")
      .replace(/Dark Matter with Art Bell\s*[-–—]?\s*/i, "")
      .replace(/Art Bell MITD\s*[-–—]?\s*/i, "")
      .replace(/Art Bell\s*[-–—]?\s*/i, "")
      .replace(/_/g, " ")
      .replace(/^[\s\-–—]+|[\s\-–—]+$/g, "")
      .replace(/\s+-\s+/g, " — ")
      .replace(/\s{2,}/g, " ")
      .trim() || "Open Lines";
  }

  async function syncFromArchiveOrg() {
    el.syncBtn.disabled = true;
    const svg = el.syncBtn.querySelector("svg");
    if (svg) svg.classList.add("is-spinning");
    el.syncBtnLabel.textContent = "Scanning…";
    showNotice("Scanning archive.org collections with strict Open Lines / Ghost to Ghost filter…", 0);

    const existingIds = new Set(state.allShows.map((s) => s.id));
    const newlyAccepted = [];
    let rejectedDuringSync = 0;

    try {
      for (const ident of SYNC_COLLECTIONS) {
        try {
          const res = await fetch(`https://archive.org/metadata/${encodeURIComponent(ident)}`);
          if (!res.ok) continue;
          const data = await res.json();
          const files = (data.files || []).filter((f) => (f.name || "").toLowerCase().endsWith(".mp3"));
          for (const f of files) {
            const nl = f.name.toLowerCase();
            const ghost = /ghost[\s_-]*to[\s_-]*ghost|ghosttoghost|spookymatter|dead air/.test(nl);
            const ol = /open[\s_-]*lines?|openline|open prepper|area 51 employees call-in|time traveler line/.test(nl);
            if (!ghost && !ol) continue;

            const dur = parseDuration(f.length);
            const sz = Number(f.size) || 0;
            const date = extractDate(f.name);
            const excluded = !date || dur < 2400 || sz < 10 * 1024 * 1024 || EXCLUDE_PATTERNS.some((re) => re.test(nl));
            if (excluded) {
              rejectedDuringSync++;
              continue;
            }
            const category = ghost ? "ghost-to-ghost" : "open-lines";
            const id = `${date}-${category}`;
            if (existingIds.has(id)) continue;
            existingIds.add(id);

            newlyAccepted.push({
              id,
              date,
              year: Number(date.slice(0, 4)),
              title: cleanTitle(f.name),
              category,
              era: nl.includes("mitd") || date >= "2015-01-01"
                ? "Midnight in the Desert"
                : nl.includes("dark matter") || date.startsWith("2013")
                ? "Dark Matter"
                : "Coast to Coast AM",
              duration: dur,
              sizeBytes: sz,
              archiveId: ident,
              filename: f.name,
              url: `https://archive.org/download/${ident}/${encodeURIComponent(f.name)}`,
              detailsUrl: `https://archive.org/details/${ident}`,
              tags: [category === "ghost-to-ghost" ? "Ghost Stories" : "Open Lines", "Synced Live"],
              verifiedReason: category === "ghost-to-ghost" ? "Ghost to Ghost broadcast" : "Pure Open Lines broadcast",
            });
          }
        } catch {
          // continue to next collection
        }
      }

      if (newlyAccepted.length > 0) {
        const stored = loadJSON(STORAGE_KEYS.extraShows, []);
        saveJSON(STORAGE_KEYS.extraShows, [...stored, ...newlyAccepted]);
        mergeCatalog();
        renderLibrary();
        showNotice(`Synced archive.org: +${newlyAccepted.length} new verified shows (${rejectedDuringSync} rejected).`);
      } else {
        showNotice(`Up to date with archive.org — ${state.allShows.length} verified shows ready (${rejectedDuringSync} non-qualifying blocked).`);
      }
    } catch {
      showNotice("Unable to reach archive.org right now. Using local verified catalog.");
    } finally {
      el.syncBtn.disabled = false;
      if (svg) svg.classList.remove("is-spinning");
      el.syncBtnLabel.textContent = "Sync Archive";
    }
  }

  // ---------------- Audit Modal ----------------
  function openAuditModal() {
    const g2g = state.allShows.filter((s) => s.category === "ghost-to-ghost").length;
    const ol = state.allShows.filter((s) => s.category === "open-lines").length;
    const hrs = (state.allShows.reduce((a, s) => a + (s.duration || 0), 0) / 3600).toFixed(1);

    el.auditStatsRow.innerHTML = `
      <div class="audit-stat"><strong>${ol}</strong><span>Open Lines</span></div>
      <div class="audit-stat"><strong>${g2g}</strong><span>Ghost to Ghost</span></div>
      <div class="audit-stat"><strong>${hrs}h</strong><span>Total Audio</span></div>
      <div class="audit-stat"><strong>${state.rejectedTotal}</strong><span>Blocked Files</span></div>
    `;
    el.excludedCountLabel.textContent = String(state.rejectedTotal);
    el.excludedList.innerHTML = state.excludedSamples
      .map((r) => `
        <li>
          <span>${escapeHtml(r.filename)}</span>
          <span>${escapeHtml(r.reason.replace("matched rule: ", "blocked: "))}</span>
        </li>
      `)
      .join("");
    el.auditDialog.showModal();
  }

  // ---------------- Clock & Sleep Timer ----------------
  function startClocks() {
    const tick = () => {
      const now = new Date();
      el.utcClock.textContent = now.toISOString().slice(11, 19);

      if (state.sleepEndTime && Date.now() >= state.sleepEndTime) {
        state.sleepEndTime = null;
        el.audio.pause();
        el.sleepSelect.value = "0";
        setStatus("standby", "SLEEP TIMER COMPLETE — GOOD NIGHT");
        showNotice("Sleep timer ended playback.");
      }
      if (state.currentShow) {
        updateUpNext();
      }
    };
    tick();
    setInterval(tick, 1000);
  }

  // ---------------- Wire Controls ----------------
  function bindEvents() {
    el.playBtn.addEventListener("click", togglePlay);
    el.prevBtn.addEventListener("click", playPrevShow);
    el.nextBtn.addEventListener("click", playNextShow);
    el.back30Btn.addEventListener("click", () => seekRelative(-30));
    el.fwd30Btn.addEventListener("click", () => seekRelative(30));
    el.liveBtn.addEventListener("click", syncToLive);
    el.randomBtn.addEventListener("click", playRandomShow);
    el.playUpNextBtn.addEventListener("click", playNextShow);
    el.syncBtn.addEventListener("click", syncFromArchiveOrg);
    el.auditBtn.addEventListener("click", openAuditModal);
    el.closeAuditBtn.addEventListener("click", () => el.auditDialog.close());
    el.auditDialog.addEventListener("click", (e) => {
      if (e.target === el.auditDialog) el.auditDialog.close();
    });

    for (const btn of el.channelBtns) {
      btn.addEventListener("click", () => tuneToChannel(btn.dataset.channel, true));
    }

    el.seekSlider.addEventListener("input", () => {
      state.isSeeking = true;
      const pct = Number(el.seekSlider.value) / 10;
      el.scrubberFill.style.width = `${pct}%`;
    });
    el.seekSlider.addEventListener("change", () => {
      state.isSeeking = false;
      const dur = isFinite(el.audio.duration) && el.audio.duration > 0
        ? el.audio.duration
        : state.currentShow?.duration || 0;
      if (dur > 0) {
        el.audio.currentTime = (Number(el.seekSlider.value) / 1000) * dur;
        state.isLiveSynced = false;
        renderCurrentShow();
      }
    });

    const initialVol = parseFloat(loadStorage(STORAGE_KEYS.volume, "0.85"));
    el.volumeSlider.value = String(Number.isFinite(initialVol) ? initialVol : 0.85);
    el.audio.volume = Number(el.volumeSlider.value);
    state.lastVolume = el.audio.volume || 0.85;

    el.volumeSlider.addEventListener("input", () => {
      const v = Number(el.volumeSlider.value);
      el.audio.volume = v;
      el.audio.muted = v === 0;
      if (v > 0) state.lastVolume = v;
      saveJSON(STORAGE_KEYS.volume, v);
      updateMuteIcon();
    });

    el.muteBtn.addEventListener("click", toggleMute);

    el.speedSelect.addEventListener("change", () => {
      el.audio.playbackRate = parseFloat(el.speedSelect.value) || 1;
    });

    el.sleepSelect.addEventListener("change", () => {
      const val = el.sleepSelect.value;
      state.sleepAtEnd = false;
      state.sleepEndTime = null;
      if (val === "end") {
        state.sleepAtEnd = true;
        showNotice("Sleep timer set for end of current broadcast.");
      } else if (Number(val) > 0) {
        state.sleepEndTime = Date.now() + Number(val) * 60 * 1000;
        showNotice(`Sleep timer set for ${val} minutes.`);
      } else {
        showNotice("Sleep timer turned off.");
      }
    });

    el.amToneBtn.classList.toggle("is-active", state.amEqEnabled);
    el.amToneBtn.setAttribute("aria-pressed", String(state.amEqEnabled));
    el.amToneBtn.addEventListener("click", () => {
      state.amEqEnabled = !state.amEqEnabled;
      saveJSON(STORAGE_KEYS.amEq, state.amEqEnabled);
      el.amToneBtn.classList.toggle("is-active", state.amEqEnabled);
      el.amToneBtn.setAttribute("aria-pressed", String(state.amEqEnabled));
      applyAmEq();
      showNotice(state.amEqEnabled ? "Warm AM radio voice filter enabled." : "Full-range archive audio restored.");
    });

    el.sfxBtn.classList.toggle("is-active", state.sfxEnabled);
    el.sfxBtn.setAttribute("aria-pressed", String(state.sfxEnabled));
    el.sfxBtn.addEventListener("click", () => {
      state.sfxEnabled = !state.sfxEnabled;
      saveJSON(STORAGE_KEYS.sfx, state.sfxEnabled);
      el.sfxBtn.classList.toggle("is-active", state.sfxEnabled);
      el.sfxBtn.setAttribute("aria-pressed", String(state.sfxEnabled));
    });

    el.searchInput.addEventListener("input", () => {
      state.searchQuery = el.searchInput.value;
      renderLibrary();
    });

    for (const tab of el.filterTabs) {
      tab.addEventListener("click", () => {
        state.libraryFilter = tab.dataset.filter;
        for (const t of el.filterTabs) {
          const active = t === tab;
          t.classList.toggle("is-active", active);
          t.setAttribute("aria-selected", String(active));
        }
        renderLibrary();
      });
    }

    // Keyboard shortcuts
    window.addEventListener("keydown", (e) => {
      const tag = e.target.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
        if (e.key === "Escape") e.target.blur();
        return;
      }
      if (e.key === " ") {
        e.preventDefault();
        togglePlay();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        seekRelative(-30);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        seekRelative(30);
      } else if (e.key === "n" || e.key === "N") {
        playNextShow();
      } else if (e.key === "l" || e.key === "L") {
        syncToLive();
      } else if (e.key === "m" || e.key === "M") {
        toggleMute();
      } else if (e.key === "/") {
        e.preventDefault();
        el.searchInput.focus();
      }
    });
  }

  function toggleMute() {
    if (el.audio.muted || el.audio.volume === 0) {
      el.audio.muted = false;
      el.audio.volume = state.lastVolume || 0.85;
      el.volumeSlider.value = String(el.audio.volume);
    } else {
      state.lastVolume = el.audio.volume;
      el.audio.muted = true;
      el.volumeSlider.value = "0";
    }
    updateMuteIcon();
  }

  function updateMuteIcon() {
    const muted = el.audio.muted || el.audio.volume === 0;
    el.volHighIcon.toggleAttribute("hidden", muted);
    el.volMuteIcon.toggleAttribute("hidden", !muted);
  }

  // ---------------- Boot ----------------
  function init() {
    if (!CHANNELS[state.channelId]) state.channelId = "all";
    mergeCatalog();
    initDial();
    bindEvents();
    startClocks();
    updateMuteIcon();

    const slot = getLiveSlot(state.channelId);
    if (slot.show) {
      loadShow(slot.show, { offsetSec: slot.offsetSec, autoplay: false, isLive: true, index: slot.index });
    }
    renderLibrary();
    requestAnimationFrame(drawScope);
  }

  init();
})();
