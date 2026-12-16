Here is **Part 3 of 3 — Complete `app.js`**, engineered with **O(1) cached lookups**, **surgical in-place DOM updates** (zero Gym card rebuilds while typing/tapping), **dirty-flag memoized tabs**, **1× DPR scroll-pausing rain**, **triple-layer timer alert (`🔔` Notification + `70 Hz` speaker thump + looping chime)**, and all new graphics & tools.

### Part 3 of 3 — `app.js`

```javascript
(() => {
  "use strict";

  const STORAGE_KEY = "ironvital_v1";

  const DEFAULT_EXERCISES = [
    "Incline Bench Press",
    "Lat Pull Down",
    "Cable Row",
    "Dumbbell Curl",
    "Barbell Curl",
    "Pushdown Bar",
    "Lateral Raise"
  ];

  const SLEEP_QUALITY_LABELS = {
    1: "1 — Terrible: barely rested, frequent wake-ups.",
    2: "2 — Poor: restless, light sleep, tired on waking.",
    3: "3 — Average: woke up groggy or had brief wake-ups.",
    4: "4 — Good: solid sleep, minor morning stiffness only.",
    5: "5 — Deep & Restorative: fell asleep easily, woke refreshed."
  };

  // -------------------- Utilities --------------------
  function getLocalDateISO(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function getLocalTimeHHMM(date = new Date()) {
    const h = String(date.getHours()).padStart(2, "0");
    const m = String(date.getMinutes()).padStart(2, "0");
    return `${h}:${m}`;
  }

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function lbsToKg(lbs) { return lbs * 0.45359237; }
  function kgToLbs(kg) { return kg / 0.45359237; }
  function toKg(val, unit = "lbs") { return unit === "kg" ? val : lbsToKg(val); }
  function toLbs(val, unit = "lbs") { return unit === "lbs" ? val : kgToLbs(val); }
  function round1(n) { return Math.round(n * 10) / 10; }

  function parseReps(repsStr, setsCount) {
    const sets = Math.max(1, parseInt(setsCount, 10) || 1);
    const cleaned = String(repsStr ?? "").trim();
    if (!cleaned) return { totalReps: 0, maxReps: 0 };
    if (/^\d+$/.test(cleaned)) {
      const r = parseInt(cleaned, 10);
      return { totalReps: r * sets, maxReps: r };
    }
    const parts = cleaned.split(/[,/\s]+/).map(Number).filter((n) => Number.isFinite(n) && n > 0);
    if (!parts.length) return { totalReps: 0, maxReps: 0 };
    return { totalReps: parts.reduce((a, b) => a + b, 0), maxReps: Math.max(...parts) };
  }

  function estimate1RM(weight, reps) {
    if (!weight || !reps) return 0;
    return reps === 1 ? weight : weight * (1 + reps / 30);
  }

  function getMuscleGroup(name) {
    const n = String(name || "").toLowerCase();
    if (/crunch|plank|\babs?\b|\bcore\b|russian twist|leg raise|sit-?up/.test(n)) return "Core";
    if (/lateral|upright row|rear delt|arnold|shoulder|ohp|overhead press|\bdelt/.test(n)) return "Shoulders";
    if (/squat|\bleg|rdl|romanian|lunge|calf|calves|hamstring|quad|glute|thrust/.test(n)) return "Legs";
    if (/tricep|bicep|curl|pushdown|skull|extension|\barm/.test(n)) return "Arms";
    if (/bench|chest|\bdip|\bfly|pec|push-?up/.test(n)) return "Chest";
    if (/\blat\b|lat pull|pulldown|row|pull-?up|chin|deadlift|face pull|shrug|back/.test(n)) return "Back";
    if (/press/.test(n)) return "Chest";
    return "Other";
  }

  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove("show"), 2900);
  }

  // -------------------- State & Debounced Persistence --------------------
  function makeDefaultDraft(unit = "lbs") {
    return DEFAULT_EXERCISES.map((name) => ({
      name,
      muscle: getMuscleGroup(name),
      weight: "",
      unit,
      sets: 3,
      reps: "10",
      done: false
    }));
  }

  function defaultState() {
    return {
      settings: {
        theme: "dark",
        defaultWeightUnit: "lbs",
        lastBackupAt: 0,
        timerEndAt: 0,
        timerTotalMs: 0,
        weatherCache: null
      },
      profile: {
        name: "",
        age: 26,
        sex: "male",
        heightCm: 172,
        weightVal: 155,
        weightUnit: "lbs",
        goalWeight: "",
        weightSyncedDate: "",
        waistCm: "",
        neckCm: "",
        hipCm: "",
        activity: 1.55,
        goal: "recomp",
        city: "Cebu City",
        cityLat: 10.3157,
        cityLon: 123.8854,
        cityLabel: "Cebu City, Philippines",
        rainFxMode: "auto"
      },
      draftWorkout: {
        date: getLocalDateISO(),
        title: "",
        notes: "",
        exercises: makeDefaultDraft("lbs")
      },
      templates: [],
      workouts: [],
      cardio: [],
      vitals: [],
      sleep: []
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      const base = defaultState();
      return {
        settings: { ...base.settings, ...(parsed.settings || {}) },
        profile: { ...base.profile, ...(parsed.profile || {}) },
        draftWorkout: {
          ...base.draftWorkout,
          ...(parsed.draftWorkout || {}),
          exercises: Array.isArray(parsed.draftWorkout?.exercises) && parsed.draftWorkout.exercises.length
            ? parsed.draftWorkout.exercises.map((ex) => ({
                muscle: ex.muscle || getMuscleGroup(ex.name),
                done: false,
                ...ex
              }))
            : base.draftWorkout.exercises
        },
        templates: Array.isArray(parsed.templates) ? parsed.templates : [],
        workouts: Array.isArray(parsed.workouts) ? parsed.workouts : [],
        cardio: Array.isArray(parsed.cardio) ? parsed.cardio : [],
        vitals: Array.isArray(parsed.vitals) ? parsed.vitals : [],
        sleep: Array.isArray(parsed.sleep) ? parsed.sleep : []
      };
    } catch {
      return defaultState();
    }
  }

  let state = loadState();
  let activeTab = "gym";
  let editingWorkoutId = null;
  let editingCardioId = null;
  let editingVitalsId = null;
  let editingSleepId = null;
  let cardioMode = "steady";
  let historyFilter = "all";
  let historySearch = "";
  let sleepQualitySelection = 3;
  let profileFormOpen = false;
  let activeChartTab = "strength";
  let activeChartRange = "20";

  // Dirty flags for instant O(1) tab switches
  const dirtyTabs = { cardio: true, vitals: true, sleep: true, profile: true, trends: true, export: true };
  function markDirty(...tabs) {
    if (!tabs.length) {
      Object.keys(dirtyTabs).forEach((k) => { dirtyTabs[k] = true; });
    } else {
      tabs.forEach((t) => { dirtyTabs[t] = true; });
    }
  }

  // O(1) Cached Workout Lookups (last session & PRs)
  let cachedLastMap = new Map();
  let cachedPRMap = new Map();

  function rebuildWorkoutCaches() {
    cachedLastMap = new Map();
    cachedPRMap = new Map();
    const prefUnit = state.settings.defaultWeightUnit || "lbs";

    const sortedAsc = [...state.workouts].sort(
      (a, b) => a.date.localeCompare(b.date) || (a.createdAt || 0) - (b.createdAt || 0)
    );

    for (const w of sortedAsc) {
      const skipForLast = Boolean(editingWorkoutId && w.id === editingWorkoutId);
      for (const ex of (w.exercises || [])) {
        const key = ex.name.trim().toLowerCase();
        if (!skipForLast) {
          cachedLastMap.set(key, { ...ex, date: w.date });
        }
        const wt = Number(ex.weight) || 0;
        if (wt <= 0) continue;
        const unit = ex.unit || "lbs";
        const normWt = round1(prefUnit === "lbs" ? toLbs(wt, unit) : toKg(wt, unit));
        const { maxReps } = parseReps(ex.reps, ex.sets);
        const est1rm = round1(estimate1RM(normWt, maxReps || 1));

        const prev = cachedPRMap.get(key);
        if (!prev) {
          cachedPRMap.set(key, {
            name: ex.name.trim(),
            muscle: ex.muscle || getMuscleGroup(ex.name),
            bestWeight: normWt,
            bestWeightDate: w.date,
            best1RM: est1rm,
            best1RMDate: w.date,
            unit: prefUnit
          });
        } else {
          if (normWt >= prev.bestWeight) { prev.bestWeight = normWt; prev.bestWeightDate = w.date; }
          if (est1rm >= prev.best1RM) { prev.best1RM = est1rm; prev.best1RMDate = w.date; }
        }
      }
    }
  }

  let saveTimer = null;
  function flushSave() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }
  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushSave, 220);
  }
  function saveState() { flushSave(); }

  // Fresh date guard on boot
  if (state.draftWorkout.date !== getLocalDateISO() && state.draftWorkout.exercises.every((ex) => !ex.done)) {
    state.draftWorkout.date = getLocalDateISO();
    saveState();
  }
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist().catch(() => {});
  }
  window.addEventListener("pagehide", flushSave);

  // -------------------- Theme & Online Status --------------------
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "dark" ? "#05070c" : "#ffffff");
    document.getElementById("btn-theme").textContent = theme === "dark" ? "Light" : "Dark";
  }

  function updateOnlineStatus() {
    const dot = document.getElementById("net-dot");
    dot.classList.toggle("offline", !navigator.onLine);
    dot.title = navigator.onLine ? "Online" : "Offline (local storage active)";
  }

  // -------------------- Confetti Burst (PR / 100% Done) --------------------
  const confettiState = { rafId: null, particles: [], running: false };

  function triggerConfetti() {
    const canvas = document.getElementById("confetti-fx");
    if (!canvas) return;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    canvas.classList.remove("hidden");

    const colors = ["#22d3a6", "#38bdf8", "#818cf8", "#facc15", "#f472b6"];
    const w = canvas.width;
    const h = canvas.height;

    for (let i = 0; i < 60; i++) {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.4;
      const speed = 6 + Math.random() * 11;
      confettiState.particles.push({
        x: w * (0.25 + Math.random() * 0.5),
        y: h * 0.72,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 3,
        size: 5 + Math.random() * 4,
        color: colors[i % colors.length],
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.24,
        life: 1
      });
    }

    if (confettiState.running) return;
    confettiState.running = true;
    const ctx = canvas.getContext("2d");

    const loop = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const next = [];
      for (const p of confettiState.particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.34;
        p.vx *= 0.99;
        p.rot += p.vrot;
        p.life -= 0.015;
        if (p.life > 0 && p.y < canvas.height + 30) {
          ctx.save();
          ctx.globalAlpha = Math.max(0, p.life);
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
          ctx.restore();
          next.push(p);
        }
      }
      confettiState.particles = next;
      if (next.length) confettiState.rafId = requestAnimationFrame(loop);
      else { confettiState.running = false; canvas.classList.add("hidden"); }
    };
    confettiState.rafId = requestAnimationFrame(loop);
  }

  // -------------------- Ultra-Fast 1x DPR Scroll-Pausing Rain FX --------------------
  const rainState = { rafId: null, drops: [], splashes: [], intensity: "none", isStorm: false, flashAlpha: 0, running: false, scrollingUntil: 0 };

  window.addEventListener("scroll", () => {
    rainState.scrollingUntil = performance.now() + 130;
  }, { passive: true });

  function resizeRainCanvas() {
    const canvas = document.getElementById("weather-fx");
    if (!canvas) return;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  }

  function makeRainDrops(count, width, height) {
    const drops = [];
    for (let i = 0; i < count; i++) {
      const layer = i % 3;
      const scale = layer === 0 ? 0.62 : layer === 1 ? 0.95 : 1.3;
      drops.push({
        layer,
        x: Math.random() * (width + 120) - 60,
        y: Math.random() * height,
        len: (10 + Math.random() * 12) * scale,
        vy: (9 + Math.random() * 7) * scale,
        vx: (1.2 + Math.random() * 0.7) * scale,
        alpha: layer === 0 ? 0.1 : layer === 1 ? 0.2 : 0.34,
        lw: layer === 0 ? 0.85 : layer === 1 ? 1.15 : 1.5
      });
    }
    return drops;
  }

  function startRainCanvas(intensity = "moderate", isStorm = false) {
    const canvas = document.getElementById("weather-fx");
    if (!canvas) return;
    if (rainState.running && rainState.intensity === intensity && rainState.isStorm === isStorm) return;

    cancelAnimationFrame(rainState.rafId);
    rainState.intensity = intensity;
    rainState.isStorm = isStorm;
    rainState.running = true;
    rainState.splashes = [];
    canvas.classList.remove("hidden");
    resizeRainCanvas();

    const count = intensity === "heavy" ? 120 : intensity === "light" ? 48 : 80;
    rainState.drops = makeRainDrops(count, canvas.width, canvas.height);

    const ctx = canvas.getContext("2d");
    let lastTs = 0;
    const step = (ts) => {
      if (!rainState.running) return;
      rainState.rafId = requestAnimationFrame(step);
      if (document.hidden || ts < rainState.scrollingUntil || ts - lastTs < 16) return;
      lastTs = ts;

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      if (rainState.isStorm) {
        if (rainState.flashAlpha <= 0 && Math.random() < 0.002) rainState.flashAlpha = 0.09;
        if (rainState.flashAlpha > 0) {
          ctx.fillStyle = `rgba(186, 230, 253, ${rainState.flashAlpha})`;
          ctx.fillRect(0, 0, w, h * 0.35);
          rainState.flashAlpha = Math.max(0, rainState.flashAlpha - 0.006);
        }
      }

      const isLightTheme = document.documentElement.getAttribute("data-theme") === "light";
      const rgb = isLightTheme ? "2, 132, 199" : "125, 211, 252";
      ctx.lineCap = "round";

      for (const d of rainState.drops) {
        ctx.lineWidth = d.lw;
        ctx.strokeStyle = `rgba(${rgb}, ${d.alpha})`;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x + d.vx * 1.6, d.y + d.len);
        ctx.stroke();

        d.x += d.vx;
        d.y += d.vy;

        if (d.y > h) {
          if (d.layer === 2 && rainState.splashes.length < 18) {
            rainState.splashes.push({ x: d.x, y: h - 3, r: 1.5, maxR: 8 + Math.random() * 5, alpha: 0.26 });
          }
          d.y = -25;
          d.x = Math.random() * (w + 120) - 60;
        }
        if (d.x > w + 50) d.x = -40;
      }

      const nextSp = [];
      for (const sp of rainState.splashes) {
        ctx.strokeStyle = `rgba(${rgb}, ${sp.alpha})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(sp.x, sp.y, sp.r, sp.r * 0.35, 0, 0, Math.PI * 2);
        ctx.stroke();
        sp.r += 0.65;
        sp.alpha -= 0.02;
        if (sp.alpha > 0 && sp.r < sp.maxR) nextSp.push(sp);
      }
      rainState.splashes = nextSp;
    };

    rainState.rafId = requestAnimationFrame(step);
  }

  function stopRainCanvas() {
    rainState.running = false;
    rainState.intensity = "none";
    rainState.isStorm = false;
    cancelAnimationFrame(rainState.rafId);
    const canvas = document.getElementById("weather-fx");
    if (canvas) {
      canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
      canvas.classList.add("hidden");
    }
  }

  function parseRainInfo(current) {
    if (!current) return { intensity: "none", isStorm: false };
    const code = Number(current.weather_code);
    const totalWet = Math.max(Number(current.rain) || 0, Number(current.showers) || 0, Number(current.precipitation) || 0);
    const stormCodes = [95, 96, 99];
    const heavyCodes = [65, 67, 82, 95, 96, 99];
    const modCodes = [63, 81];
    const lightCodes = [51, 53, 55, 56, 57, 61, 66, 80];
    const isStorm = stormCodes.includes(code);
    if (heavyCodes.includes(code) || totalWet >= 5) return { intensity: "heavy", isStorm };
    if (modCodes.includes(code) || totalWet >= 1.5) return { intensity: "moderate", isStorm };
    if (lightCodes.includes(code) || totalWet > 0) return { intensity: "light", isStorm };
    return { intensity: "none", isStorm: false };
  }

  function applyRainFXFromState() {
    const mode = state.profile.rainFxMode || "auto";
    if (mode === "off") { stopRainCanvas(); return; }
    if (mode === "preview") { startRainCanvas("moderate", false); return; }
    const cache = state.settings.weatherCache;
    if (cache && Date.now() - cache.checkedAt < 45 * 60000 && cache.intensity !== "none") {
      startRainCanvas(cache.intensity, Boolean(cache.isStorm));
    } else {
      stopRainCanvas();
    }
  }

  async function geocodeCity(cityName) {
    const clean = cityName.trim();
    if (!clean) return null;
    const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(clean)}&count=1&language=en&format=json`);
    if (!res.ok) return null;
    const data = await res.json();
    const hit = data?.results?.[0];
    if (!hit) return null;
    return { lat: hit.latitude, lon: hit.longitude, label: [hit.name, hit.country].filter(Boolean).join(", ") };
  }

  async function refreshWeather(force = false) {
    if (state.profile.rainFxMode !== "auto") { applyRainFXFromState(); return; }
    const cache = state.settings.weatherCache;
    if (!force && cache && Date.now() - cache.checkedAt < 18 * 60000) { applyRainFXFromState(); return; }
    if (!navigator.onLine) { applyRainFXFromState(); return; }
    try {
      const lat = state.profile.cityLat ?? 10.3157;
      const lon = state.profile.cityLon ?? 123.8854;
      const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=weather_code,rain,showers,precipitation&timezone=auto`);
      if (!res.ok) return;
      const data = await res.json();
      const { intensity, isStorm } = parseRainInfo(data?.current);
      state.settings.weatherCache = { checkedAt: Date.now(), intensity, isStorm, code: data?.current?.weather_code ?? null };
      saveState();
      applyRainFXFromState();
      if (activeTab === "profile") renderProfileTab();
    } catch {
      applyRainFXFromState();
    }
  }

  window.addEventListener("resize", () => { if (rainState.running) resizeRainCanvas(); });

  // -------------------- Wake Lock & PWA Install --------------------
  let wakeLock = null;
  async function toggleWakeLock() {
    const btn = document.getElementById("btn-wakelock");
    if (!("wakeLock" in navigator)) { showToast("Screen Wake Lock not supported."); return; }
    try {
      if (wakeLock) {
        await wakeLock.release();
        wakeLock = null;
        btn.classList.remove("active");
        btn.textContent = "Awake: Off";
      } else {
        wakeLock = await navigator.wakeLock.request("screen");
        btn.classList.add("active");
        btn.textContent = "Awake: On";
        wakeLock.addEventListener("release", () => {
          wakeLock = null;
          btn.classList.remove("active");
          btn.textContent = "Awake: Off";
        });
      }
    } catch { showToast("Could not lock screen awake."); }
  }

  let deferredInstallPrompt = null;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    document.getElementById("btn-install").classList.remove("hidden");
  });

  // -------------------- Triple-Layer Rest Timer (Looping Chime + 70Hz Rumble + Notification Bell) --------------------
  let timerInterval = null;
  let chimeLoopInterval = null;
  let chimeLoopCount = 0;
  let isTimerRinging = false;
  let sharedAudioCtx = null;

  function updateBellBtnUI() {
    const btn = document.getElementById("btn-timer-bell");
    if (!btn) return;
    const granted = "Notification" in window && Notification.permission === "granted";
    btn.classList.toggle("bell-on", granted);
    btn.title = granted ? "Notification Vibration Ready" : "Tap to enable Android Notification Vibration";
  }

  function unlockAudio() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!sharedAudioCtx) sharedAudioCtx = new AC();
      if (sharedAudioCtx.state === "suspended") sharedAudioCtx.resume();
    } catch { /* ignore */ }
  }

  function playChimeAndRumble(fireNotification = false) {
    try {
      if (navigator.vibrate) navigator.vibrate([1100, 200, 1100]);

      if (fireNotification && "Notification" in window && Notification.permission === "granted" && "serviceWorker" in navigator) {
        navigator.serviceWorker.ready.then((reg) => {
          reg.showNotification("Rest Complete!", {
            body: "Time for your next set.",
            icon: "./icon-192.png",
            tag: "ironvital-rest",
            renotify: true,
            vibrate: [600, 200, 600]
          });
        }).catch(() => {});
      }

      if (!sharedAudioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) sharedAudioCtx = new AC();
      }
      if (sharedAudioCtx) {
        if (sharedAudioCtx.state === "suspended") sharedAudioCtx.resume();
        const now = sharedAudioCtx.currentTime;
        // Two-tone chime + low 70Hz sub-bass speaker thump
        [
          { freq: 880, offset: 0, gainVal: 0.11 },
          { freq: 70, offset: 0, gainVal: 0.28 },
          { freq: 1108.73, offset: 0.22, gainVal: 0.11 },
          { freq: 75, offset: 0.22, gainVal: 0.28 }
        ].forEach(({ freq, offset, gainVal }) => {
          const osc = sharedAudioCtx.createOscillator();
          const gain = sharedAudioCtx.createGain();
          osc.type = "sine";
          osc.frequency.value = freq;
          gain.gain.setValueAtTime(0.001, now + offset);
          gain.gain.exponentialRampToValueAtTime(gainVal, now + offset + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.34);
          osc.connect(gain);
          gain.connect(sharedAudioCtx.destination);
          osc.start(now + offset);
          osc.stop(now + offset + 0.36);
        });
      }
    } catch { /* ignore */ }
  }

  function updateTimerVisibility() {
    const isRunning = state.settings.timerEndAt > 0 || isTimerRinging;
    document.getElementById("timer-bar").classList.toggle("hidden", activeTab !== "gym" && !isRunning);
    document.getElementById("btn-timer-plus15").classList.toggle("hidden", !(state.settings.timerEndAt > 0));
  }

  function enterTimerDoneState() {
    clearInterval(timerInterval);
    timerInterval = null;
    state.settings.timerEndAt = 0;
    state.settings.timerTotalMs = 0;
    saveState();

    isTimerRinging = true;
    chimeLoopCount = 0;
    document.getElementById("timer-bar").classList.add("timer-done");
    document.getElementById("timer-status-text").textContent = "DONE (TAP)";
    document.getElementById("timer-display").textContent = "00:00";
    document.getElementById("timer-progress-fill").style.width = "100%";
    document.getElementById("btn-timer-stop").classList.remove("hidden");
    updateTimerVisibility();

    playChimeAndRumble(true);
    clearInterval(chimeLoopInterval);
    chimeLoopInterval = setInterval(() => {
      chimeLoopCount += 1;
      if (chimeLoopCount >= 48) { stopTimer(); return; }
      playChimeAndRumble(chimeLoopCount % 4 === 0);
    }, 2500);
  }

  function updateTimerDisplay() {
    const endAt = state.settings.timerEndAt;
    if (!endAt) return;
    const remMs = Math.max(0, endAt - Date.now());
    const sec = Math.ceil(remMs / 1000);
    const m = String(Math.floor(sec / 60)).padStart(2, "0");
    const s = String(sec % 60).padStart(2, "0");
    document.getElementById("timer-display").textContent = `${m}:${s}`;

    const total = state.settings.timerTotalMs || 60000;
    const pct = Math.max(0, Math.min(100, (remMs / total) * 100));
    document.getElementById("timer-progress-fill").style.width = `${pct}%`;

    if (remMs <= 0) enterTimerDoneState();
  }

  function startTimer(seconds) {
    unlockAudio();
    clearInterval(timerInterval);
    clearInterval(chimeLoopInterval);
    chimeLoopInterval = null;
    isTimerRinging = false;

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.ready.then((reg) => {
        reg.getNotifications({ tag: "ironvital-rest" }).then((list) => list.forEach((n) => n.close()));
      }).catch(() => {});
    }

    const totalMs = seconds * 1000;
    state.settings.timerTotalMs = totalMs;
    state.settings.timerEndAt = Date.now() + totalMs;
    saveState();

    document.getElementById("timer-bar").classList.remove("timer-done");
    document.getElementById("timer-status-text").textContent = "Rest";
    document.getElementById("btn-timer-stop").classList.remove("hidden");
    updateTimerVisibility();
    updateTimerDisplay();
    timerInterval = setInterval(updateTimerDisplay, 250);
  }

  function stopTimer() {
    clearInterval(timerInterval);
    clearInterval(chimeLoopInterval);
    timerInterval = null;
    chimeLoopInterval = null;
    isTimerRinging = false;

    state.settings.timerEndAt = 0;
    state.settings.timerTotalMs = 0;
    saveState();

    document.getElementById("timer-bar").classList.remove("timer-done");
    document.getElementById("timer-status-text").textContent = "Rest";
    document.getElementById("timer-display").textContent = "00:00";
    document.getElementById("timer-progress-fill").style.width = "0%";
    document.getElementById("btn-timer-stop").classList.add("hidden");
    updateTimerVisibility();
  }

  function restoreTimerIfRunning() {
    const endAt = state.settings.timerEndAt;
    if (!endAt) return;
    const diff = Date.now() - endAt;
    if (diff < 0) {
      document.getElementById("btn-timer-stop").classList.remove("hidden");
      updateTimerVisibility();
      updateTimerDisplay();
      timerInterval = setInterval(updateTimerDisplay, 250);
    } else if (diff < 45000) {
      enterTimerDoneState();
    } else {
      state.settings.timerEndAt = 0;
      state.settings.timerTotalMs = 0;
      saveState();
    }
  }

  // -------------------- Workout Stopwatch --------------------
  let swRunning = false;
  let swElapsedMs = 0;
  let swStartedAt = 0;
  let swInterval = null;

  function renderStopwatch() {
    const totalSec = Math.floor((swElapsedMs + (swRunning ? Date.now() - swStartedAt : 0)) / 1000);
    const m = String(Math.floor(totalSec / 60)).padStart(2, "0");
    const s = String(totalSec % 60).padStart(2, "0");
    document.getElementById("workout-stopwatch").textContent = `${m}:${s}`;
    document.getElementById("btn-stopwatch-toggle").innerHTML = swRunning ? "&#10074;&#10074;" : "&#9654;";
  }

  function startStopwatchIfIdle() {
    if (!swRunning && swElapsedMs === 0) toggleStopwatch();
  }

  function toggleStopwatch() {
    if (swRunning) {
      swElapsedMs += Date.now() - swStartedAt;
      swRunning = false;
      clearInterval(swInterval);
    } else {
      swStartedAt = Date.now();
      swRunning = true;
      clearInterval(swInterval);
      swInterval = setInterval(renderStopwatch, 1000);
    }
    renderStopwatch();
  }

  function resetStopwatch() {
    swRunning = false;
    swElapsedMs = 0;
    swStartedAt = 0;
    clearInterval(swInterval);
    renderStopwatch();
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      flushSave();
    } else {
      if (state.settings.timerEndAt > 0) updateTimerDisplay();
      if (swRunning) renderStopwatch();
      refreshWeather(false);
    }
  });

  // -------------------- Navigation & Backup Nudge --------------------
  function checkBackupNudge() {
    const totalLogs = state.workouts.length + state.cardio.length + state.vitals.length + state.sleep.length;
    const daysSince = state.settings.lastBackupAt ? (Date.now() - state.settings.lastBackupAt) / 86400000 : 999;
    const needsBackup = totalLogs >= 5 && daysSince >= 14;
    document.getElementById("nav-export-dot").classList.toggle("hidden", !needsBackup);

    const banner = document.getElementById("export-backup-nudge");
    if (needsBackup) {
      const msg = state.settings.lastBackupAt
        ? `It has been ${Math.floor(daysSince)} days since your last Excel or JSON backup.`
        : `You have ${totalLogs} logs stored locally—download an Excel or JSON backup to keep them safe.`;
      banner.innerHTML = `<div class="alert-title"><span>Backup Reminder</span><span class="pill pill-warn">Safety</span></div><p class="alert-desc">${escapeHtml(msg)}</p>`;
      banner.classList.remove("hidden");
    } else {
      banner.classList.add("hidden");
    }
  }

  function markBackupDone() {
    state.settings.lastBackupAt = Date.now();
    saveState();
    checkBackupNudge();
  }

  function switchTab(tabName) {
    flushSave();
    activeTab = tabName;
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${tabName}`));
    document.querySelectorAll(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabName));
    updateTimerVisibility();

    if (tabName === "cardio" && dirtyTabs.cardio) { renderCardioTab(); dirtyTabs.cardio = false; }
    if (tabName === "vitals" && dirtyTabs.vitals) { renderVitalsTab(); dirtyTabs.vitals = false; }
    if (tabName === "sleep" && dirtyTabs.sleep) { renderSleepTab(); dirtyTabs.sleep = false; }
    if (tabName === "profile" && dirtyTabs.profile) { renderProfileTab(); dirtyTabs.profile = false; }
    if (tabName === "trends" && dirtyTabs.trends) { renderTrends(); dirtyTabs.trends = false; }
    if (tabName === "export" && dirtyTabs.export) { checkBackupNudge(); renderExportTab(); dirtyTabs.export = false; }
  }

  // -------------------- Sorting & Health Calculations --------------------
  function getSortedVitalsDesc() {
    return [...state.vitals].sort((a, b) =>
      `${b.date}T${b.time || "00:00"}`.localeCompare(`${a.date}T${a.time || "00:00"}`)
    );
  }

  function getSortedSleepDesc() {
    return [...state.sleep].sort((a, b) =>
      `${b.date}T${b.waketime || "00:00"}`.localeCompare(`${a.date}T${a.waketime || "00:00"}`)
    );
  }

  function getSortedCardioDesc() {
    return [...state.cardio].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
  }

  function getSortedWorkoutsDesc() {
    return [...state.workouts].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
  }

  function syncProfileFromVitals() {
    const sorted = getSortedVitalsDesc();
    const withWeight = sorted.find((v) => Number(v.weightVal) > 0);
    if (withWeight) {
      state.profile.weightVal = Number(withWeight.weightVal);
      state.profile.weightUnit = withWeight.weightUnit || state.settings.defaultWeightUnit;
      state.profile.weightSyncedDate = withWeight.date;
    }
    const withWaist = sorted.find((v) => Number(v.waistCm) > 0);
    if (withWaist) state.profile.waistCm = Number(withWaist.waistCm);
  }

  function computeProfileStats(overrideWeightVal, overrideWeightUnit, overrideWaistCm) {
    const p = state.profile;
    const age = Number(p.age) || 26;
    const heightCm = Number(p.heightCm) || 172;
    const heightM = heightCm / 100;
    const wVal = Number(overrideWeightVal) > 0 ? Number(overrideWeightVal) : Number(p.weightVal) || 0;
    const wUnit = overrideWeightUnit || p.weightUnit || "lbs";
    const weightKg = toKg(wVal, wUnit);
    const weightLbs = toLbs(wVal, wUnit);

    const waistCm = Number(overrideWaistCm) > 0 ? Number(overrideWaistCm) : Number(p.waistCm) || 0;
    const neckCm = Number(p.neckCm) || 0;
    const hipCm = Number(p.hipCm) || 0;

    const bmi = heightM > 0 && weightKg > 0 ? weightKg / (heightM * heightM) : 0;
    const whtr = heightCm > 0 && waistCm > 0 ? waistCm / heightCm : 0;
    const idealWaistCm = heightCm > 0 ? round1(heightCm * 0.49) : 0;

    let bodyFatPct = null;
    if (heightCm > 0 && waistCm > 0 && neckCm > 0) {
      if (p.sex === "male" && waistCm > neckCm) {
        const bf = 495 / (1.0324 - 0.19077 * Math.log10(waistCm - neckCm) + 0.15456 * Math.log10(heightCm)) - 450;
        if (Number.isFinite(bf) && bf >= 3 && bf <= 60) bodyFatPct = round1(bf);
      } else if (p.sex === "female" && hipCm > 0 && waistCm + hipCm > neckCm) {
        const bf = 495 / (1.29579 - 0.35004 * Math.log10(waistCm + hipCm - neckCm) + 0.22100 * Math.log10(heightCm)) - 450;
        if (Number.isFinite(bf) && bf >= 5 && bf <= 65) bodyFatPct = round1(bf);
      }
    }

    const leanMassKg = bodyFatPct !== null && weightKg > 0 ? round1(weightKg * (1 - bodyFatPct / 100)) : null;
    const fatMassKg = leanMassKg !== null ? round1(weightKg - leanMassKg) : null;

    let bmr = 0;
    if (weightKg > 0 && heightCm > 0) {
      bmr = 10 * weightKg + 6.25 * heightCm - 5 * age + (p.sex === "female" ? -161 : 5);
    }
    const activity = Number(p.activity) || 1.55;
    const tdee = bmr * activity;

    let calDelta = 0;
    if (p.goal === "cut") calDelta = -450;
    else if (p.goal === "recomp") calDelta = -150;
    else if (p.goal === "bulk") calDelta = 250;

    const minCal = p.sex === "female" ? 1200 : 1400;
    const targetCal = tdee > 0 ? Math.max(minCal, Math.round(tdee + calDelta)) : 0;

    const healthyMinKg = heightM > 0 ? round1(18.5 * heightM * heightM) : 0;
    const healthyMaxKg = heightM > 0 ? round1(24.9 * heightM * heightM) : 0;
    const asianMaxKg = heightM > 0 ? round1(22.9 * heightM * heightM) : 0;

    const proteinPerKg = p.goal === "recomp" || p.goal === "cut" ? 2.0 : 1.8;
    const refWeightKg = bmi >= 28 && healthyMaxKg > 0 ? healthyMaxKg : weightKg;
    const proteinG = Math.round(refWeightKg * proteinPerKg);
    const waterL = round1(weightKg * 0.035);
    const estMaxHR = Math.round(208 - 0.7 * age);

    return {
      bmi: round1(bmi),
      whtr: whtr ? Number(whtr.toFixed(2)) : null,
      idealWaistCm,
      bodyFatPct,
      leanMassKg,
      fatMassKg,
      bmr: Math.round(bmr),
      tdee: Math.round(tdee),
      targetCal,
      proteinG,
      waterL,
      weightKg: round1(weightKg),
      weightLbs: round1(weightLbs),
      healthyMinKg,
      healthyMaxKg,
      asianMaxKg,
      estMaxHR
    };
  }

  function classifyBP(sys, dia) {
    if (!sys || !dia) return null;
    if (sys > 180 || dia > 120) {
      return { label: "Severe BP Elevation", tier: "danger", pct: 97, note: "Very high reading (>180/120). Rest 5 mins and re-check. Seek urgent care if you have chest pain, severe headache, or shortness of breath." };
    }
    if (sys < 90 || dia < 60) {
      return { label: "Low BP (Hypotension)", tier: "warn", pct: 5, note: "Below 90/60 mmHg. If dizzy or lightheaded, hydrate, add electrolytes, and stand up slowly." };
    }
    if (sys >= 140 || dia >= 90) {
      const p = Math.min(95, 80 + Math.max(sys - 140, (dia - 90) * 1.5) * 0.4);
      return { label: "Hypertension (>=140/90)", tier: "danger", pct: Math.round(p), note: "Philippine clinic hypertension range (>=140/90). Track seated resting readings over several days and consult a doctor if persistent." };
    }
    if (sys >= 135 || dia >= 85) {
      const p = 61 + Math.min(16, Math.max((sys - 135) * 3, (dia - 85) * 3));
      return { label: "High Home BP (>=135/85)", tier: "warn", pct: Math.round(p), note: "Meets the PSH / Asian Home BP threshold (>=135/85). Monitor 7-day averages and tighten sleep, sodium, and cardio." };
    }
    if (sys >= 120 || dia >= 80) {
      const p = 36 + Math.min(22, Math.max((sys - 120) * 1.4, (dia - 80) * 4));
      return { label: "Borderline BP (120–134/80–84)", tier: "warn", pct: Math.round(p), note: "Philippine Borderline range (above ideal <120/80). Early nudge to watch salt, stress, caffeine, and sleep." };
    }
    const normPct = Math.max(10, Math.min(33, Math.round(10 + ((sys - 90) / 30) * 23)));
    return { label: "Normal BP (<120/80)", tier: "good", pct: normPct, note: "Optimal resting blood pressure (<120/80 mmHg)." };
  }

  function renderBPGaugeHTML(sys, dia) {
    const bp = classifyBP(Number(sys), Number(dia));
    if (!bp) return "";
    return `
      <div class="gauge-wrap">
        <div class="gauge-head">
          <span>BP Spectrum (${sys}/${dia} mmHg)</span>
          <span style="color:var(--${bp.tier === "good" ? "accent" : bp.tier})">${escapeHtml(bp.label)}</span>
        </div>
        <div class="gauge-bar">
          <div class="gauge-seg" style="width:35%;background:var(--accent);"></div>
          <div class="gauge-seg" style="width:25%;background:var(--info);"></div>
          <div class="gauge-seg" style="width:18%;background:var(--warn);"></div>
          <div class="gauge-seg" style="width:22%;background:var(--danger);"></div>
          <div class="gauge-marker" style="left:${bp.pct}%;"></div>
        </div>
        <div class="gauge-labels"><span>Normal</span><span>Borderline</span><span>Home High</span><span>HTN</span></div>
      </div>
    `;
  }

  function renderBMIGaugeHTML(bmi) {
    if (!bmi) return "";
    let pct = 50;
    if (bmi < 18.5) pct = Math.max(4, Math.min(15, ((bmi - 14) / 4.5) * 15));
    else if (bmi < 23) pct = 16 + ((bmi - 18.5) / 4.5) * 32;
    else if (bmi < 25) pct = 48 + ((bmi - 23) / 2) * 16;
    else if (bmi < 30) pct = 64 + ((bmi - 25) / 5) * 20;
    else pct = Math.min(97, 84 + ((bmi - 30) / 10) * 13);

    return `
      <div class="gauge-wrap" style="grid-column: 1 / -1;">
        <div class="gauge-head"><span>BMI Spectrum (${bmi})</span><span style="color:var(--info)">PH/Asian Cutoffs</span></div>
        <div class="gauge-bar">
          <div class="gauge-seg" style="width:16%;background:var(--info);"></div>
          <div class="gauge-seg" style="width:32%;background:var(--accent);"></div>
          <div class="gauge-seg" style="width:16%;background:var(--warn);"></div>
          <div class="gauge-seg" style="width:20%;background:#fb923c;"></div>
          <div class="gauge-seg" style="width:16%;background:var(--danger);"></div>
          <div class="gauge-marker" style="left:${Math.round(pct)}%;"></div>
        </div>
        <div class="gauge-labels"><span>&lt;18.5</span><span>18.5–22.9</span><span>23–24.9</span><span>25–29.9</span><span>30+</span></div>
      </div>
    `;
  }

  function classifyBodyStatus(stats) {
    const { bmi, whtr, bodyFatPct } = stats;
    const isMale = state.profile.sex !== "female";
    if (!bmi) return null;
    const highBf = bodyFatPct !== null && (isMale ? bodyFatPct >= 21 : bodyFatPct >= 29);
    const leanBf = bodyFatPct !== null && (isMale ? bodyFatPct < 18 : bodyFatPct < 26);

    if (bmi < 18.5) return { label: "Underweight (BMI < 18.5)", tier: "warn", note: "Consider a slight calorie surplus (+250 kcal) and progressive strength training." };
    if (bmi >= 18.5 && bmi < 25) {
      if ((whtr && whtr >= 0.50) || highBf) {
        return { label: "Skinny-Fat Risk (Normal BMI, Elevated Waist/BF%)", tier: "warn", note: "Scale weight is normal, but central fat / body-fat % is elevated. Best fix: body recomp (high protein, progressive lifting, -150 kcal)." };
      }
      if (bmi >= 23 && (!whtr || whtr >= 0.48)) {
        return { label: "PH/Asian Overweight Borderline (BMI 23–24.9)", tier: "info", note: "Normal globally, but inside the Asian/PH 23–24.9 at-risk zone. Track waist to confirm muscle vs. fat." };
      }
      return { label: "Healthy Body Composition", tier: "good", note: whtr ? `BMI (${bmi}) and Waist-to-Height (${whtr}) are both healthy.` : `BMI (${bmi}) is healthy. Add Waist & Neck in Profile for body-fat detection.` };
    }
    if (bmi >= 25 && bmi < 30) {
      if (whtr && whtr < 0.49 && (leanBf || bodyFatPct === null)) {
        return { label: "Muscular / Dense Frame", tier: "good", note: `BMI (${bmi}) is slightly above 25, but your Waist-to-Height (${whtr}) is lean (<0.49).` };
      }
      return { label: "Overweight / Asian Obese I (BMI 25–29.9)", tier: "warn", note: "Focus on waist reduction via lifting, protein, daily steps, and mild calorie deficit." };
    }
    return { label: "Obese Range (BMI >= 30)", tier: "danger", note: "Higher metabolic and BP strain. Prioritize daily steps, protein, strength training, and sustainable deficit." };
  }

  function analyzeVitalsEntry(entry) {
    const warnings = [];
    const sys = Number(entry.sys);
    const dia = Number(entry.dia);
    const bp = classifyBP(sys, dia);
    if (bp) {
      const pp = sys - dia;
      const map = Math.round(dia + pp / 3);
      const ppNote = pp > 60 ? " • Wide Pulse Pressure (>60)" : pp < 25 ? " • Narrow Pulse Pressure (<25)" : "";
      warnings.push({
        title: `Blood Pressure: ${sys}/${dia} mmHg`,
        badge: bp.label,
        tier: bp.tier,
        desc: `${bp.note} (Pulse Pressure: ${pp} • MAP: ${map} mmHg${ppNote})`
      });
    }

    const pulse = Number(entry.pulse);
    if (pulse > 0) {
      if (pulse > 100) warnings.push({ title: `Elevated Resting Pulse (${pulse} bpm)`, badge: "High HR", tier: "warn", desc: "Resting HR >100 bpm. Can be caused by dehydration, caffeine, poor sleep, or recent workout." });
      else if (pulse < 48) warnings.push({ title: `Low Pulse (${pulse} bpm)`, badge: "Low HR", tier: "info", desc: "Common if well-conditioned; monitor if paired with dizziness or fatigue." });
    }

    if (Number(entry.weightVal) > 0) {
      const stats = computeProfileStats(entry.weightVal, entry.weightUnit, entry.waistCm);
      const body = classifyBodyStatus(stats);
      if (body) {
        const extra = stats.bodyFatPct !== null ? ` • Est. BF: ${stats.bodyFatPct}%` : "";
        warnings.push({ title: `Weight & Body Status (${entry.weightVal} ${entry.weightUnit}${extra})`, badge: body.label, tier: body.tier, desc: body.note });
      }
    }

    const recentSleep = getSortedSleepDesc().find((s) => s.date === entry.date);
    if (recentSleep && Number(recentSleep.hours) < 6 && bp && bp.tier !== "good") {
      warnings.push({ title: "Sleep-BP Connection", badge: `${recentSleep.hours}h Slept`, tier: "info", desc: "Under 6 hours of sleep logged for this date—sleep loss commonly pushes BP up temporarily." });
    }
    return warnings;
  }

  function getVitalsAverages(count = 7) {
    const desc = getSortedVitalsDesc();
    const bpList = desc.filter((v) => Number(v.sys) > 0 && Number(v.dia) > 0).slice(0, count);
    const wtAll = desc.filter((v) => Number(v.weightVal) > 0);
    const wtList = wtAll.slice(0, count);
    const prevWtList = wtAll.slice(count, count * 2);
    const prefUnit = state.settings.defaultWeightUnit || "lbs";

    const normWt = (v) => {
      const val = Number(v.weightVal);
      return prefUnit === "lbs" ? toLbs(val, v.weightUnit || "lbs") : toKg(val, v.weightUnit || "lbs");
    };

    let bpAvg = null;
    if (bpList.length) {
      const sys = Math.round(bpList.reduce((s, v) => s + Number(v.sys), 0) / bpList.length);
      const dia = Math.round(bpList.reduce((s, v) => s + Number(v.dia), 0) / bpList.length);
      const pulseList = bpList.filter((v) => Number(v.pulse) > 0);
      const pulse = pulseList.length ? Math.round(pulseList.reduce((s, v) => s + Number(v.pulse), 0) / pulseList.length) : null;
      bpAvg = { sys, dia, pulse, count: bpList.length, cls: classifyBP(sys, dia) };
    }

    let weightAvg = null;
    if (wtList.length) {
      const avg = round1(wtList.reduce((s, v) => s + normWt(v), 0) / wtList.length);
      let deltaPrev = null;
      if (prevWtList.length >= Math.min(3, count)) {
        const prevAvg = prevWtList.reduce((s, v) => s + normWt(v), 0) / prevWtList.length;
        deltaPrev = round1(avg - prevAvg);
      }
      weightAvg = { val: avg, unit: prefUnit, count: wtList.length, deltaPrev };
    }

    return { bpAvg, weightAvg };
  }

  function classifyCardioHR(peakHR, recHR) {
    const peak = Number(peakHR) || 0;
    const rec = Number(recHR) || 0;
    const maxHR = computeProfileStats().estMaxHR || 190;
    const alerts = [];

    if (peak > 0) {
      const pct = Math.round((peak / maxHR) * 100);
      let zone = "Light / Warm-up";
      let tier = "info";
      if (pct >= 98) { zone = "Near/Above Est. Max HR"; tier = "warn"; }
      else if (pct >= 80) { zone = "Vigorous / HIIT Zone"; tier = "good"; }
      else if (pct >= 65) { zone = "Aerobic / Zone 2"; tier = "good"; }
      alerts.push({ title: `Peak HR: ${peak} bpm (${pct}% of Est. Max ${maxHR})`, badge: zone, tier, desc: pct >= 98 ? "Very high heart rate near your age-estimated ceiling—ensure breathing feels controlled." : "Healthy cardiovascular training zone." });
    }

    if (peak > 0 && rec > 0) {
      const drop = peak - rec;
      if (drop < 0) alerts.push({ title: "Check HR Inputs", badge: "Invalid Drop", tier: "warn", desc: "2-Min HR is higher than Peak HR." });
      else if (peak < 115) alerts.push({ title: `2-Min Drop: ${drop} bpm`, badge: "Mild Exertion", tier: "info", desc: "Peak HR stayed below 115 bpm (light walk), so a smaller drop is normal." });
      else if (drop >= 43) alerts.push({ title: `2-Min HR Recovery: ${drop} bpm drop`, badge: "Strong / Fit", tier: "good", desc: `Dropped ${peak} → ${rec} bpm in 2 mins (≥43 bpm). Excellent cardiovascular rebound.` });
      else if (drop >= 22) alerts.push({ title: `2-Min HR Recovery: ${drop} bpm drop`, badge: "Good / Normal", tier: "good", desc: `Dropped ${peak} → ${rec} bpm in 2 mins (22–42 bpm normal healthy range).` });
      else alerts.push({ title: `2-Min HR Recovery: ${drop} bpm drop`, badge: "Slow (<22 bpm)", tier: "warn", desc: `Dropped ${drop} bpm in 2 mins (below 22 bpm benchmark). Monitor fatigue, sleep, and hydration.` });
    }
    return alerts;
  }

  // -------------------- TAB 1: GYM (O(1) SURGICAL UPDATES + SILHOUETTE + WARM-UP) --------------------
  function getOverloadBadge(ex) {
    const wt = Number(ex.weight) || 0;
    if (wt <= 0) return null;
    const key = ex.name.trim().toLowerCase();
    const unit = ex.unit || "lbs";
    const prefUnit = state.settings.defaultWeightUnit || "lbs";
    const normWt = round1(prefUnit === "lbs" ? toLbs(wt, unit) : toKg(wt, unit));
    const pr = cachedPRMap.get(key);
    if (pr && normWt > pr.bestWeight) return { text: "NEW WT PR!", cls: "is-pr" };

    const last = cachedLastMap.get(key);
    if (!last || !(Number(last.weight) > 0)) return null;
    const curReps = parseReps(ex.reps, ex.sets).totalReps;
    const lastReps = parseReps(last.reps, last.sets).totalReps;
    const lastNormWt = prefUnit === "lbs" ? toLbs(Number(last.weight), last.unit || "lbs") : toKg(Number(last.weight), last.unit || "lbs");
    const diffVol = Math.round(normWt * curReps - lastNormWt * lastReps);

    if (diffVol > 0) return { text: `+${diffVol.toLocaleString()} vol ↑`, cls: "is-up" };
    if (diffVol === 0) return { text: "Matched", cls: "is-match" };
    return { text: `${diffVol.toLocaleString()} vol`, cls: "is-down" };
  }

  function updateMuscleMap() {
    const planned = new Set();
    const completed = new Set();
    for (const ex of state.draftWorkout.exercises) {
      const m = ex.muscle || getMuscleGroup(ex.name);
      planned.add(m);
      if (ex.done) completed.add(m);
    }
    document.querySelectorAll("#gym-muscle-map .body-zone").forEach((g) => {
      const m = g.dataset.muscle;
      g.classList.toggle("is-completed", completed.has(m));
      g.classList.toggle("is-planned", !completed.has(m) && planned.has(m));
    });
  }

  function updateGymProgressAndVolume() {
    const list = state.draftWorkout.exercises;
    const total = list.length;
    const done = list.filter((e) => e.done).length;
    const pct = total ? Math.round((done / total) * 100) : 0;
    document.getElementById("gym-progress-text").textContent = `${done} / ${total} done`;
    document.getElementById("gym-progress-fill").style.width = `${pct}%`;
    updateMuscleMap();

    const prefUnit = state.settings.defaultWeightUnit || "lbs";
    let totalSets = 0;
    let totalVol = 0;
    for (const ex of list) {
      const sets = Math.max(0, parseInt(ex.sets, 10) || 0);
      totalSets += sets;
      const wt = Number(ex.weight) || 0;
      if (wt > 0) {
        const normWt = prefUnit === "lbs" ? toLbs(wt, ex.unit || "lbs") : toKg(wt, ex.unit || "lbs");
        totalVol += normWt * parseReps(ex.reps, sets).totalReps;
      }
    }
    document.getElementById("gym-session-summary").textContent =
      `${total} exercises • ${totalSets} total sets • ${Math.round(totalVol).toLocaleString()} ${prefUnit} volume`;
  }

  function updateSingleCardOverload(idx) {
    const card = document.querySelector(`.ex-card[data-idx="${idx}"]`);
    const ex = state.draftWorkout.exercises[idx];
    if (!card || !ex) return;
    const slot = card.querySelector(".ex-overload-slot");
    if (!slot) return;
    const badge = getOverloadBadge(ex);
    slot.innerHTML = badge ? `<span class="overload-badge ${badge.cls}">${escapeHtml(badge.text)}</span>` : "";
  }

  function renderSessionCopySelect() {
    const sel = document.getElementById("session-copy-select");
    sel.innerHTML = `<option value="">-- Pick a template or past session --</option>`;

    if (state.templates.length) {
      const grpT = document.createElement("optgroup");
      grpT.label = "Pinned Templates";
      state.templates.forEach((t) => {
        const opt = document.createElement("option");
        opt.value = `tpl:${t.id}`;
        opt.textContent = `${t.name} (${t.exercises.length} ex)`;
        grpT.appendChild(opt);
      });
      sel.appendChild(grpT);
    }

    const workouts = getSortedWorkoutsDesc();
    if (workouts.length) {
      const grpW = document.createElement("optgroup");
      grpW.label = "Past Sessions";
      workouts.forEach((w) => {
        const opt = document.createElement("option");
        opt.value = `wrk:${w.id}`;
        opt.textContent = w.title ? `${w.date} — ${w.title} (${w.exercises.length} ex)` : `${w.date} — ${w.exercises.length} exercises`;
        grpW.appendChild(opt);
      });
      sel.appendChild(grpW);
    }
    document.getElementById("btn-delete-template").classList.add("hidden");
  }

  function renderExerciseCards() {
    const container = document.getElementById("exercise-cards");
    const exercises = state.draftWorkout.exercises;
    if (!exercises.length) {
      container.innerHTML = `<p class="hint-text">No exercises in this session yet. Add one below or load a template/past session.</p>`;
      updateGymProgressAndVolume();
      return;
    }

    container.innerHTML = exercises.map((ex, idx) => {
      const last = cachedLastMap.get(ex.name.trim().toLowerCase());
      const lastText = last ? `Last (${last.date}): ${last.weight || 0} ${last.unit || "lbs"} × ${last.sets}×${last.reps}` : "No previous log yet";
      const unit = ex.unit || "lbs";
      const stepAmt = unit === "kg" ? 2.5 : 5;
      const muscle = ex.muscle || getMuscleGroup(ex.name);
      const badge = getOverloadBadge(ex);

      return `
        <div class="ex-card ${ex.done ? "is-done" : ""}" data-idx="${idx}">
          <div class="ex-top">
            <div>
              <div class="ex-title-row">
                <span class="ex-name">${escapeHtml(ex.name)}</span>
                <button type="button" class="muscle-tag" data-action="cycle-muscle" data-idx="${idx}" title="Tap to change target area">${escapeHtml(muscle)}</button>
                <span class="ex-overload-slot">${badge ? `<span class="overload-badge ${badge.cls}">${escapeHtml(badge.text)}</span>` : ""}</span>
              </div>
              <div class="ex-last">${escapeHtml(lastText)}</div>
            </div>
            <div class="ex-actions">
              <button type="button" class="ex-btn done-btn ${ex.done ? "active" : ""}" data-action="done" data-idx="${idx}" title="Mark exercise done">&#10003;</button>
              <button type="button" class="ex-btn" data-action="up" data-idx="${idx}" ${idx === 0 ? "disabled" : ""} title="Move up">&uarr;</button>
              <button type="button" class="ex-btn" data-action="down" data-idx="${idx}" ${idx === exercises.length - 1 ? "disabled" : ""} title="Move down">&darr;</button>
              <button type="button" class="ex-btn remove-btn" data-action="remove" data-idx="${idx}" title="Remove exercise">&times;</button>
            </div>
          </div>

          <div class="ex-body">
            <div class="field">
              <div class="weight-label-row">
                <span class="ex-wt-lbl">Weight (${escapeHtml(unit)})</span>
                <div class="weight-tools">
                  ${last ? `<button type="button" class="plate-link-btn" data-action="match-last" data-idx="${idx}">Last</button>` : ""}
                  <button type="button" class="plate-link-btn" data-action="plates" data-idx="${idx}">Plates</button>
                </div>
              </div>
              <div class="weight-stepper-row">
                <button type="button" class="step-btn ex-step-minus" data-action="step-wt" data-delta="-${stepAmt}" data-idx="${idx}">-${stepAmt}</button>
                <input type="number" inputmode="decimal" step="0.5" class="input text-center ex-weight" data-idx="${idx}" value="${escapeHtml(ex.weight)}" placeholder="0" />
                <button type="button" class="step-btn ex-step-plus" data-action="step-wt" data-delta="${stepAmt}" data-idx="${idx}">+${stepAmt}</button>
                <button type="button" class="unit-toggle ex-unit" data-idx="${idx}">${escapeHtml(unit)}</button>
              </div>
            </div>

            <div class="ex-sets-reps">
              <label class="field">
                <span>Sets</span>
                <input type="number" inputmode="numeric" min="1" class="input ex-sets" data-idx="${idx}" value="${escapeHtml(ex.sets)}" placeholder="3" />
              </label>
              <label class="field">
                <span>Reps</span>
                <input type="text" class="input ex-reps" data-idx="${idx}" value="${escapeHtml(ex.reps)}" placeholder="10 or 10,9,8" />
              </label>
            </div>
          </div>
        </div>
      `;
    }).join("");

    updateGymProgressAndVolume();
  }

  function renderPlateModal() {
    const total = Number(document.getElementById("plate-weight-input").value) || 0;
    const unit = document.getElementById("plate-unit-toggle").textContent;
    const bar = Number(document.getElementById("plate-bar-select").value) || (unit === "kg" ? 20 : 45);
    const inc = unit === "kg" ? 2.5 : 5;
    const snap = (w) => Math.max(bar, Math.round(w / inc) * inc);

    const visualEl = document.getElementById("plate-visual");
    const textEl = document.getElementById("plate-breakdown");
    const warmEl = document.getElementById("plate-warmup-list");

    // Warm-up ramp
    if (total > bar) {
      const w1 = bar;
      const w2 = snap(total * 0.58);
      const w3 = snap(total * 0.8);
      warmEl.innerHTML = `
        <div class="warmup-chip"><b>${w1} ${unit}</b>10 reps (Bar)</div>
        <div class="warmup-chip"><b>${w2} ${unit}</b>5 reps (~60%)</div>
        <div class="warmup-chip"><b>${w3} ${unit}</b>3 reps (~80%)</div>
      `;
    } else {
      warmEl.innerHTML = `<p class="hint-text" style="grid-column:1/-1;margin:0;">Enter a weight above ${bar} ${unit} for warm-up sets.</p>`;
    }

    if (total <= bar) {
      visualEl.innerHTML = `<div class="bar-sleeve"><div class="bar-shaft"></div><div class="bar-collar"></div></div>`;
      textEl.textContent = total > 0 ? `Barbell alone (${bar} ${unit}) is already >= ${total} ${unit}.` : `Enter target weight above ${bar} ${unit}.`;
      return;
    }

    const platesAvail = unit === "kg" ? [20, 15, 10, 5, 2.5, 1.25] : [45, 35, 25, 10, 5, 2.5];
    const plateColors = {
      45: { bg: "#2563eb", h: 68 }, 35: { bg: "#ca8a04", h: 60 }, 25: { bg: "#16a34a", h: 54 },
      20: { bg: "#2563eb", h: 68 }, 15: { bg: "#ca8a04", h: 60 }, 10: { bg: "#64748b", h: 46 },
      5: { bg: "#dc2626", h: 38 }, 2.5: { bg: "#475569", h: 32 }, 1.25: { bg: "#334155", h: 28 }
    };

    let rem = (total - bar) / 2;
    const chosen = [];
    for (const p of platesAvail) {
      while (rem + 1e-6 >= p) { chosen.push(p); rem -= p; }
    }
    const loadedTotal = round1(bar + chosen.reduce((a, b) => a + b, 0) * 2);
    const chips = chosen.map((p) => {
      const style = plateColors[p] || { bg: "#475569", h: 40 };
      return `<div class="plate-chip" style="background:${style.bg};height:${style.h}px;">${p}</div>`;
    }).join("");

    visualEl.innerHTML = `<div class="bar-sleeve"><div class="bar-shaft"></div><div class="bar-collar"></div>${chips}</div>`;
    const exactNote = loadedTotal !== total ? ` (Loaded: ${loadedTotal} ${unit})` : "";
    textEl.textContent = `Per side (${bar} ${unit} bar): ${chosen.length ? chosen.join(" + ") : "0"} ${unit}${exactNote}`;
  }

  function openPlateModal(ex) {
    const unit = ex.unit || "lbs";
    document.getElementById("plate-modal-title").textContent = `${ex.name} — Plates`;
    document.getElementById("plate-weight-input").value = ex.weight || (unit === "kg" ? 60 : 135);
    document.getElementById("plate-unit-toggle").textContent = unit;
    document.getElementById("plate-bar-select").value = unit === "kg" ? "20" : "45";
    renderPlateModal();
    document.getElementById("plate-modal").classList.remove("hidden");
  }

  function renderGymTab() {
    document.getElementById("workout-date").value = state.draftWorkout.date || getLocalDateISO();
    document.getElementById("workout-title").value = state.draftWorkout.title || "";
    document.getElementById("workout-notes").value = state.draftWorkout.notes || "";
    renderStopwatch();
    renderSessionCopySelect();
    renderExerciseCards();
  }

  function addExerciseToDraft(name, muscle = "") {
    const clean = name.trim();
    if (!clean) return;
    const last = cachedLastMap.get(clean.toLowerCase());
    state.draftWorkout.exercises.push({
      name: clean,
      muscle: muscle || last?.muscle || getMuscleGroup(clean),
      weight: last ? last.weight : "",
      unit: last ? last.unit : state.settings.defaultWeightUnit,
      sets: last ? last.sets : 3,
      reps: last ? last.reps : "10",
      done: false
    });
    saveState();
    renderExerciseCards();
  }

  function loadSessionIntoDraft(workoutId, editMode = false) {
    const found = state.workouts.find((w) => w.id === workoutId);
    if (!found) return;
    editingWorkoutId = editMode ? found.id : null;
    rebuildWorkoutCaches();
    state.draftWorkout = {
      date: editMode ? found.date : getLocalDateISO(),
      title: found.title || "",
      notes: editMode ? (found.notes || "") : "",
      exercises: (found.exercises || []).map((ex) => ({
        name: ex.name,
        muscle: ex.muscle || getMuscleGroup(ex.name),
        weight: ex.weight,
        unit: ex.unit || state.settings.defaultWeightUnit,
        sets: ex.sets,
        reps: ex.reps,
        done: false
      }))
    };
    document.getElementById("editing-workout-badge").classList.toggle("hidden", !editMode);
    document.getElementById("btn-cancel-edit-workout").classList.toggle("hidden", !editMode);
    document.getElementById("btn-save-workout").textContent = editMode ? "Update Workout Session" : "Save Workout Session";
    saveState();
    renderGymTab();
    showToast(editMode ? `Editing session from ${found.date}` : `Loaded exercises from ${found.date}`);
  }

  function saveWorkoutSession() {
    const date = document.getElementById("workout-date").value || getLocalDateISO();
    const title = document.getElementById("workout-title").value.trim();
    const notes = document.getElementById("workout-notes").value.trim();

    if (!state.draftWorkout.exercises.length) { showToast("Add at least one exercise before saving."); return; }

    const prefUnit = state.settings.defaultWeightUnit || "lbs";
    const newPRNames = [];
    const elapsedMins = Math.round((swElapsedMs + (swRunning ? Date.now() - swStartedAt : 0)) / 60000);

    const cleanExercises = state.draftWorkout.exercises.map((ex) => {
      const wt = ex.weight === "" ? 0 : Number(ex.weight);
      const unit = ex.unit || prefUnit;
      if (!editingWorkoutId && wt > 0) {
        const key = ex.name.trim().toLowerCase();
        const normWt = round1(prefUnit === "lbs" ? toLbs(wt, unit) : toKg(wt, unit));
        const { maxReps } = parseReps(ex.reps, ex.sets);
        const est1rm = round1(estimate1RM(normWt, maxReps || 1));
        const prev = cachedPRMap.get(key);
        if (prev && (normWt > prev.bestWeight || est1rm > prev.best1RM)) newPRNames.push(ex.name.trim());
      }
      return {
        name: ex.name.trim(),
        muscle: ex.muscle || getMuscleGroup(ex.name),
        weight: wt,
        unit,
        sets: Math.max(1, parseInt(ex.sets, 10) || 1),
        reps: String(ex.reps || "0").trim()
      };
    });

    if (editingWorkoutId) {
      const idx = state.workouts.findIndex((w) => w.id === editingWorkoutId);
      if (idx !== -1) state.workouts[idx] = { ...state.workouts[idx], date, title, notes, exercises: cleanExercises };
      editingWorkoutId = null;
      document.getElementById("editing-workout-badge").classList.add("hidden");
      document.getElementById("btn-cancel-edit-workout").classList.add("hidden");
      document.getElementById("btn-save-workout").textContent = "Save Workout Session";
      showToast("Workout session updated!");
    } else {
      state.workouts.push({
        id: uid(),
        date,
        title,
        notes,
        durationMins: elapsedMins || "",
        exercises: cleanExercises,
        createdAt: Date.now()
      });
      resetStopwatch();
      if (newPRNames.length) {
        triggerConfetti();
        showToast(`Saved! NEW PR on ${newPRNames.slice(0, 2).join(", ")}!`);
      } else {
        showToast("Workout saved to history!");
      }
    }

    state.draftWorkout.date = getLocalDateISO();
    state.draftWorkout.notes = "";
    state.draftWorkout.exercises = state.draftWorkout.exercises.map((e) => ({ ...e, done: false }));
    rebuildWorkoutCaches();
    saveState();
    markDirty("trends", "export");
    checkBackupNudge();
    renderGymTab();
  }

  // -------------------- TAB 2: CARDIO (ESTIMATES + HRR DROP BAR) --------------------
  function renderCardioGoalRing() {
    const weekAgoISO = getLocalDateISO(new Date(Date.now() - 6 * 86400000));
    const mins = round1(state.cardio.filter((c) => c.date >= weekAgoISO).reduce((s, c) => s + (Number(c.duration) || 0), 0));
    const goal = 150;
    const pct = Math.min(1, mins / goal);
    const r = 30;
    const circ = 2 * Math.PI * r;
    const offset = circ * (1 - pct);

    document.getElementById("cardio-goal-ring").innerHTML = `
      <div class="ring-card-row">
        <svg class="ring-svg" viewBox="0 0 78 78">
          <defs><linearGradient id="cardioRingGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#38bdf8"/><stop offset="100%" stop-color="#22d3a6"/></linearGradient></defs>
          <circle cx="39" cy="39" r="${r}" fill="none" stroke="var(--surface-3)" stroke-width="7.5" />
          <circle class="ring-progress-circle" cx="39" cy="39" r="${r}" fill="none" stroke="url(#cardioRingGrad)" stroke-width="7.5" stroke-linecap="round"
            stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}" transform="rotate(-90 39 39)" />
          <text x="39" y="43" text-anchor="middle" font-size="13.5" font-weight="800" fill="var(--text)">${Math.round(pct * 100)}%</text>
        </svg>
        <div>
          <h2 style="margin:0 0 3px;">Weekly Cardio Goal</h2>
          <div style="font-weight:800;font-size:1.06rem;color:var(--accent);">${mins} / ${goal} mins</div>
          <p class="hint-text" style="margin-top:2px;">${mins >= goal ? "Goal hit! Strong heart & BP support." : `${round1(goal - mins)} mins remaining this week.`}</p>
        </div>
      </div>
    `;
  }

  function updateCardioEstimates() {
    const strip = document.getElementById("cardio-est-strip");
    const dur = Number(document.getElementById("cardio-duration").value) || 0;
    const speed = Number(document.getElementById("cardio-speed").value) || 0;
    const steps = Number(document.getElementById("cardio-steps").value) || 0;
    const act = document.getElementById("cardio-activity").value;
    const wtKg = computeProfileStats().weightKg || 70;

    const parts = [];
    if (cardioMode === "steady") {
      if (dur > 0 && speed > 0) {
        const dist = round1((speed * dur) / 60);
        const paceMin = 60 / speed;
        const pm = Math.floor(paceMin);
        const ps = String(Math.round((paceMin - pm) * 60)).padStart(2, "0");
        parts.push(`Est. ${dist} km`);
        parts.push(`${pm}:${ps} /km`);
      } else if (steps > 0) {
        parts.push(`~${round1(steps * 0.00076)} km`);
      }
    }
    if (dur > 0) {
      let met = 4.0;
      if (cardioMode === "cycling") met = 9.5;
      else if (act === "Run" || speed >= 7.5) met = 8.5;
      else if (act === "Steady Cycling") met = 6.5;
      else if (speed >= 5.5) met = 4.6;
      const kcal = Math.round(met * wtKg * (dur / 60));
      parts.push(`~${kcal} kcal`);
    }

    strip.textContent = parts.join(" • ");
    strip.classList.toggle("hidden", parts.length === 0);
  }

  function setCardioMode(mode) {
    cardioMode = mode;
    document.getElementById("cardio-mode-steady").classList.toggle("active", mode === "steady");
    document.getElementById("cardio-mode-cycling").classList.toggle("active", mode === "cycling");
    document.getElementById("cardio-steady-fields").classList.toggle("hidden", mode !== "steady");
    document.getElementById("cardio-cycling-fields").classList.toggle("hidden", mode !== "cycling");
    if (mode === "cycling" && !editingCardioId) {
      const reps = Number(document.getElementById("cardio-reps").value) || 5;
      document.getElementById("cardio-duration").value = round1(reps * 1.5);
    }
    updateCardioEstimates();
  }

  function renderHRRBarHTML(peak, rec) {
    const p = Number(peak) || 0;
    const r = Number(rec) || 0;
    if (p <= 0 || r <= 0 || p < r) return "";
    const drop = p - r;
    const pct = Math.max(4, Math.min(97, Math.round((drop / 65) * 100)));
    return `
      <div class="gauge-wrap">
        <div class="gauge-head"><span>2-Min Recovery Drop</span><span style="color:var(--accent)">-${drop} bpm (${p} → ${r})</span></div>
        <div class="gauge-bar">
          <div class="gauge-seg" style="width:34%;background:var(--warn);"></div>
          <div class="gauge-seg" style="width:32%;background:var(--info);"></div>
          <div class="gauge-seg" style="width:34%;background:var(--accent);"></div>
          <div class="gauge-marker" style="left:${pct}%;"></div>
        </div>
        <div class="gauge-labels"><span>Slow (&lt;22)</span><span>Normal (22–42)</span><span>Strong (43+)</span></div>
      </div>
    `;
  }

  function renderLiveCardioPreview() {
    updateCardioEstimates();
    const peak = document.getElementById("cardio-peak-hr").value;
    const rec = document.getElementById("cardio-rec-hr").value;
    const hint = document.getElementById("cardio-hrr-hint");
    hint.textContent = (peak && rec && Number(peak) >= Number(rec))
      ? `Calculated 2-Min Drop: ${Number(peak) - Number(rec)} bpm (${peak} → ${rec} bpm)`
      : "Enter Peak HR and the HR reading 2 minutes after stopping.";

    const latest = getSortedCardioDesc()[0];
    const pVal = (peak || rec) ? peak : latest?.peakHR;
    const rVal = (peak || rec) ? rec : latest?.recHR;
    const alerts = (pVal || rVal) ? classifyCardioHR(pVal, rVal) : [];
    const barHtml = renderHRRBarHTML(pVal, rVal);

    const container = document.getElementById("cardio-live-feedback");
    if (!alerts.length && !barHtml) {
      container.innerHTML = `<p class="hint-text">Enter Peak HR and 2-Min Recovery HR to grade your heart rate recovery.</p>`;
      return;
    }
    container.innerHTML = barHtml + alerts.map((a) => `
      <div class="alert-box ${a.tier}">
        <div class="alert-title"><span>${escapeHtml(a.title)}</span><span class="pill pill-${a.tier}">${escapeHtml(a.badge)}</span></div>
        <p class="alert-desc">${escapeHtml(a.desc)}</p>
      </div>
    `).join("");
  }

  function renderCardioRecent() {
    const list = getSortedCardioDesc().slice(0, 10);
    const el = document.getElementById("cardio-recent-list");
    if (!list.length) { el.innerHTML = `<p class="hint-text">No cardio logged yet.</p>`; return; }
    el.innerHTML = list.map((c) => {
      const hrr = c.peakHR && c.recHR ? Number(c.peakHR) - Number(c.recHR) : null;
      const hrrBadge = hrr !== null ? `<span class="pill pill-${hrr >= 22 || c.peakHR < 115 ? "good" : "warn"}">Drop ${hrr} bpm</span>` : "";
      const title = c.mode === "cycling" ? `Indoor Cycling (${c.reps || 0} effort reps)` : (c.activity || "Steady Cardio");
      const meta = [c.duration ? `${c.duration} mins` : "", c.steps ? `${Number(c.steps).toLocaleString()} steps` : "", c.speed ? `${c.speed} km/h` : "", c.peakHR ? `Peak ${c.peakHR} bpm` : "", c.recHR ? `2m HR ${c.recHR} bpm` : ""].filter(Boolean);
      return `
        <div class="log-item">
          <div class="log-head"><div class="log-title">${escapeHtml(c.date)} — ${escapeHtml(title)}</div>${hrrBadge}</div>
          <div class="log-meta">${escapeHtml(meta.join(" • "))}</div>
          ${c.notes ? `<div class="log-meta">Note: ${escapeHtml(c.notes)}</div>` : ""}
          <div class="log-actions">
            <button type="button" class="chip-btn" data-edit-cardio="${c.id}">Edit</button>
            <button type="button" class="chip-btn danger-chip" data-del-cardio="${c.id}">Delete</button>
          </div>
        </div>
      `;
    }).join("");
  }

  function renderCardioTab() {
    if (!editingCardioId) document.getElementById("cardio-date").value = getLocalDateISO();
    renderCardioGoalRing();
    renderLiveCardioPreview();
    renderCardioRecent();
  }

  function saveCardio() {
    const date = document.getElementById("cardio-date").value || getLocalDateISO();
    const duration = document.getElementById("cardio-duration").value ? Number(document.getElementById("cardio-duration").value) : "";
    const activity = cardioMode === "cycling" ? "Indoor Cycling (HIIT)" : document.getElementById("cardio-activity").value;
    const steps = cardioMode === "steady" && document.getElementById("cardio-steps").value ? Number(document.getElementById("cardio-steps").value) : "";
    const speed = cardioMode === "steady" && document.getElementById("cardio-speed").value ? Number(document.getElementById("cardio-speed").value) : "";
    const reps = cardioMode === "cycling" && document.getElementById("cardio-reps").value ? Number(document.getElementById("cardio-reps").value) : "";
    const peakHR = document.getElementById("cardio-peak-hr").value ? Number(document.getElementById("cardio-peak-hr").value) : "";
    const recHR = document.getElementById("cardio-rec-hr").value ? Number(document.getElementById("cardio-rec-hr").value) : "";
    const notes = document.getElementById("cardio-notes").value.trim();

    if (!duration && !steps && !reps && !peakHR) { showToast("Enter duration, steps, reps, or heart rate."); return; }
    const entry = { id: editingCardioId || uid(), date, mode: cardioMode, activity, duration, steps, speed, reps, peakHR, recHR, notes, createdAt: Date.now() };

    if (editingCardioId) {
      const idx = state.cardio.findIndex((c) => c.id === editingCardioId);
      if (idx !== -1) state.cardio[idx] = { ...state.cardio[idx], ...entry };
      editingCardioId = null;
      document.getElementById("editing-cardio-badge").classList.add("hidden");
      document.getElementById("btn-cancel-edit-cardio").classList.add("hidden");
      document.getElementById("btn-save-cardio").textContent = "Save Cardio Log";
      showToast("Cardio log updated!");
    } else {
      state.cardio.push(entry);
      showToast("Cardio log saved!");
    }

    saveState();
    markDirty("trends", "export");
    checkBackupNudge();
    ["cardio-duration", "cardio-steps", "cardio-speed", "cardio-peak-hr", "cardio-rec-hr", "cardio-notes"].forEach((id) => { document.getElementById(id).value = ""; });
    if (cardioMode === "cycling") { document.getElementById("cardio-reps").value = "5"; document.getElementById("cardio-duration").value = "7.5"; }
    renderCardioTab();
  }

  // -------------------- TAB 3: VITALS --------------------
  function renderLiveVitalsPreview() {
    const sys = document.getElementById("vitals-sys").value;
    const dia = document.getElementById("vitals-dia").value;
    const pulse = document.getElementById("vitals-pulse").value;
    const weightVal = document.getElementById("vitals-weight").value;
    const weightUnit = document.getElementById("vitals-weight-unit").textContent;
    const waistCm = document.getElementById("vitals-waist").value;
    const date = document.getElementById("vitals-date").value || getLocalDateISO();

    const sample = (sys || dia || weightVal) ? { date, sys, dia, pulse, weightVal, weightUnit, waistCm } : getSortedVitalsDesc()[0];
    const container = document.getElementById("vitals-live-feedback");
    if (!sample) { container.innerHTML = `<p class="hint-text">Enter BP and/or Weight above to see gauges and 7-log averages.</p>`; return; }

    const gaugeHtml = sample.sys && sample.dia ? renderBPGaugeHTML(sample.sys, sample.dia) : "";
    const alerts = analyzeVitalsEntry(sample);
    const { bpAvg, weightAvg } = getVitalsAverages(7);

    if (bpAvg) {
      alerts.push({
        title: `BP Average (Last ${bpAvg.count}): ${bpAvg.sys}/${bpAvg.dia} mmHg`,
        badge: bpAvg.cls ? bpAvg.cls.label : "Average",
        tier: bpAvg.cls ? bpAvg.cls.tier : "info",
        desc: bpAvg.pulse ? `Average pulse: ${bpAvg.pulse} bpm across your last ${bpAvg.count} BP logs.` : `Average across your last ${bpAvg.count} BP logs.`
      });
    }
    if (weightAvg) {
      let desc = "Smooths daily water swings.";
      if (weightAvg.deltaPrev !== null) {
        desc = `${weightAvg.deltaPrev > 0 ? "+" : ""}${weightAvg.deltaPrev} ${weightAvg.unit} vs prev ${weightAvg.count} logs.`;
        const goalW = Number(state.profile.goalWeight) || 0;
        if (goalW > 0 && weightAvg.deltaPrev !== 0) {
          const diffToGoal = goalW - weightAvg.val;
          if ((diffToGoal < 0 && weightAvg.deltaPrev < 0) || (diffToGoal > 0 && weightAvg.deltaPrev > 0)) {
            const wks = Math.max(1, Math.round(Math.abs(diffToGoal / weightAvg.deltaPrev)));
            desc += ` At this pace: ~${wks} wks to ${goalW} ${weightAvg.unit} goal.`;
          }
        }
      }
      alerts.push({ title: `Weight Average (Last ${weightAvg.count}): ${weightAvg.val} ${weightAvg.unit}`, badge: `${weightAvg.count}-Log Avg`, tier: "info", desc });
    }

    container.innerHTML = gaugeHtml + alerts.map((a) => `
      <div class="alert-box ${a.tier}">
        <div class="alert-title"><span>${escapeHtml(a.title)}</span><span class="pill pill-${a.tier}">${escapeHtml(a.badge)}</span></div>
        <p class="alert-desc">${escapeHtml(a.desc)}</p>
      </div>
    `).join("");
  }

  function renderVitalsRecent() {
    const list = getSortedVitalsDesc().slice(0, 10);
    const el = document.getElementById("vitals-recent-list");
    if (!list.length) { el.innerHTML = `<p class="hint-text">No vitals logged yet.</p>`; return; }
    el.innerHTML = list.map((v) => {
      const bp = classifyBP(Number(v.sys), Number(v.dia));
      const bpBadge = bp ? `<span class="pill pill-${bp.tier}">${escapeHtml(bp.label)}</span>` : "";
      const meta = [v.sys && v.dia ? `${v.sys}/${v.dia} mmHg` : "", v.weightVal ? `${v.weightVal} ${v.weightUnit}` : "", v.pulse ? `HR ${v.pulse}` : "", v.waistCm ? `Waist ${v.waistCm} cm` : ""].filter(Boolean);
      return `
        <div class="log-item">
          <div class="log-head"><div class="log-title">${escapeHtml(v.date)} ${escapeHtml(v.time || "")}</div>${bpBadge}</div>
          <div class="log-meta">${escapeHtml(meta.join(" • "))}</div>
          ${v.notes ? `<div class="log-meta">Note: ${escapeHtml(v.notes)}</div>` : ""}
          <div class="log-actions">
            <button type="button" class="chip-btn" data-edit-vitals="${v.id}">Edit</button>
            <button type="button" class="chip-btn danger-chip" data-del-vitals="${v.id}">Delete</button>
          </div>
        </div>
      `;
    }).join("");
  }

  function renderVitalsTab() {
    if (!editingVitalsId) {
      document.getElementById("vitals-date").value = getLocalDateISO();
      document.getElementById("vitals-time").value = getLocalTimeHHMM();
      document.getElementById("vitals-weight-unit").textContent = state.settings.defaultWeightUnit;
    }
    document.getElementById("vitals-waist").placeholder = state.profile.waistCm ? `Last: ${state.profile.waistCm} cm` : "e.g. 84";
    renderLiveVitalsPreview();
    renderVitalsRecent();
  }

  function saveVitals() {
    const date = document.getElementById("vitals-date").value || getLocalDateISO();
    const time = document.getElementById("vitals-time").value || getLocalTimeHHMM();
    const sys = document.getElementById("vitals-sys").value ? Number(document.getElementById("vitals-sys").value) : "";
    const dia = document.getElementById("vitals-dia").value ? Number(document.getElementById("vitals-dia").value) : "";
    const pulse = document.getElementById("vitals-pulse").value ? Number(document.getElementById("vitals-pulse").value) : "";
    const weightVal = document.getElementById("vitals-weight").value ? Number(document.getElementById("vitals-weight").value) : "";
    const weightUnit = document.getElementById("vitals-weight-unit").textContent;
    const waistCm = document.getElementById("vitals-waist").value ? Number(document.getElementById("vitals-waist").value) : "";
    const notes = document.getElementById("vitals-notes").value.trim();

    if (!sys && !dia && !weightVal) { showToast("Please enter Blood Pressure or Weight."); return; }
    const entry = { id: editingVitalsId || uid(), date, time, sys, dia, pulse, weightVal, weightUnit, waistCm, notes };

    if (editingVitalsId) {
      const idx = state.vitals.findIndex((v) => v.id === editingVitalsId);
      if (idx !== -1) state.vitals[idx] = entry;
      editingVitalsId = null;
      document.getElementById("editing-vitals-badge").classList.add("hidden");
      document.getElementById("btn-cancel-edit-vitals").classList.add("hidden");
      document.getElementById("btn-save-vitals").textContent = "Save Daily Log";
      showToast("Vitals log updated!");
    } else {
      state.vitals.push(entry);
      showToast("Daily log saved & Profile synced!");
    }

    syncProfileFromVitals();
    saveState();
    markDirty("profile", "trends", "export");
    checkBackupNudge();
    ["vitals-sys", "vitals-dia", "vitals-pulse", "vitals-weight", "vitals-waist", "vitals-notes"].forEach((id) => { document.getElementById(id).value = ""; });
    renderVitalsTab();
  }

  // -------------------- TAB 4: SLEEP (24-HOUR CLOCK TIMELINE + DEBT METER) --------------------
  function autoComputeSleepHours() {
    const bed = document.getElementById("sleep-bedtime").value;
    const wake = document.getElementById("sleep-waketime").value;
    if (!bed || !wake) return;
    const [bh, bm] = bed.split(":").map(Number);
    const [wh, wm] = wake.split(":").map(Number);
    let mins = (wh * 60 + wm) - (bh * 60 + bm);
    if (mins <= 0) mins += 24 * 60;
    document.getElementById("sleep-hours").value = (mins / 60).toFixed(1);
  }

  function classifySleep(hours) {
    if (hours < 6) return { label: "Sleep Deficit (<6h)", tier: "danger" };
    if (hours < 7) return { label: "Borderline (6–6.9h)", tier: "warn" };
    if (hours <= 9.5) return { label: "Optimal Recovery (7–9.5h)", tier: "good" };
    return { label: "Extended Sleep (>9.5h)", tier: "info" };
  }

  function updateSleepQualityDesc(q) {
    document.getElementById("sleep-quality-desc").textContent = SLEEP_QUALITY_LABELS[q] || "";
  }

  function renderSleepTimeline(sorted) {
    const card = document.getElementById("sleep-timeline-card");
    const withTimes = sorted.filter((s) => s.bedtime && s.waketime).slice(0, 7);
    if (!withTimes.length) {
      card.innerHTML = `<h2>24-Hour Sleep Rhythm</h2><p class="hint-text">Enter Bedtime &amp; Wake Time when logging sleep to visualize your day/night shift schedule across the 24h clock.</p>`;
      return;
    }

    const toPct = (hhmm) => {
      const [h, m] = hhmm.split(":").map(Number);
      return ((h * 60 + m) / 1440) * 100;
    };

    const rows = withTimes.map((s) => {
      const start = toPct(s.bedtime);
      const end = toPct(s.waketime);
      let segs = "";
      if (end > start) {
        segs = `<div class="sleep-tl-seg" style="left:${start.toFixed(1)}%;width:${Math.max(2, end - start).toFixed(1)}%;"></div>`;
      } else {
        segs = `<div class="sleep-tl-seg" style="left:${start.toFixed(1)}%;width:${(100 - start).toFixed(1)}%;"></div>
                <div class="sleep-tl-seg" style="left:0%;width:${Math.max(2, end).toFixed(1)}%;"></div>`;
      }
      return `
        <div class="sleep-tl-row">
          <span class="sleep-tl-date">${escapeHtml(s.date.slice(5))}</span>
          <div class="sleep-tl-track">${segs}</div>
          <span class="sleep-tl-hrs">${s.hours}h</span>
        </div>
      `;
    }).join("");

    card.innerHTML = `
      <h2>24-Hour Sleep Rhythm</h2>
      <div class="sleep-tl-list">${rows}</div>
      <div class="sleep-tl-axis"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span></div>
    `;
  }

  function renderSleepTab() {
    if (!editingSleepId) document.getElementById("sleep-date").value = getLocalDateISO();
    updateSleepQualityDesc(sleepQualitySelection);

    const sorted = getSortedSleepDesc();
    const last7 = sorted.slice(0, 7);
    const totalHrs = round1(last7.reduce((s, x) => s + Number(x.hours), 0));
    const avg = last7.length ? round1(totalHrs / last7.length) : 0;
    const balance = round1(totalHrs - last7.length * 7);

    const sumCard = document.getElementById("sleep-summary-card");
    if (!last7.length) {
      sumCard.innerHTML = `<h2>Sleep Recovery Summary</h2><p class="hint-text">Log your sleep to see your 7-session average &amp; weekly sleep debt.</p>`;
    } else {
      const cls = classifySleep(avg);
      const balStr = balance >= 0 ? `+${balance} hrs surplus` : `${balance} hrs sleep debt`;
      sumCard.innerHTML = `
        <div class="alert-box ${cls.tier}">
          <div class="alert-title"><span>Average: ${avg} hrs / sleep</span><span class="pill pill-${cls.tier}">${escapeHtml(cls.label)}</span></div>
          <p class="alert-desc">Last ${last7.length} sleeps: ${totalHrs} hrs total (${balStr} vs 7h/sleep target).</p>
        </div>
      `;
    }

    renderSleepTimeline(sorted);

    const listEl = document.getElementById("sleep-recent-list");
    if (!sorted.length) { listEl.innerHTML = `<p class="hint-text">No sleep logs yet.</p>`; return; }
    listEl.innerHTML = sorted.slice(0, 10).map((s) => {
      const cls = classifySleep(Number(s.hours));
      const times = s.bedtime && s.waketime ? `(${s.bedtime} → ${s.waketime})` : "";
      return `
        <div class="log-item">
          <div class="log-head"><div class="log-title">${escapeHtml(s.date)} ${s.waketime ? escapeHtml(s.waketime) : ""} — ${s.hours} hrs</div><span class="pill pill-${cls.tier}">${escapeHtml(cls.label)}</span></div>
          <div class="log-meta">${escapeHtml(times)} ${s.quality ? `• Quality: ${s.quality}/5` : ""}</div>
          ${s.notes ? `<div class="log-meta">Note: ${escapeHtml(s.notes)}</div>` : ""}
          <div class="log-actions">
            <button type="button" class="chip-btn" data-edit-sleep="${s.id}">Edit</button>
            <button type="button" class="chip-btn danger-chip" data-del-sleep="${s.id}">Delete</button>
          </div>
        </div>
      `;
    }).join("");
  }

  function saveSleep() {
    const date = document.getElementById("sleep-date").value || getLocalDateISO();
    const bedtime = document.getElementById("sleep-bedtime").value;
    const waketime = document.getElementById("sleep-waketime").value;
    const hours = Number(document.getElementById("sleep-hours").value);
    const notes = document.getElementById("sleep-notes").value.trim();

    if (!hours || hours <= 0 || hours > 24) { showToast("Enter valid hours slept (0.5–24)."); return; }
    const entry = { id: editingSleepId || uid(), date, bedtime, waketime, hours: round1(hours), quality: sleepQualitySelection, notes };

    if (editingSleepId) {
      const idx = state.sleep.findIndex((s) => s.id === editingSleepId);
      if (idx !== -1) state.sleep[idx] = entry;
      editingSleepId = null;
      document.getElementById("editing-sleep-badge").classList.add("hidden");
      document.getElementById("btn-cancel-edit-sleep").classList.add("hidden");
      document.getElementById("btn-save-sleep").textContent = "Save Sleep Log";
      showToast("Sleep log updated!");
    } else {
      state.sleep.push(entry);
      showToast("Sleep log saved!");
    }

    saveState();
    markDirty("vitals", "trends", "export");
    checkBackupNudge();
    document.getElementById("sleep-hours").value = "";
    document.getElementById("sleep-notes").value = "";
    renderSleepTab();
  }

  // -------------------- TAB 5: PROFILE (BMI GAUGE + LEAN/FAT BAR) --------------------
  function updateHeightImperialHint() {
    const cm = Number(document.getElementById("prof-height").value);
    const hint = document.getElementById("prof-height-imperial");
    if (!cm) { hint.textContent = ""; return; }
    const totalInches = cm / 2.54;
    hint.textContent = `≈ ${Math.floor(totalInches / 12)}' ${Math.round(totalInches % 12)}" (${(cm / 100).toFixed(2)} m)`;
  }

  function renderProfileMetrics() {
    const stats = computeProfileStats();
    const body = classifyBodyStatus(stats);
    const isMale = state.profile.sex !== "female";

    let bmiContext = "Enter height & weight";
    if (stats.bmi > 0) {
      const g = stats.bmi < 18.5 ? "Underweight" : stats.bmi < 25 ? "Normal" : stats.bmi < 30 ? "Overweight" : "Obese";
      const a = stats.bmi < 18.5 ? "Underweight" : stats.bmi < 23 ? "Normal" : stats.bmi < 25 ? "At-Risk (23–24.9)" : "Obese I+";
      bmiContext = `Global: ${g} • PH/Asian: ${a}`;
    }

    let wtRangeSub = `Asian optimal (18.5–22.9): ${stats.healthyMinKg}–${stats.asianMaxKg} kg`;
    if (stats.weightKg > 0 && stats.asianMaxKg > 0) {
      const diffAsian = round1(stats.weightKg - stats.asianMaxKg);
      wtRangeSub += diffAsian > 0 ? ` • Now: ${stats.weightKg} kg (+${diffAsian} kg)` : ` • Now: ${stats.weightKg} kg (In range)`;
    }

    const goalMap = { cut: "Fat Loss", recomp: "Body Recomp", maintain: "Maintain", bulk: "Lean Bulk" };
    const summaryBanner = body ? `
      <div class="alert-box ${body.tier}" style="grid-column: 1 / -1;">
        <div class="alert-title"><span>${stats.weightKg} kg (${stats.weightLbs} lbs)</span><span class="pill pill-${body.tier}">${escapeHtml(body.label)}</span></div>
        <p class="alert-desc">${escapeHtml(body.note)}</p>
      </div>
    ` : "";

    const compBar = stats.bodyFatPct !== null ? `
      <div class="gauge-wrap" style="grid-column: 1 / -1;">
        <div class="gauge-head">
          <span>Lean Mass: ${stats.leanMassKg} kg (${round1(100 - stats.bodyFatPct)}%)</span>
          <span style="color:var(--warn)">Fat: ${stats.fatMassKg} kg (${stats.bodyFatPct}%)</span>
        </div>
        <div class="comp-bar">
          <div class="comp-lean" style="width:${(100 - stats.bodyFatPct).toFixed(1)}%;"></div>
          <div class="comp-fat" style="width:${stats.bodyFatPct.toFixed(1)}%;"></div>
        </div>
      </div>
    ` : "";

    document.getElementById("profile-metrics-grid").innerHTML = `
      ${summaryBanner}
      ${renderBMIGaugeHTML(stats.bmi)}
      ${compBar}
      <div class="metric-tile"><div class="metric-label">BMI</div><div class="metric-val">${stats.bmi || "—"}</div><div class="metric-sub">${bmiContext}</div></div>
      <div class="metric-tile"><div class="metric-label">Healthy Weight (kg)</div><div class="metric-val">${stats.healthyMinKg}–${stats.healthyMaxKg} kg</div><div class="metric-sub">${escapeHtml(wtRangeSub)}</div></div>
      <div class="metric-tile"><div class="metric-label">Body Composition</div><div class="metric-val">${stats.bodyFatPct !== null ? `${stats.bodyFatPct}% BF` : (stats.whtr ? `WHtR ${stats.whtr}` : "—")}</div><div class="metric-sub">${stats.whtr ? `WHtR: ${stats.whtr} (target &lt;0.50)` : `Ideal waist: &lt;${stats.idealWaistCm} cm (&lt;${isMale ? 90 : 80} Asian)`}</div></div>
      <div class="metric-tile"><div class="metric-label">Daily Calories (${goalMap[state.profile.goal] || "Target"})</div><div class="metric-val">${stats.targetCal} kcal</div><div class="metric-sub">Maintenance (TDEE): ${stats.tdee} kcal/day</div></div>
      <div class="metric-tile" style="grid-column: 1 / -1;"><div class="metric-label">Daily Lifting Essentials</div><div class="metric-val">Protein: ~${stats.proteinG}g/day &nbsp;•&nbsp; Water: ${stats.waterL} L/day</div><div class="metric-sub">Est. Max HR: ~${stats.estMaxHR} bpm${state.profile.goalWeight ? ` • Goal Weight: ${state.profile.goalWeight} ${state.settings.defaultWeightUnit}` : ""}</div></div>
    `;
  }

  function renderProfileTab() {
    const p = state.profile;
    document.getElementById("prof-name").value = p.name || "";
    document.getElementById("prof-age").value = p.age || "";
    document.getElementById("prof-sex").value = p.sex || "male";
    document.getElementById("prof-height").value = p.heightCm || "";
    document.getElementById("prof-weight").value = p.weightVal || "";
    document.getElementById("prof-weight-unit").textContent = p.weightUnit || "lbs";
    document.getElementById("prof-pref-unit").value = state.settings.defaultWeightUnit || "lbs";
    document.getElementById("prof-goal-weight").value = p.goalWeight || "";
    document.getElementById("prof-waist").value = p.waistCm || "";
    document.getElementById("prof-neck").value = p.neckCm || "";
    document.getElementById("prof-hip").value = p.hipCm || "";
    document.getElementById("prof-activity").value = String(p.activity || 1.55);
    document.getElementById("prof-goal").value = p.goal || "recomp";
    document.getElementById("prof-city").value = p.city || "Cebu City";
    document.getElementById("prof-rain-fx").value = p.rainFxMode || "auto";
    document.getElementById("prof-hip-wrap").classList.toggle("hidden", p.sex !== "female");

    const wc = state.settings.weatherCache;
    document.getElementById("prof-weather-status").textContent = p.rainFxMode === "off"
      ? "Rain animation turned off."
      : p.rainFxMode === "preview"
        ? "Preview mode active (always raining)."
        : wc
          ? `${p.cityLabel || p.city || "Cebu City"} • ${wc.intensity === "none" ? "No rain right now" : `Raining (${wc.intensity}${wc.isStorm ? ", storm" : ""})`}`
          : `${p.cityLabel || "Cebu City, Philippines"} • Checking weather...`;

    const goalNames = { cut: "Cut", recomp: "Recomp", maintain: "Maintain", bulk: "Bulk" };
    document.getElementById("profile-summary-line").textContent = `Age ${p.age} • ${p.heightCm} cm • ${p.weightVal} ${p.weightUnit} • ${goalNames[p.goal] || p.goal}`;
    document.getElementById("prof-weight-sync-note").textContent = p.weightSyncedDate ? `Synced from latest Vitals log (${p.weightSyncedDate}).` : "Auto-updates whenever you log weight in Vitals.";
    document.getElementById("header-greeting").textContent = p.name ? `${p.name}'s Gym & Health Log` : "Personal Gym & Health Log";
    document.getElementById("profile-form-body").classList.toggle("hidden", !profileFormOpen);
    document.getElementById("btn-toggle-profile-form").textContent = profileFormOpen ? "Done" : "Edit Info";

    updateHeightImperialHint();
    renderProfileMetrics();
  }

  async function saveProfile() {
    const p = state.profile;
    p.name = document.getElementById("prof-name").value.trim();
    p.age = Number(document.getElementById("prof-age").value) || 26;
    p.sex = document.getElementById("prof-sex").value;
    p.heightCm = Number(document.getElementById("prof-height").value) || 172;
    p.weightVal = Number(document.getElementById("prof-weight").value) || p.weightVal;
    p.weightUnit = document.getElementById("prof-weight-unit").textContent;
    p.goalWeight = document.getElementById("prof-goal-weight").value ? Number(document.getElementById("prof-goal-weight").value) : "";
    p.waistCm = document.getElementById("prof-waist").value ? Number(document.getElementById("prof-waist").value) : "";
    p.neckCm = document.getElementById("prof-neck").value ? Number(document.getElementById("prof-neck").value) : "";
    p.hipCm = document.getElementById("prof-hip").value ? Number(document.getElementById("prof-hip").value) : "";
    p.activity = Number(document.getElementById("prof-activity").value) || 1.55;
    p.goal = document.getElementById("prof-goal").value;
    state.settings.defaultWeightUnit = document.getElementById("prof-pref-unit").value;

    const newCity = document.getElementById("prof-city").value.trim() || "Cebu City";
    const cityChanged = newCity.toLowerCase() !== (p.city || "Cebu City").toLowerCase();
    p.city = newCity;
    p.rainFxMode = document.getElementById("prof-rain-fx").value || "auto";

    if (cityChanged) {
      try {
        const geo = await geocodeCity(newCity);
        if (geo) { p.cityLat = geo.lat; p.cityLon = geo.lon; p.cityLabel = geo.label; }
        else showToast(`Could not find "${newCity}" — kept previous location.`);
      } catch { showToast("Offline — city lookup skipped."); }
    }

    profileFormOpen = false;
    rebuildWorkoutCaches();
    saveState();
    markDirty("vitals", "cardio", "trends");
    renderProfileTab();
    refreshWeather(true);
    showToast("Profile & targets updated!");
  }

  // -------------------- TAB 6: READINESS RING, HEATMAP & TABBED SPLINE CHARTS --------------------
  function renderReadinessCard(workouts7dCount, cardioMins7d, bpAvg, sleepAvg) {
    // Sleep (40 pts)
    let sleepPts = 28;
    let sleepLbl = "Sleep: —";
    if (sleepAvg !== null) {
      sleepPts = sleepAvg >= 7.2 ? 40 : sleepAvg >= 6.5 ? 32 : sleepAvg >= 5.8 ? 22 : 12;
      sleepLbl = `Sleep ${sleepAvg}h`;
    }
    // BP (30 pts)
    let bpPts = 24;
    let bpLbl = "BP: —";
    if (bpAvg && bpAvg.cls) {
      bpPts = bpAvg.cls.tier === "good" ? 30 : bpAvg.cls.tier === "warn" ? 20 : 10;
      bpLbl = `BP ${bpAvg.sys}/${bpAvg.dia}`;
    }
    // Activity Balance (30 pts)
    const gymPts = Math.min(18, workouts7dCount * 6);
    const cardPts = Math.min(12, Math.round((cardioMins7d / 150) * 12));
    const actPts = Math.max(8, gymPts + cardPts);

    const score = Math.min(100, sleepPts + bpPts + actPts);
    const tier = score >= 80 ? "good" : score >= 60 ? "info" : "warn";
    const headline = score >= 80 ? "Prime Readiness — Push Heavy" : score >= 60 ? "Solid — Normal Training Day" : "Recovery Focus — Prioritize Sleep";
    const r = 30;
    const circ = 2 * Math.PI * r;
    const offset = circ * (1 - score / 100);
    const strokeCol = tier === "good" ? "#22d3a6" : tier === "info" ? "#38bdf8" : "#fbbf24";

    document.getElementById("trends-readiness-card").innerHTML = `
      <div class="readiness-row">
        <svg class="ring-svg" viewBox="0 0 78 78">
          <circle cx="39" cy="39" r="${r}" fill="none" stroke="var(--surface-3)" stroke-width="7.5" />
          <circle class="ring-progress-circle" cx="39" cy="39" r="${r}" fill="none" stroke="${strokeCol}" stroke-width="7.5" stroke-linecap="round"
            stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}" transform="rotate(-90 39 39)" />
          <text x="39" y="43" text-anchor="middle" font-size="16" font-weight="800" fill="var(--text)">${score}</text>
        </svg>
        <div class="flex-1">
          <h2 style="margin:0 0 2px;">Daily Readiness Score</h2>
          <div style="font-size:0.84rem;font-weight:700;color:${strokeCol};">${headline}</div>
          <div class="readiness-pills">
            <span class="pill pill-info">${escapeHtml(sleepLbl)}</span>
            <span class="pill pill-${bpAvg?.cls ? bpAvg.cls.tier : "info"}">${escapeHtml(bpLbl)}</span>
            <span class="pill pill-good">${workouts7dCount} gym • ${cardioMins7d}m</span>
          </div>
        </div>
      </div>
    `;
  }

  function renderConsistencyHeatmap() {
    const gymMap = {};
    state.workouts.forEach((w) => {
      gymMap[w.date] = gymMap[w.date] || [];
      gymMap[w.date].push(w.title || `${w.exercises.length} ex`);
    });
    const cardioMap = {};
    state.cardio.forEach((c) => {
      cardioMap[c.date] = cardioMap[c.date] || [];
      cardioMap[c.date].push(c.mode === "cycling" ? `HIIT Bike (${c.reps} reps)` : `${c.activity} (${c.duration || 0}m)`);
    });

    const today = new Date();
    const todayISO = getLocalDateISO(today);
    const start = new Date(today);
    start.setDate(start.getDate() - 77 - start.getDay());

    const cells = [];
    let activeDays = 0;
    const cur = new Date(start);
    while (cur <= today) {
      const iso = getLocalDateISO(cur);
      const hasG = Boolean(gymMap[iso]);
      const hasC = Boolean(cardioMap[iso]);
      if (hasG || hasC) activeDays += 1;
      const cls = hasG && hasC ? "hm-both" : hasG ? "hm-gym" : hasC ? "hm-cardio" : "";
      const todayCls = iso === todayISO ? "hm-today" : "";
      const parts = [];
      if (hasG) parts.push(`Gym: ${gymMap[iso].join(", ")}`);
      if (hasC) parts.push(`Cardio: ${cardioMap[iso].join(", ")}`);
      const tip = parts.length ? `${iso} — ${parts.join(" • ")}` : `${iso} — Rest / No gym or cardio logged`;
      cells.push(`<button type="button" class="hm-cell ${cls} ${todayCls}" data-hm-tip="${escapeHtml(tip)}" aria-label="${escapeHtml(tip)}"></button>`);
      cur.setDate(cur.getDate() + 1);
    }

    document.getElementById("trends-heatmap-streak").textContent = `${activeDays} active days (12 wks)`;
    document.getElementById("trends-heatmap-grid").innerHTML = cells.join("");
  }

  function buildSmoothSplinePath(pts, minYBound, maxYBound) {
    if (pts.length < 2) return "";
    let d = `M ${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(pts.length - 1, i + 2)];
      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = Math.max(minYBound, Math.min(maxYBound, p1.y + (p2.y - p0.y) / 6));
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = Math.max(minYBound, Math.min(maxYBound, p2.y - (p3.y - p1.y) / 6));
      d += ` C ${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
    }
    return d;
  }

  function renderLineChartSVG(containerId, seriesList, options = {}) {
    const el = document.getElementById(containerId);
    const allPts = seriesList.flatMap((s) => s.points);
    if (!allPts.length) { el.innerHTML = `<p class="hint-text">Not enough data in this range yet.</p>`; return; }

    const W = 360, H = 185, padL = 36, padR = 14, padT = 16, padB = 26;
    const plotW = W - padL - padR, plotH = H - padT - padB, bottomY = padT + plotH;

    const ys = allPts.map((p) => p.y);
    if (options.refLine !== undefined) ys.push(options.refLine);
    let minY = Math.min(...ys), maxY = Math.max(...ys);
    if (minY === maxY) { minY -= 5; maxY += 5; }
    const padRange = (maxY - minY) * 0.14;
    minY = Math.floor(minY - padRange);
    maxY = Math.ceil(maxY + padRange);

    const maxCount = Math.max(...seriesList.map((s) => s.points.length));
    const mapX = (i, len) => (len <= 1 ? padL + plotW / 2 : padL + (i / (len - 1)) * plotW);
    const mapY = (y) => padT + plotH - ((y - minY) / (maxY - minY)) * plotH;

    let gridSvg = "";
    for (let g = 0; g <= 3; g++) {
      const val = Math.round(minY + ((maxY - minY) * g) / 3);
      const gy = mapY(val);
      gridSvg += `<line x1="${padL}" y1="${gy}" x2="${W - padR}" y2="${gy}" stroke="var(--border)" stroke-dasharray="3,3" stroke-width="1" />`;
      gridSvg += `<text x="${padL - 5}" y="${gy + 3}" text-anchor="end" font-size="9" fill="var(--muted)">${val}</text>`;
    }

    let refSvg = "";
    if (options.refLine !== undefined) {
      const ry = mapY(options.refLine);
      refSvg = `<line x1="${padL}" y1="${ry}" x2="${W - padR}" y2="${ry}" stroke="var(--warn)" stroke-dasharray="4,3" stroke-width="1.2" />`;
    }

    const defsSvg = seriesList.map((s, i) => `
      <linearGradient id="grad-${containerId}-${i}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${s.color}" stop-opacity="0.32"/><stop offset="100%" stop-color="${s.color}" stop-opacity="0"/>
      </linearGradient>
    `).join("");

    const linesSvg = seriesList.map((s, sIdx) => {
      if (!s.points.length) return "";
      const pts = s.points.map((p, i) => ({ x: mapX(i, s.points.length), y: mapY(p.y), p }));
      let areaSvg = "", curveSvg = "";
      if (pts.length > 1) {
        const linePath = buildSmoothSplinePath(pts, padT, bottomY);
        areaSvg = `<path d="${linePath} L ${pts[pts.length - 1].x.toFixed(1)},${bottomY} L ${pts[0].x.toFixed(1)},${bottomY} Z" fill="url(#grad-${containerId}-${sIdx})" />`;
        curveSvg = `<path d="${linePath}" fill="none" stroke="${s.color}" stroke-width="2.5" stroke-linecap="round" />`;
      }
      const showDots = pts.length <= 36;
      const dotsSvg = pts.map((pt) => {
        const tip = pt.p.tip || `${s.name}: ${pt.p.y} (${pt.p.label})`;
        return `${showDots ? `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="3.6" fill="${s.color}"></circle>` : ""}<circle class="chart-hit" cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="14" fill="transparent" data-chart="${escapeHtml(containerId)}" data-cx="${pt.x.toFixed(1)}" data-cy="${pt.y.toFixed(1)}" data-tip="${escapeHtml(tip)}"></circle>`;
      }).join("");
      return areaSvg + curveSvg + dotsSvg;
    }).join("");

    const firstSeries = seriesList.find((s) => s.points.length) || { points: [] };
    const xFirst = firstSeries.points[0]?.label || "";
    const xLast = firstSeries.points[firstSeries.points.length - 1]?.label || "";
    const xLabels = maxCount > 1
      ? `<text x="${padL}" y="${H - 6}" font-size="9" fill="var(--muted)">${escapeHtml(xFirst)}</text><text x="${W - padR}" y="${H - 6}" text-anchor="end" font-size="9" fill="var(--muted)">${escapeHtml(xLast)}</text>`
      : `<text x="${padL + plotW / 2}" y="${H - 6}" text-anchor="middle" font-size="9" fill="var(--muted)">${escapeHtml(xFirst)}</text>`;

    const legend = seriesList.map((s) => `<span><span class="legend-dot" style="background:${s.color}"></span>${escapeHtml(s.name)}</span>`).join("");
    const lastPt = firstSeries.points[firstSeries.points.length - 1];
    const defaultReadout = lastPt ? (lastPt.tip || `${firstSeries.name}: ${lastPt.y}`) : "Tap any point";

    el.innerHTML = `
      <div class="chart-readout" id="readout-${escapeHtml(containerId)}">${escapeHtml(defaultReadout)}</div>
      <svg class="chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
        <defs>${defsSvg}</defs>${gridSvg}${refSvg}${linesSvg}
        <circle id="hl-${escapeHtml(containerId)}" cx="-20" cy="-20" r="6.5" fill="none" stroke="var(--text)" stroke-width="2" class="hidden"></circle>
        ${xLabels}
      </svg>
      <div class="chart-legend">${legend}</div>
    `;
  }

  function applyChartRange(items) {
    if (activeChartRange === "all") return items;
    if (activeChartRange === "30d") {
      const cut = getLocalDateISO(new Date(Date.now() - 29 * 86400000));
      return items.filter((item) => (item.rawDate || "") >= cut);
    }
    return items.slice(-20);
  }

  function renderActiveTrendChart() {
    document.getElementById("strength-select-wrap").classList.toggle("hidden", activeChartTab !== "strength");
    const prefUnit = state.settings.defaultWeightUnit || "lbs";

    if (activeChartTab === "strength") {
      const exName = document.getElementById("strength-chart-select").value || "Incline Bench Press";
      const target = exName.toLowerCase();
      const ptsW = [], ptsRM = [];
      [...state.workouts].sort((a, b) => a.date.localeCompare(b.date)).forEach((w) => {
        const m = (w.exercises || []).find((e) => e.name.toLowerCase() === target);
        if (m && Number(m.weight) > 0) {
          const wt = round1(prefUnit === "lbs" ? toLbs(Number(m.weight), m.unit || "lbs") : toKg(Number(m.weight), m.unit || "lbs"));
          const rm = round1(estimate1RM(wt, parseReps(m.reps, m.sets).maxReps || 1));
          ptsW.push({ rawDate: w.date, label: w.date.slice(5), y: wt, tip: `${w.date}: ${wt} ${prefUnit} (${m.sets}×${m.reps})` });
          ptsRM.push({ rawDate: w.date, label: w.date.slice(5), y: rm, tip: `${w.date}: Est. 1RM ${rm} ${prefUnit}` });
        }
      });
      renderLineChartSVG("trends-main-chart", [
        { name: `Working Weight (${prefUnit})`, color: "#22d3a6", points: applyChartRange(ptsW) },
        { name: `Est. 1RM (${prefUnit})`, color: "#38bdf8", points: applyChartRange(ptsRM) }
      ]);
      return;
    }

    if (activeChartTab === "weight") {
      const pts = [...state.vitals]
        .filter((v) => Number(v.weightVal) > 0)
        .sort((a, b) => `${a.date}T${a.time || ""}`.localeCompare(`${b.date}T${b.time || ""}`))
        .map((v) => {
          const y = round1(prefUnit === "lbs" ? toLbs(Number(v.weightVal), v.weightUnit || "lbs") : toKg(Number(v.weightVal), v.weightUnit || "lbs"));
          return { rawDate: v.date, label: v.date.slice(5), y, tip: `${v.date}: ${y} ${prefUnit}` };
        });
      const goalW = Number(state.profile.goalWeight) || undefined;
      renderLineChartSVG("trends-main-chart", [{ name: `Weight (${prefUnit})`, color: "#22d3a6", points: applyChartRange(pts) }], { refLine: goalW });
      return;
    }

    if (activeChartTab === "bp") {
      const bpEntries = [...state.vitals]
        .filter((v) => Number(v.sys) > 0 && Number(v.dia) > 0)
        .sort((a, b) => `${a.date}T${a.time || ""}`.localeCompare(`${b.date}T${b.time || ""}`));
      renderLineChartSVG("trends-main-chart", [
        { name: "Systolic", color: "#f87171", points: applyChartRange(bpEntries.map((v) => ({ rawDate: v.date, label: v.date.slice(5), y: Number(v.sys), tip: `${v.date} ${v.time || ""}: ${v.sys}/${v.dia} mmHg` }))) },
        { name: "Diastolic", color: "#38bdf8", points: applyChartRange(bpEntries.map((v) => ({ rawDate: v.date, label: v.date.slice(5), y: Number(v.dia), tip: `${v.date} ${v.time || ""}: ${v.sys}/${v.dia} mmHg` }))) }
      ], { refLine: 120 });
      return;
    }

    if (activeChartTab === "cardio") {
      const pts = [...state.cardio]
        .filter((c) => Number(c.peakHR) > 0 && Number(c.recHR) > 0 && Number(c.peakHR) >= Number(c.recHR))
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((c) => {
          const drop = Number(c.peakHR) - Number(c.recHR);
          return { rawDate: c.date, label: c.date.slice(5), y: drop, tip: `${c.date}: ${drop} bpm drop (${c.peakHR}→${c.recHR})` };
        });
      renderLineChartSVG("trends-main-chart", [{ name: "2-Min HR Drop (bpm)", color: "#22d3a6", points: applyChartRange(pts) }], { refLine: 22 });
      return;
    }

    const sleepPts = [...state.sleep]
      .sort((a, b) => `${a.date}T${a.waketime || "00:00"}`.localeCompare(`${b.date}T${b.waketime || "00:00"}`))
      .map((s) => ({ rawDate: s.date, label: s.date.slice(5), y: Number(s.hours), tip: `${s.date} ${s.waketime || ""}: ${s.hours} hrs (Q ${s.quality || "-"}/5)` }));
    renderLineChartSVG("trends-main-chart", [{ name: "Hours Slept", color: "#818cf8", points: applyChartRange(sleepPts) }], { refLine: 7 });
  }

  function renderTrends() {
    try {
      const now = Date.now();
      const weekAgoISO = getLocalDateISO(new Date(now - 6 * 86400000));
      const monthAgoISO = getLocalDateISO(new Date(now - 29 * 86400000));
      const prefUnit = state.settings.defaultWeightUnit || "lbs";

      const workouts7d = state.workouts.filter((w) => w.date >= weekAgoISO);
      const cardio7d = state.cardio.filter((c) => c.date >= weekAgoISO);
      const cardioMins7d = round1(cardio7d.reduce((s, c) => s + (Number(c.duration) || 0), 0));
      const cyclingReps7d = cardio7d.reduce((s, c) => s + (Number(c.reps) || 0), 0);

      const sleep7 = getSortedSleepDesc().slice(0, 7);
      const sleepAvg = sleep7.length ? round1(sleep7.reduce((s, x) => s + Number(x.hours), 0) / sleep7.length) : null;
      const { bpAvg, weightAvg } = getVitalsAverages(7);

      renderReadinessCard(workouts7d.length, cardioMins7d, bpAvg, sleepAvg);

      const wtDelta = weightAvg && weightAvg.deltaPrev !== null
        ? `${weightAvg.deltaPrev > 0 ? "+" : ""}${weightAvg.deltaPrev} ${weightAvg.unit} vs prev ${weightAvg.count}`
        : "Smooths daily water swings";

      document.getElementById("trends-snapshot").innerHTML = `
        <div class="metric-tile"><div class="metric-label">Gym (Last 7 Days)</div><div class="metric-val">${workouts7d.length} sessions</div><div class="metric-sub">Total logged: ${state.workouts.length}</div></div>
        <div class="metric-tile"><div class="metric-label">Cardio (Last 7 Days)</div><div class="metric-val">${cardioMins7d} mins</div><div class="metric-sub">${cyclingReps7d ? `${cyclingReps7d} HIIT bike reps • ` : ""}Goal: 150 min/wk</div></div>
        <div class="metric-tile"><div class="metric-label">Weight Avg (Last ${weightAvg ? weightAvg.count : 0})</div><div class="metric-val">${weightAvg ? `${weightAvg.val} ${weightAvg.unit}` : "—"}</div><div class="metric-sub">${escapeHtml(wtDelta)}</div></div>
        <div class="metric-tile"><div class="metric-label">BP Avg (Last ${bpAvg ? bpAvg.count : 0})</div><div class="metric-val">${bpAvg ? `${bpAvg.sys}/${bpAvg.dia}` : "—"}</div><div class="metric-sub">${bpAvg?.cls ? escapeHtml(bpAvg.cls.label) : "No BP logged"}</div></div>
      `;

      renderConsistencyHeatmap();

      const allExNames = new Set(DEFAULT_EXERCISES);
      state.workouts.forEach((w) => (w.exercises || []).forEach((e) => allExNames.add(e.name)));
      const sel = document.getElementById("strength-chart-select");
      const prevSel = sel.value || "Incline Bench Press";
      sel.innerHTML = [...allExNames].map((n) => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join("");
      if ([...allExNames].includes(prevSel)) sel.value = prevSel;
      renderActiveTrendChart();

      // 30-Day Progress Digest
      const w30 = state.workouts.filter((w) => w.date >= monthAgoISO);
      const c30 = state.cardio.filter((c) => c.date >= monthAgoISO);
      const c30Mins = round1(c30.reduce((s, c) => s + (Number(c.duration) || 0), 0));
      const wt30 = state.vitals.filter((v) => v.date >= monthAgoISO && Number(v.weightVal) > 0).sort((a, b) => `${a.date}T${a.time || ""}`.localeCompare(`${b.date}T${b.time || ""}`));
      let wt30DiffStr = "Need ≥2 logs";
      if (wt30.length >= 2) {
        const firstW = prefUnit === "lbs" ? toLbs(Number(wt30[0].weightVal), wt30[0].weightUnit) : toKg(Number(wt30[0].weightVal), wt30[0].weightUnit);
        const lastW = prefUnit === "lbs" ? toLbs(Number(wt30[wt30.length - 1].weightVal), wt30[wt30.length - 1].weightUnit) : toKg(Number(wt30[wt30.length - 1].weightVal), wt30[wt30.length - 1].weightUnit);
        const diff = round1(lastW - firstW);
        wt30DiffStr = `${diff > 0 ? "+" : ""}${diff} ${prefUnit}`;
      }
      const bp30 = state.vitals.filter((v) => v.date >= monthAgoISO && Number(v.sys) > 0 && Number(v.dia) > 0);
      const bp30Str = bp30.length ? `${Math.round(bp30.reduce((s, v) => s + Number(v.sys), 0) / bp30.length)}/${Math.round(bp30.reduce((s, v) => s + Number(v.dia), 0) / bp30.length)}` : "—";

      document.getElementById("trends-30d-card").innerHTML = `
        <div class="metric-tile"><div class="metric-label">30d Training</div><div class="metric-val">${w30.length} gym • ${c30Mins}m</div><div class="metric-sub">${c30.length} cardio sessions</div></div>
        <div class="metric-tile"><div class="metric-label">30d Weight &amp; BP</div><div class="metric-val">${escapeHtml(wt30DiffStr)}</div><div class="metric-sub">30d Avg BP: ${bp30Str}</div></div>
      `;

      // Weekly Working Sets (6-Muscle Grid)
      const muscleSets = { Chest: 0, Back: 0, Shoulders: 0, Arms: 0, Legs: 0, Core: 0, Other: 0 };
      workouts7d.forEach((w) => (w.exercises || []).forEach((ex) => {
        const grp = ex.muscle || getMuscleGroup(ex.name);
        muscleSets[grp] = (muscleSets[grp] || 0) + (Number(ex.sets) || 0);
      }));
      const volKeys = ["Chest", "Back", "Shoulders", "Arms", "Legs", "Core"];
      if (muscleSets.Other > 0) volKeys.push("Other");
      document.getElementById("trends-volume").innerHTML = volKeys.map((k) => `<div class="vol-tile"><div class="vol-muscle">${k}</div><div class="vol-sets">${muscleSets[k]} sets</div></div>`).join("");

      // PR Wall (from O(1) cachedPRMap!)
      const prs = [...cachedPRMap.values()].sort((a, b) => a.name.localeCompare(b.name));
      const prEl = document.getElementById("trends-pr-wall");
      prEl.innerHTML = prs.length ? prs.map((pr) => `
        <div class="pr-row">
          <div><div class="pr-name">${escapeHtml(pr.name)}</div><div class="pr-meta">${escapeHtml(pr.muscle)} • Best: ${pr.bestWeightDate}</div></div>
          <div class="pr-val">${pr.bestWeight} ${pr.unit}<div class="pr-meta">1RM: ${pr.best1RM} ${pr.unit}</div></div>
        </div>
      `).join("") : `<p class="hint-text">Save a workout with weights to unlock your Personal Records wall.</p>`;
    } catch (err) {
      document.getElementById("trends-snapshot").innerHTML = `<div class="alert-box danger" style="grid-column:1/-1;"><div class="alert-title"><span>Trends Error</span></div><p class="alert-desc">${escapeHtml(err.message || String(err))}</p></div>`;
    }
  }

  // -------------------- TAB 7: LIFETIME STATS, SEARCHABLE HISTORY & 6-SHEET EXCEL --------------------
  function renderLifetimeStats() {
    const prefUnit = state.settings.defaultWeightUnit || "lbs";
    let totalVol = 0;
    state.workouts.forEach((w) => (w.exercises || []).forEach((ex) => {
      const wt = Number(ex.weight) || 0;
      if (wt > 0) {
        const norm = prefUnit === "lbs" ? toLbs(wt, ex.unit || "lbs") : toKg(wt, ex.unit || "lbs");
        totalVol += norm * parseReps(ex.reps, ex.sets).totalReps;
      }
    }));
    const volStr = totalVol >= 10000
      ? `${(totalVol / (prefUnit === "lbs" ? 2000 : 1000)).toFixed(1)} ${prefUnit === "lbs" ? "tons" : "t"}`
      : `${Math.round(totalVol).toLocaleString()} ${prefUnit}`;
    const cardioHrs = round1(state.cardio.reduce((s, c) => s + (Number(c.duration) || 0), 0) / 60);
    const totalLogs = state.workouts.length + state.cardio.length + state.vitals.length + state.sleep.length;

    document.getElementById("export-lifetime-stats").innerHTML = `
      <div class="metric-tile"><div class="metric-label">Lifetime Volume Lifted</div><div class="metric-val">${volStr}</div><div class="metric-sub">${state.workouts.length} gym sessions</div></div>
      <div class="metric-tile"><div class="metric-label">Lifetime Cardio &amp; Logs</div><div class="metric-val">${cardioHrs} hrs</div><div class="metric-sub">${totalLogs} total logs saved</div></div>
    `;
  }

  function buildExcelWorkbook() {
    if (typeof XLSX === "undefined") throw new Error("Excel library not loaded yet. Connect once online to cache it.");
    const wb = XLSX.utils.book_new();

    const workoutRows = [];
    getSortedWorkoutsDesc().forEach((w) => {
      (w.exercises || []).forEach((ex) => {
        const { totalReps, maxReps } = parseReps(ex.reps, ex.sets);
        const wt = Number(ex.weight) || 0;
        workoutRows.push({
          Date: w.date, Session_Label: w.title || "", Duration_Mins: w.durationMins || "",
          Exercise: ex.name, Target_Area: ex.muscle || getMuscleGroup(ex.name),
          Weight: wt, Unit: ex.unit || "lbs", Sets: ex.sets, Reps: ex.reps,
          Total_Reps: totalReps, Volume: Math.round(wt * totalReps),
          Est_1RM: round1(estimate1RM(wt, maxReps || 1)), Session_Notes: w.notes || ""
        });
      });
    });
    if (!workoutRows.length) workoutRows.push({ Date: "", Session_Label: "", Duration_Mins: "", Exercise: "No workouts logged yet", Target_Area: "", Weight: "", Unit: "", Sets: "", Reps: "", Total_Reps: "", Volume: "", Est_1RM: "", Session_Notes: "" });
    const wsWorkouts = XLSX.utils.json_to_sheet(workoutRows);
    wsWorkouts["!cols"] = [{ wch: 12 }, { wch: 16 }, { wch: 13 }, { wch: 22 }, { wch: 12 }, { wch: 9 }, { wch: 6 }, { wch: 6 }, { wch: 11 }, { wch: 11 }, { wch: 10 }, { wch: 10 }, { wch: 30 }];
    XLSX.utils.book_append_sheet(wb, wsWorkouts, "Workouts");

    const cardioRows = getSortedCardioDesc().map((c) => {
      const drop = c.peakHR && c.recHR ? Number(c.peakHR) - Number(c.recHR) : "";
      const alerts = c.peakHR || c.recHR ? classifyCardioHR(c.peakHR, c.recHR) : [];
      return {
        Date: c.date, Mode: c.mode === "cycling" ? "Indoor Cycling (HIIT)" : "Steady", Activity: c.activity || "",
        Duration_Mins: c.duration || "", Effort_Reps: c.reps || "", Steps: c.steps || "", Speed_kmh: c.speed || "",
        Peak_HR_bpm: c.peakHR || "", HR_After_2Min_bpm: c.recHR || "", HRR2_Drop_bpm: drop,
        Recovery_Status: alerts.find((a) => a.title.includes("Recovery"))?.badge || "", Notes: c.notes || ""
      };
    });
    if (!cardioRows.length) cardioRows.push({ Date: "", Mode: "", Activity: "No cardio logged yet", Duration_Mins: "", Effort_Reps: "", Steps: "", Speed_kmh: "", Peak_HR_bpm: "", HR_After_2Min_bpm: "", HRR2_Drop_bpm: "", Recovery_Status: "", Notes: "" });
    const wsCardio = XLSX.utils.json_to_sheet(cardioRows);
    wsCardio["!cols"] = [{ wch: 12 }, { wch: 20 }, { wch: 18 }, { wch: 13 }, { wch: 11 }, { wch: 9 }, { wch: 10 }, { wch: 12 }, { wch: 16 }, { wch: 14 }, { wch: 18 }, { wch: 26 }];
    XLSX.utils.book_append_sheet(wb, wsCardio, "Cardio");

    const vitalsRows = getSortedVitalsDesc().map((v) => {
      const bp = classifyBP(Number(v.sys), Number(v.dia));
      const stats = Number(v.weightVal) > 0 ? computeProfileStats(v.weightVal, v.weightUnit, v.waistCm) : null;
      return {
        Date: v.date, Time: v.time || "", Systolic_mmHg: v.sys || "", Diastolic_mmHg: v.dia || "",
        Pulse_bpm: v.pulse || "", BP_Status: bp ? bp.label : "", Weight: v.weightVal || "",
        Weight_Unit: v.weightVal ? (v.weightUnit || "lbs") : "", Waist_cm: v.waistCm || "",
        BMI: stats ? stats.bmi : "", Body_Status: stats ? (classifyBodyStatus(stats)?.label || "") : "", Notes: v.notes || ""
      };
    });
    if (!vitalsRows.length) vitalsRows.push({ Date: "", Time: "", Systolic_mmHg: "", Diastolic_mmHg: "", Pulse_bpm: "", BP_Status: "No vitals logged yet", Weight: "", Weight_Unit: "", Waist_cm: "", BMI: "", Body_Status: "", Notes: "" });
    const wsVitals = XLSX.utils.json_to_sheet(vitalsRows);
    wsVitals["!cols"] = [{ wch: 12 }, { wch: 8 }, { wch: 14 }, { wch: 14 }, { wch: 10 }, { wch: 28 }, { wch: 9 }, { wch: 11 }, { wch: 10 }, { wch: 8 }, { wch: 32 }, { wch: 26 }];
    XLSX.utils.book_append_sheet(wb, wsVitals, "BP_and_Weight");

    const sleepRows = getSortedSleepDesc().map((s) => ({
      Date: s.date, Bedtime: s.bedtime || "", Wake_Time: s.waketime || "",
      Hours_Slept: s.hours, Quality_1_to_5: s.quality || "", Status: classifySleep(Number(s.hours)).label, Notes: s.notes || ""
    }));
    if (!sleepRows.length) sleepRows.push({ Date: "", Bedtime: "", Wake_Time: "", Hours_Slept: "", Quality_1_to_5: "", Status: "No sleep logs yet", Notes: "" });
    const wsSleep = XLSX.utils.json_to_sheet(sleepRows);
    wsSleep["!cols"] = [{ wch: 12 }, { wch: 10 }, { wch: 10 }, { wch: 12 }, { wch: 14 }, { wch: 24 }, { wch: 28 }];
    XLSX.utils.book_append_sheet(wb, wsSleep, "Sleep");

    const stats = computeProfileStats();
    const p = state.profile;
    const profileRows = [
      { Metric: "Name", Value: p.name || "Personal" }, { Metric: "Age", Value: p.age }, { Metric: "Sex", Value: p.sex },
      { Metric: "Height (cm)", Value: p.heightCm }, { Metric: `Current Weight (${p.weightUnit})`, Value: p.weightVal },
      { Metric: "Current Weight (kg)", Value: stats.weightKg },
      { Metric: "Healthy Weight Global (kg)", Value: `${stats.healthyMinKg} - ${stats.healthyMaxKg}` },
      { Metric: "Healthy Weight Asian (kg)", Value: `${stats.healthyMinKg} - ${stats.asianMaxKg}` },
      { Metric: "Goal Weight", Value: p.goalWeight || "" },
      { Metric: "Waist (cm)", Value: p.waistCm || "" }, { Metric: "Neck (cm)", Value: p.neckCm || "" },
      { Metric: "BMI", Value: stats.bmi }, { Metric: "Waist-to-Height Ratio", Value: stats.whtr ?? "" },
      { Metric: "Est. Body Fat % (Navy)", Value: stats.bodyFatPct ?? "" }, { Metric: "Lean Mass (kg)", Value: stats.leanMassKg ?? "" },
      { Metric: "Maintenance TDEE (kcal/day)", Value: stats.tdee }, { Metric: "Goal", Value: p.goal },
      { Metric: "Target Calories", Value: stats.targetCal }, { Metric: "Target Protein (g)", Value: stats.proteinG },
      { Metric: "Target Water (L/day)", Value: stats.waterL }, { Metric: "Est. Max HR (bpm)", Value: stats.estMaxHR }
    ];
    const wsProfile = XLSX.utils.json_to_sheet(profileRows);
    wsProfile["!cols"] = [{ wch: 32 }, { wch: 36 }];
    XLSX.utils.book_append_sheet(wb, wsProfile, "Profile_Summary");

    const prRows = [...cachedPRMap.values()].sort((a, b) => a.name.localeCompare(b.name)).map((pr) => ({
      Exercise: pr.name, Target_Area: pr.muscle, Best_Weight: pr.bestWeight, Unit: pr.unit,
      Best_Weight_Date: pr.bestWeightDate, Best_Est_1RM: pr.best1RM, Best_1RM_Date: pr.best1RMDate
    }));
    if (!prRows.length) prRows.push({ Exercise: "No PRs recorded yet", Target_Area: "", Best_Weight: "", Unit: "", Best_Weight_Date: "", Best_Est_1RM: "", Best_1RM_Date: "" });
    const wsPR = XLSX.utils.json_to_sheet(prRows);
    wsPR["!cols"] = [{ wch: 24 }, { wch: 13 }, { wch: 12 }, { wch: 6 }, { wch: 16 }, { wch: 13 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, wsPR, "PR_Summary");

    return wb;
  }

  function downloadExcel() {
    try {
      const wb = buildExcelWorkbook();
      const filename = `IronVital_Log_${getLocalDateISO()}.xlsx`;
      XLSX.writeFile(wb, filename);
      markBackupDone();
      showToast(`Exported ${filename}`);
    } catch (err) { showToast(err.message || "Excel export failed."); }
  }

  async function shareExcel() {
    try {
      const wb = buildExcelWorkbook();
      const filename = `IronVital_Log_${getLocalDateISO()}.xlsx`;
      const data = XLSX.write(wb, { bookType: "xlsx", type: "array" });
      const file = new File([data], filename, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ title: "IronVital Export", files: [file] });
        markBackupDone();
      } else downloadExcel();
    } catch (err) {
      if (err?.name !== "AbortError") showToast("Share canceled or unavailable.");
    }
  }

  function renderHistory() {
    const q = historySearch.trim().toLowerCase();
    const items = [];
    if (historyFilter === "all" || historyFilter === "workout") {
      state.workouts.forEach((w) => {
        const hay = `${w.date} ${w.title || ""} ${w.notes || ""} ${(w.exercises || []).map((e) => e.name).join(" ")}`.toLowerCase();
        if (!q || hay.includes(q)) items.push({ type: "workout", date: w.date, sortKey: `${w.date}T23:59`, data: w });
      });
    }
    if (historyFilter === "all" || historyFilter === "cardio") {
      state.cardio.forEach((c) => {
        const hay = `${c.date} ${c.activity || ""} ${c.mode || ""} ${c.notes || ""}`.toLowerCase();
        if (!q || hay.includes(q)) items.push({ type: "cardio", date: c.date, sortKey: `${c.date}T18:00`, data: c });
      });
    }
    if (historyFilter === "all" || historyFilter === "vitals") {
      state.vitals.forEach((v) => {
        const hay = `${v.date} ${v.sys || ""}/${v.dia || ""} ${v.weightVal || ""} ${v.notes || ""}`.toLowerCase();
        if (!q || hay.includes(q)) items.push({ type: "vitals", date: v.date, sortKey: `${v.date}T${v.time || "12:00"}`, data: v });
      });
    }
    if (historyFilter === "all" || historyFilter === "sleep") {
      state.sleep.forEach((s) => {
        const hay = `${s.date} ${s.hours} ${s.notes || ""}`.toLowerCase();
        if (!q || hay.includes(q)) items.push({ type: "sleep", date: s.date, sortKey: `${s.date}T${s.waketime || "07:00"}`, data: s });
      });
    }

    items.sort((a, b) => b.sortKey.localeCompare(a.sortKey));
    document.getElementById("history-count").textContent = `${items.length} entries`;
    const el = document.getElementById("history-list");
    if (!items.length) { el.innerHTML = `<p class="hint-text">No entries matching this filter.</p>`; return; }

    el.innerHTML = items.slice(0, 60).map((item) => {
      if (item.type === "workout") {
        const w = item.data;
        const summary = (w.exercises || []).map((e) => `${e.name} (${e.weight}${e.unit}×${e.sets}×${e.reps})`).join(", ");
        return `
          <div class="log-item">
            <div class="log-head"><div class="log-title">${escapeHtml(w.date)} ${w.title ? `— ${escapeHtml(w.title)}` : ""} ${w.durationMins ? `(${w.durationMins}m)` : ""}</div><span class="pill pill-good">Workout</span></div>
            <div class="log-meta">${escapeHtml(summary)}</div>
            ${w.notes ? `<div class="log-meta">Notes: ${escapeHtml(w.notes)}</div>` : ""}
            <div class="log-actions">
              <button type="button" class="chip-btn" data-copy-workout="${w.id}">Copy to Today</button>
              <button type="button" class="chip-btn" data-edit-workout="${w.id}">Edit</button>
              <button type="button" class="chip-btn danger-chip" data-del-workout="${w.id}">Delete</button>
            </div>
          </div>
        `;
      }
      if (item.type === "cardio") {
        const c = item.data;
        const drop = c.peakHR && c.recHR ? Number(c.peakHR) - Number(c.recHR) : null;
        const title = c.mode === "cycling" ? `Indoor Cycling (${c.reps || 0} reps)` : (c.activity || "Cardio");
        return `
          <div class="log-item">
            <div class="log-head"><div class="log-title">${escapeHtml(c.date)} — ${escapeHtml(title)}</div><span class="pill pill-info">Cardio</span></div>
            <div class="log-meta">${[c.duration ? `${c.duration}m` : "", c.steps ? `${c.steps} steps` : "", c.speed ? `${c.speed} km/h` : "", drop !== null ? `HRR2: ${drop} bpm` : ""].filter(Boolean).join(" • ")}</div>
            ${c.notes ? `<div class="log-meta">Notes: ${escapeHtml(c.notes)}</div>` : ""}
            <div class="log-actions">
              <button type="button" class="chip-btn" data-edit-cardio="${c.id}">Edit</button>
              <button type="button" class="chip-btn danger-chip" data-del-cardio="${c.id}">Delete</button>
            </div>
          </div>
        `;
      }
      if (item.type === "vitals") {
        const v = item.data;
        const bp = classifyBP(Number(v.sys), Number(v.dia));
        return `
          <div class="log-item">
            <div class="log-head"><div class="log-title">${escapeHtml(v.date)} ${escapeHtml(v.time || "")}</div><span class="pill pill-${bp ? bp.tier : "info"}">${bp ? escapeHtml(bp.label) : "Vitals"}</span></div>
            <div class="log-meta">${v.sys ? `${v.sys}/${v.dia} mmHg` : ""} ${v.weightVal ? `• ${v.weightVal} ${v.weightUnit}` : ""} ${v.waistCm ? `• Waist ${v.waistCm}cm` : ""}</div>
            ${v.notes ? `<div class="log-meta">Notes: ${escapeHtml(v.notes)}</div>` : ""}
            <div class="log-actions">
              <button type="button" class="chip-btn" data-edit-vitals="${v.id}">Edit</button>
              <button type="button" class="chip-btn danger-chip" data-del-vitals="${v.id}">Delete</button>
            </div>
          </div>
        `;
      }
      const s = item.data;
      const cls = classifySleep(Number(s.hours));
      return `
        <div class="log-item">
          <div class="log-head"><div class="log-title">${escapeHtml(s.date)} ${s.waketime ? escapeHtml(s.waketime) : ""} — ${s.hours} hrs</div><span class="pill pill-${cls.tier}">Sleep</span></div>
          <div class="log-meta">Quality: ${s.quality || "-"}/5 ${s.bedtime ? `• ${s.bedtime}→${s.waketime}` : ""}</div>
          ${s.notes ? `<div class="log-meta">Notes: ${escapeHtml(s.notes)}</div>` : ""}
          <div class="log-actions">
            <button type="button" class="chip-btn" data-edit-sleep="${s.id}">Edit</button>
            <button type="button" class="chip-btn danger-chip" data-del-sleep="${s.id}">Delete</button>
          </div>
        </div>
      `;
    }).join("");
  }

  function renderExportTab() {
    renderLifetimeStats();
    renderHistory();
  }

  // -------------------- Event Bindings (Surgical In-Place Gym DOM Updates!) --------------------
  function bindEvents() {
    document.querySelectorAll(".nav-btn").forEach((btn) => btn.addEventListener("click", () => switchTab(btn.dataset.tab)));

    document.getElementById("btn-theme").addEventListener("click", () => {
      state.settings.theme = state.settings.theme === "dark" ? "light" : "dark";
      applyTheme(state.settings.theme);
      saveState();
    });
    document.getElementById("btn-wakelock").addEventListener("click", toggleWakeLock);
    document.getElementById("btn-install").addEventListener("click", async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      document.getElementById("btn-install").classList.add("hidden");
    });

    // Rest timer + Notification Bell + +15s
    document.getElementById("btn-timer-bell").addEventListener("click", (e) => {
      e.stopPropagation();
      if (!("Notification" in window)) { showToast("Notifications not supported here."); return; }
      Notification.requestPermission().then((perm) => {
        updateBellBtnUI();
        showToast(perm === "granted" ? "Notification alert enabled!" : `Notifications: ${perm} (check Chrome Site Settings)`);
      }).catch(() => {});
    });
    document.querySelectorAll("[data-timer]").forEach((b) => {
      b.addEventListener("click", (e) => { e.stopPropagation(); startTimer(Number(b.dataset.timer)); });
    });
    document.getElementById("btn-timer-plus15").addEventListener("click", (e) => {
      e.stopPropagation();
      if (state.settings.timerEndAt > 0) {
        state.settings.timerEndAt += 15000;
        state.settings.timerTotalMs += 15000;
        saveState();
        updateTimerDisplay();
      }
    });
    document.getElementById("btn-timer-stop").addEventListener("click", (e) => { e.stopPropagation(); stopTimer(); });
    document.getElementById("timer-bar").addEventListener("click", () => { if (isTimerRinging) stopTimer(); });

    // Stopwatch
    document.getElementById("btn-stopwatch-toggle").addEventListener("click", toggleStopwatch);
    document.getElementById("btn-stopwatch-reset").addEventListener("click", resetStopwatch);

    // Gym SURGICAL IN-PLACE input & tap updates (Zero card rebuilds!)
    const exList = document.getElementById("exercise-cards");
    exList.addEventListener("input", (e) => {
      const idx = Number(e.target.dataset.idx);
      const ex = state.draftWorkout.exercises[idx];
      if (!Number.isInteger(idx) || !ex) return;
      startStopwatchIfIdle();
      if (e.target.classList.contains("ex-weight")) ex.weight = e.target.value;
      if (e.target.classList.contains("ex-sets")) ex.sets = e.target.value;
      if (e.target.classList.contains("ex-reps")) ex.reps = e.target.value;
      scheduleSave();
      updateGymProgressAndVolume();
      updateSingleCardOverload(idx);
    });

    exList.addEventListener("focusout", flushSave);

    exList.addEventListener("click", (e) => {
      const btn = e.target.closest("button");
      if (!btn) return;
      const idx = Number(btn.dataset.idx);
      const list = state.draftWorkout.exercises;
      if (!Number.isInteger(idx) || !list[idx]) return;

      const card = btn.closest(".ex-card");
      const action = btn.dataset.action;

      if (action === "done") {
        startStopwatchIfIdle();
        const wasAllDone = list.length > 0 && list.every((x) => x.done);
        list[idx].done = !list[idx].done;
        const nowAllDone = list.length > 0 && list.every((x) => x.done);
        card.classList.toggle("is-done", list[idx].done);
        card.classList.remove("just-done");
        if (list[idx].done) { void card.offsetWidth; card.classList.add("just-done"); }
        btn.classList.toggle("active", list[idx].done);
        saveState();
        updateGymProgressAndVolume();
        if (!wasAllDone && nowAllDone) {
          triggerConfetti();
          showToast("All exercises crushed! Tap Save Workout.");
        }
      } else if (action === "step-wt") {
        startStopwatchIfIdle();
        const delta = Number(btn.dataset.delta) || 0;
        const cur = Number(list[idx].weight) || 0;
        const nextVal = String(Math.max(0, round1(cur + delta)));
        list[idx].weight = nextVal;
        const inp = card.querySelector(".ex-weight");
        if (inp) inp.value = nextVal;
        saveState();
        updateGymProgressAndVolume();
        updateSingleCardOverload(idx);
      } else if (action === "match-last") {
        const last = cachedLastMap.get(list[idx].name.trim().toLowerCase());
        if (!last) return;
        list[idx].weight = last.weight;
        list[idx].unit = last.unit || "lbs";
        list[idx].sets = last.sets;
        list[idx].reps = last.reps;
        saveState();
        renderExerciseCards();
        showToast(`Matched last ${list[idx].name}`);
      } else if (action === "cycle-muscle") {
        const areas = ["Chest", "Back", "Shoulders", "Arms", "Legs", "Core", "Other"];
        const cur = list[idx].muscle || getMuscleGroup(list[idx].name);
        const next = areas[(areas.indexOf(cur) + 1) % areas.length];
        list[idx].muscle = next;
        btn.textContent = next;
        saveState();
        updateMuscleMap();
      } else if (btn.classList.contains("ex-unit")) {
        const nextUnit = (list[idx].unit || "lbs") === "lbs" ? "kg" : "lbs";
        const stepAmt = nextUnit === "kg" ? 2.5 : 5;
        list[idx].unit = nextUnit;
        btn.textContent = nextUnit;
        card.querySelector(".ex-wt-lbl").textContent = `Weight (${nextUnit})`;
        const mBtn = card.querySelector(".ex-step-minus");
        const pBtn = card.querySelector(".ex-step-plus");
        mBtn.dataset.delta = `-${stepAmt}`; mBtn.textContent = `-${stepAmt}`;
        pBtn.dataset.delta = `${stepAmt}`; pBtn.textContent = `+${stepAmt}`;
        saveState();
        updateGymProgressAndVolume();
        updateSingleCardOverload(idx);
      } else if (action === "plates") {
        openPlateModal(list[idx]);
      } else if (action === "up" && idx > 0) {
        [list[idx - 1], list[idx]] = [list[idx], list[idx - 1]];
        saveState();
        renderExerciseCards();
      } else if (action === "down" && idx < list.length - 1) {
        [list[idx], list[idx + 1]] = [list[idx + 1], list[idx]];
        saveState();
        renderExerciseCards();
      } else if (action === "remove") {
        list.splice(idx, 1);
        saveState();
        renderExerciseCards();
      }
    });

    // Plate Modal
    document.getElementById("btn-close-plates").addEventListener("click", () => document.getElementById("plate-modal").classList.add("hidden"));
    document.getElementById("plate-modal").addEventListener("click", (e) => { if (e.target.id === "plate-modal") e.target.classList.add("hidden"); });
    document.getElementById("plate-weight-input").addEventListener("input", renderPlateModal);
    document.getElementById("plate-bar-select").addEventListener("change", renderPlateModal);
    document.getElementById("plate-unit-toggle").addEventListener("click", (e) => {
      const next = e.target.textContent === "lbs" ? "kg" : "lbs";
      e.target.textContent = next;
      document.getElementById("plate-bar-select").value = next === "kg" ? "20" : "45";
      renderPlateModal();
    });

    document.getElementById("workout-date").addEventListener("change", (e) => { state.draftWorkout.date = e.target.value; saveState(); });
    document.getElementById("workout-title").addEventListener("input", (e) => { state.draftWorkout.title = e.target.value; scheduleSave(); });
    document.getElementById("workout-notes").addEventListener("input", (e) => { state.draftWorkout.notes = e.target.value; scheduleSave(); });

    document.getElementById("btn-quick-add").addEventListener("click", () => {
      const sel = document.getElementById("quick-add-select");
      if (!sel.value) return;
      addExerciseToDraft(sel.value, sel.selectedOptions[0]?.parentElement?.label || "");
      sel.value = "";
    });
    document.getElementById("btn-add-custom").addEventListener("click", () => {
      const inp = document.getElementById("custom-exercise-input");
      const mSel = document.getElementById("custom-exercise-muscle");
      if (!inp.value.trim()) return;
      addExerciseToDraft(inp.value, mSel.value);
      inp.value = "";
      mSel.value = "";
    });

    document.getElementById("session-copy-select").addEventListener("change", (e) => {
      document.getElementById("btn-delete-template").classList.toggle("hidden", !e.target.value.startsWith("tpl:"));
    });
    document.getElementById("btn-save-template").addEventListener("click", () => {
      if (!state.draftWorkout.exercises.length) { showToast("Add exercises first."); return; }
      const name = prompt("Name this workout template (e.g. Push Day, Pull Day):", document.getElementById("workout-title").value.trim() || "Upper Day");
      if (!name || !name.trim()) return;
      state.templates.push({
        id: uid(),
        name: name.trim(),
        exercises: state.draftWorkout.exercises.map((ex) => ({
          name: ex.name, muscle: ex.muscle || getMuscleGroup(ex.name), weight: ex.weight, unit: ex.unit || state.settings.defaultWeightUnit, sets: ex.sets, reps: ex.reps
        }))
      });
      saveState();
      renderSessionCopySelect();
      showToast(`Saved template "${name.trim()}"!`);
    });
    document.getElementById("btn-delete-template").addEventListener("click", () => {
      const val = document.getElementById("session-copy-select").value;
      if (!val.startsWith("tpl:") || !confirm("Delete this saved template?")) return;
      state.templates = state.templates.filter((t) => t.id !== val.slice(4));
      saveState();
      renderSessionCopySelect();
      showToast("Template deleted.");
    });
    document.getElementById("btn-load-session").addEventListener("click", () => {
      const val = document.getElementById("session-copy-select").value;
      if (!val) { showToast("Select a template or past session first."); return; }
      if (val.startsWith("tpl:")) {
        const tpl = state.templates.find((t) => t.id === val.slice(4));
        if (!tpl) return;
        editingWorkoutId = null;
        rebuildWorkoutCaches();
        state.draftWorkout = { date: getLocalDateISO(), title: tpl.name, notes: "", exercises: tpl.exercises.map((ex) => ({ ...ex, muscle: ex.muscle || getMuscleGroup(ex.name), done: false })) };
        document.getElementById("editing-workout-badge").classList.add("hidden");
        document.getElementById("btn-cancel-edit-workout").classList.add("hidden");
        document.getElementById("btn-save-workout").textContent = "Save Workout Session";
        saveState();
        renderGymTab();
        showToast(`Loaded template "${tpl.name}"`);
      } else if (val.startsWith("wrk:")) loadSessionIntoDraft(val.slice(4), false);
    });
    document.getElementById("btn-reset-draft").addEventListener("click", () => {
      editingWorkoutId = null;
      rebuildWorkoutCaches();
      document.getElementById("editing-workout-badge").classList.add("hidden");
      document.getElementById("btn-cancel-edit-workout").classList.add("hidden");
      document.getElementById("btn-save-workout").textContent = "Save Workout Session";
      state.draftWorkout = { date: getLocalDateISO(), title: "", notes: "", exercises: makeDefaultDraft(state.settings.defaultWeightUnit) };
      saveState();
      renderGymTab();
      showToast("Reset to default 7 exercises.");
    });
    document.getElementById("btn-cancel-edit-workout").addEventListener("click", () => {
      editingWorkoutId = null;
      rebuildWorkoutCaches();
      document.getElementById("editing-workout-badge").classList.add("hidden");
      document.getElementById("btn-cancel-edit-workout").classList.add("hidden");
      document.getElementById("btn-save-workout").textContent = "Save Workout Session";
      state.draftWorkout.date = getLocalDateISO();
      state.draftWorkout.notes = "";
      saveState();
      renderGymTab();
    });
    document.getElementById("btn-save-workout").addEventListener("click", saveWorkoutSession);

    // Cardio events
    document.getElementById("cardio-mode-steady").addEventListener("click", () => setCardioMode("steady"));
    document.getElementById("cardio-mode-cycling").addEventListener("click", () => setCardioMode("cycling"));
    document.getElementById("btn-reps-minus").addEventListener("click", () => {
      const inp = document.getElementById("cardio-reps");
      const v = Math.max(1, (Number(inp.value) || 5) - 1);
      inp.value = v;
      document.getElementById("cardio-duration").value = round1(v * 1.5);
      updateCardioEstimates();
    });
    document.getElementById("btn-reps-plus").addEventListener("click", () => {
      const inp = document.getElementById("cardio-reps");
      const v = Math.min(50, (Number(inp.value) || 0) + 1);
      inp.value = v;
      document.getElementById("cardio-duration").value = round1(v * 1.5);
      updateCardioEstimates();
    });
    document.getElementById("cardio-reps").addEventListener("input", (e) => {
      const v = Number(e.target.value);
      if (v > 0) document.getElementById("cardio-duration").value = round1(v * 1.5);
      updateCardioEstimates();
    });
    ["cardio-duration", "cardio-steps", "cardio-speed", "cardio-activity"].forEach((id) => {
      document.getElementById(id).addEventListener("input", updateCardioEstimates);
    });
    ["cardio-peak-hr", "cardio-rec-hr"].forEach((id) => document.getElementById(id).addEventListener("input", renderLiveCardioPreview));
    document.getElementById("btn-save-cardio").addEventListener("click", saveCardio);
    document.getElementById("btn-cancel-edit-cardio").addEventListener("click", () => {
      editingCardioId = null;
      document.getElementById("editing-cardio-badge").classList.add("hidden");
      document.getElementById("btn-cancel-edit-cardio").classList.add("hidden");
      document.getElementById("btn-save-cardio").textContent = "Save Cardio Log";
      renderCardioTab();
    });

    // Vitals events
    document.getElementById("btn-toggle-bp-avg").addEventListener("click", () => document.getElementById("bp-averager-box").classList.toggle("hidden"));
    document.getElementById("btn-apply-bp-avg").addEventListener("click", () => {
      const s1 = Number(document.getElementById("bp1-sys").value), d1 = Number(document.getElementById("bp1-dia").value), p1 = Number(document.getElementById("bp1-pulse").value);
      const s2 = Number(document.getElementById("bp2-sys").value), d2 = Number(document.getElementById("bp2-dia").value), p2 = Number(document.getElementById("bp2-pulse").value);
      if (!s1 || !d1 || !s2 || !d2) { showToast("Enter Sys & Dia for both readings."); return; }
      document.getElementById("vitals-sys").value = Math.round((s1 + s2) / 2);
      document.getElementById("vitals-dia").value = Math.round((d1 + d2) / 2);
      if (p1 && p2) document.getElementById("vitals-pulse").value = Math.round((p1 + p2) / 2);
      document.getElementById("bp-averager-box").classList.add("hidden");
      ["bp1-sys", "bp1-dia", "bp1-pulse", "bp2-sys", "bp2-dia", "bp2-pulse"].forEach((id) => { document.getElementById(id).value = ""; });
      renderLiveVitalsPreview();
      showToast("Averaged 2 BP readings!");
    });
    ["vitals-sys", "vitals-dia", "vitals-pulse", "vitals-weight", "vitals-waist", "vitals-date"].forEach((id) => document.getElementById(id).addEventListener("input", renderLiveVitalsPreview));
    document.getElementById("vitals-weight-unit").addEventListener("click", (e) => { e.target.textContent = e.target.textContent === "lbs" ? "kg" : "lbs"; renderLiveVitalsPreview(); });
    document.getElementById("btn-save-vitals").addEventListener("click", saveVitals);
    document.getElementById("btn-cancel-edit-vitals").addEventListener("click", () => {
      editingVitalsId = null;
      document.getElementById("editing-vitals-badge").classList.add("hidden");
      document.getElementById("btn-cancel-edit-vitals").classList.add("hidden");
      document.getElementById("btn-save-vitals").textContent = "Save Daily Log";
      renderVitalsTab();
    });

    // Profile events
    document.getElementById("btn-toggle-profile-form").addEventListener("click", () => { profileFormOpen = !profileFormOpen; renderProfileTab(); });
    document.getElementById("prof-sex").addEventListener("change", (e) => document.getElementById("prof-hip-wrap").classList.toggle("hidden", e.target.value !== "female"));
    document.getElementById("prof-height").addEventListener("input", updateHeightImperialHint);
    document.getElementById("prof-weight-unit").addEventListener("click", (e) => {
      const inp = document.getElementById("prof-weight");
      const val = Number(inp.value);
      const next = e.target.textContent === "lbs" ? "kg" : "lbs";
      e.target.textContent = next;
      if (val > 0) inp.value = round1(next === "kg" ? lbsToKg(val) : kgToLbs(val));
    });
    document.getElementById("btn-save-profile").addEventListener("click", saveProfile);

    // Sleep events
    document.getElementById("sleep-bedtime").addEventListener("change", autoComputeSleepHours);
    document.getElementById("sleep-waketime").addEventListener("change", autoComputeSleepHours);
    document.querySelectorAll("#sleep-quality-row .qual-btn").forEach((b) => {
      b.addEventListener("click", () => {
        sleepQualitySelection = Number(b.dataset.q);
        document.querySelectorAll("#sleep-quality-row .qual-btn").forEach((x) => x.classList.toggle("active", x === b));
        updateSleepQualityDesc(sleepQualitySelection);
      });
    });
    document.getElementById("btn-save-sleep").addEventListener("click", saveSleep);
    document.getElementById("btn-cancel-edit-sleep").addEventListener("click", () => {
      editingSleepId = null;
      document.getElementById("editing-sleep-badge").classList.add("hidden");
      document.getElementById("btn-cancel-edit-sleep").classList.add("hidden");
      document.getElementById("btn-save-sleep").textContent = "Save Sleep Log";
      renderSleepTab();
    });

    // Trends interactions
    document.getElementById("chart-tab-bar").addEventListener("click", (e) => {
      const tab = e.target.dataset.chartTab;
      if (!tab) return;
      activeChartTab = tab;
      document.querySelectorAll("#chart-tab-bar .chip-btn").forEach((b) => b.classList.toggle("active", b.dataset.chartTab === tab));
      renderActiveTrendChart();
    });
    document.getElementById("chart-range-bar").addEventListener("click", (e) => {
      const rng = e.target.dataset.chartRange;
      if (!rng) return;
      activeChartRange = rng;
      document.querySelectorAll("#chart-range-bar .chip-btn").forEach((b) => b.classList.toggle("active", b.dataset.chartRange === rng));
      renderActiveTrendChart();
    });
    document.getElementById("strength-chart-select").addEventListener("change", renderActiveTrendChart);
    document.getElementById("tab-trends").addEventListener("click", (e) => {
      const hm = e.target.closest(".hm-cell");
      if (hm) {
        document.querySelectorAll(".hm-cell.hm-selected").forEach((el) => el.classList.remove("hm-selected"));
        hm.classList.add("hm-selected");
        document.getElementById("trends-heatmap-readout").textContent = hm.dataset.hmTip || "";
        return;
      }
      const hit = e.target.closest(".chart-hit");
      if (!hit) return;
      const chartId = hit.dataset.chart;
      const readout = document.getElementById(`readout-${chartId}`);
      const hl = document.getElementById(`hl-${chartId}`);
      if (readout) readout.textContent = hit.dataset.tip;
      if (hl) { hl.setAttribute("cx", hit.dataset.cx); hl.setAttribute("cy", hit.dataset.cy); hl.classList.remove("hidden"); }
    });

    // Export & Searchable History
    document.getElementById("btn-export-xlsx").addEventListener("click", downloadExcel);
    if (navigator.share) {
      document.getElementById("btn-share-xlsx").classList.remove("hidden");
      document.getElementById("btn-share-xlsx").addEventListener("click", shareExcel);
    }
    document.getElementById("btn-export-json").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `IronVital_Backup_${getLocalDateISO()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      markBackupDone();
      showToast("JSON backup downloaded.");
    });
    document.getElementById("input-import-json").addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          if (!parsed || typeof parsed !== "object" || !parsed.profile) throw new Error("Invalid backup.");
          localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
          state = loadState();
          syncProfileFromVitals();
          rebuildWorkoutCaches();
          saveState();
          applyTheme(state.settings.theme);
          markDirty();
          renderGymTab();
          checkBackupNudge();
          refreshWeather(true);
          showToast("Backup restored!");
        } catch { showToast("Could not restore JSON backup."); }
      };
      reader.readAsText(file);
      e.target.value = "";
    });
    document.getElementById("btn-reset-all").addEventListener("click", () => {
      if (!confirm("Delete ALL workouts, cardio, vitals, sleep logs, and profile data on this device?")) return;
      if (!confirm("Final confirmation: export an Excel or JSON backup first? Press OK to erase everything.")) return;
      localStorage.removeItem(STORAGE_KEY);
      state = defaultState();
      rebuildWorkoutCaches();
      saveState();
      applyTheme(state.settings.theme);
      markDirty();
      renderGymTab();
      renderExportTab();
      checkBackupNudge();
      refreshWeather(true);
      showToast("All local data reset.");
    });

    document.getElementById("history-search").addEventListener("input", (e) => {
      historySearch = e.target.value;
      renderHistory();
    });
    document.getElementById("history-filter-bar").addEventListener("click", (e) => {
      if (!e.target.dataset.filter) return;
      historyFilter = e.target.dataset.filter;
      document.querySelectorAll("#history-filter-bar .chip-btn").forEach((b) => b.classList.toggle("active", b.dataset.filter === historyFilter));
      renderHistory();
    });

    // Delegated Edit / Delete / Copy
    document.addEventListener("click", (e) => {
      const t = e.target;
      if (t.dataset.copyWorkout) { loadSessionIntoDraft(t.dataset.copyWorkout, false); switchTab("gym"); }
      else if (t.dataset.editWorkout) { loadSessionIntoDraft(t.dataset.editWorkout, true); switchTab("gym"); }
      else if (t.dataset.delWorkout) {
        if (!confirm("Delete this workout session?")) return;
        state.workouts = state.workouts.filter((w) => w.id !== t.dataset.delWorkout);
        rebuildWorkoutCaches();
        saveState();
        markDirty("trends");
        renderSessionCopySelect();
        renderExportTab();
        showToast("Workout deleted.");
      } else if (t.dataset.editCardio) {
        const c = state.cardio.find((x) => x.id === t.dataset.editCardio);
        if (!c) return;
        editingCardioId = c.id;
        setCardioMode(c.mode || "steady");
        document.getElementById("cardio-date").value = c.date;
        document.getElementById("cardio-duration").value = c.duration || "";
        document.getElementById("cardio-activity").value = c.activity || "Walk / Treadmill";
        document.getElementById("cardio-steps").value = c.steps || "";
        document.getElementById("cardio-speed").value = c.speed || "";
        document.getElementById("cardio-reps").value = c.reps || "5";
        document.getElementById("cardio-peak-hr").value = c.peakHR || "";
        document.getElementById("cardio-rec-hr").value = c.recHR || "";
        document.getElementById("cardio-notes").value = c.notes || "";
        document.getElementById("editing-cardio-badge").classList.remove("hidden");
        document.getElementById("btn-cancel-edit-cardio").classList.remove("hidden");
        document.getElementById("btn-save-cardio").textContent = "Update Cardio Log";
        switchTab("cardio");
        renderLiveCardioPreview();
      } else if (t.dataset.delCardio) {
        if (!confirm("Delete this cardio log?")) return;
        state.cardio = state.cardio.filter((x) => x.id !== t.dataset.delCardio);
        saveState();
        markDirty("trends", "export");
        renderCardioTab();
        if (activeTab === "export") renderExportTab();
        showToast("Cardio log deleted.");
      } else if (t.dataset.editVitals) {
        const v = state.vitals.find((x) => x.id === t.dataset.editVitals);
        if (!v) return;
        editingVitalsId = v.id;
        document.getElementById("vitals-date").value = v.date;
        document.getElementById("vitals-time").value = v.time || "";
        document.getElementById("vitals-sys").value = v.sys || "";
        document.getElementById("vitals-dia").value = v.dia || "";
        document.getElementById("vitals-pulse").value = v.pulse || "";
        document.getElementById("vitals-weight").value = v.weightVal || "";
        document.getElementById("vitals-weight-unit").textContent = v.weightUnit || "lbs";
        document.getElementById("vitals-waist").value = v.waistCm || "";
        document.getElementById("vitals-notes").value = v.notes || "";
        document.getElementById("editing-vitals-badge").classList.remove("hidden");
        document.getElementById("btn-cancel-edit-vitals").classList.remove("hidden");
        document.getElementById("btn-save-vitals").textContent = "Update Daily Log";
        switchTab("vitals");
        renderLiveVitalsPreview();
      } else if (t.dataset.delVitals) {
        if (!confirm("Delete this vitals entry?")) return;
        state.vitals = state.vitals.filter((x) => x.id !== t.dataset.delVitals);
        syncProfileFromVitals();
        saveState();
        markDirty("profile", "trends", "export");
        renderVitalsTab();
        if (activeTab === "export") renderExportTab();
        showToast("Vitals entry deleted.");
      } else if (t.dataset.editSleep) {
        const s = state.sleep.find((x) => x.id === t.dataset.editSleep);
        if (!s) return;
        editingSleepId = s.id;
        document.getElementById("sleep-date").value = s.date;
        document.getElementById("sleep-bedtime").value = s.bedtime || "";
        document.getElementById("sleep-waketime").value = s.waketime || "";
        document.getElementById("sleep-hours").value = s.hours;
        document.getElementById("sleep-notes").value = s.notes || "";
        sleepQualitySelection = Number(s.quality) || 3;
        document.querySelectorAll("#sleep-quality-row .qual-btn").forEach((x) => x.classList.toggle("active", Number(x.dataset.q) === sleepQualitySelection));
        updateSleepQualityDesc(sleepQualitySelection);
        document.getElementById("editing-sleep-badge").classList.remove("hidden");
        document.getElementById("btn-cancel-edit-sleep").classList.remove("hidden");
        document.getElementById("btn-save-sleep").textContent = "Update Sleep Log";
        switchTab("sleep");
      } else if (t.dataset.delSleep) {
        if (!confirm("Delete this sleep log?")) return;
        state.sleep = state.sleep.filter((x) => x.id !== t.dataset.delSleep);
        saveState();
        markDirty("vitals", "trends", "export");
        renderSleepTab();
        if (activeTab === "export") renderExportTab();
        showToast("Sleep log deleted.");
      }
    });

    window.addEventListener("online", updateOnlineStatus);
    window.addEventListener("offline", updateOnlineStatus);
  }

  // -------------------- Service Worker & Boot --------------------
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js", { scope: "./" }).catch(() => {});
    });
  }

  rebuildWorkoutCaches();
  applyTheme(state.settings.theme);
  updateOnlineStatus();
  updateBellBtnUI();
  updateTimerVisibility();
  bindEvents();
  renderGymTab();
  checkBackupNudge();
  restoreTimerIfRunning();
  refreshWeather(false);
  setInterval(() => refreshWeather(false), 20 * 60000);
})();
