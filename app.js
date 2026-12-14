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

  // Supports both single rep count ("10") and per-set list ("10,9,8" or "10/9/8")
  function parseReps(repsStr, setsCount) {
    const sets = Math.max(1, parseInt(setsCount, 10) || 1);
    const cleaned = String(repsStr ?? "").trim();
    if (!cleaned) return { totalReps: 0, maxReps: 0 };
    if (/^\d+$/.test(cleaned)) {
      const r = parseInt(cleaned, 10);
      return { totalReps: r * sets, maxReps: r };
    }
    const parts = cleaned
      .split(/[,/\s]+/)
      .map(Number)
      .filter((n) => Number.isFinite(n) && n > 0);
    if (!parts.length) return { totalReps: 0, maxReps: 0 };
    return {
      totalReps: parts.reduce((a, b) => a + b, 0),
      maxReps: Math.max(...parts)
    };
  }

  function estimate1RM(weight, reps) {
    if (!weight || !reps) return 0;
    if (reps === 1) return weight;
    return weight * (1 + reps / 30);
  }

  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove("show"), 2600);
  }

  // -------------------- State Management --------------------
  function makeDefaultDraft(unit = "lbs") {
    return DEFAULT_EXERCISES.map((name) => ({
      name,
      weight: "",
      unit,
      sets: 3,
      reps: "10"
    }));
  }

  function defaultState() {
    return {
      settings: {
        theme: "dark",
        defaultWeightUnit: "lbs"
      },
      profile: {
        name: "",
        age: 26,
        sex: "male",
        heightCm: 172,
        weightVal: 155,
        weightUnit: "lbs",
        weightSyncedDate: "",
        waistCm: "",
        neckCm: "",
        hipCm: "",
        activity: 1.55,
        goal: "recomp"
      },
      draftWorkout: {
        date: getLocalDateISO(),
        title: "",
        notes: "",
        exercises: makeDefaultDraft("lbs")
      },
      workouts: [],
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
            ? parsed.draftWorkout.exercises
            : base.draftWorkout.exercises
        },
        workouts: Array.isArray(parsed.workouts) ? parsed.workouts : [],
        vitals: Array.isArray(parsed.vitals) ? parsed.vitals : [],
        sleep: Array.isArray(parsed.sleep) ? parsed.sleep : []
      };
    } catch {
      return defaultState();
    }
  }

  let state = loadState();
  let editingWorkoutId = null;
  let editingVitalsId = null;
  let editingSleepId = null;
  let historyFilter = "all";
  let sleepQualitySelection = 3;

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist().catch(() => {});
  }

  // -------------------- Theme, Network, Wake Lock & PWA Install --------------------
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "dark" ? "#0b0f17" : "#ffffff");
    document.getElementById("btn-theme").textContent = theme === "dark" ? "Light" : "Dark";
  }

  function updateOnlineStatus() {
    const dot = document.getElementById("net-dot");
    if (navigator.onLine) {
      dot.classList.remove("offline");
      dot.title = "Online";
    } else {
      dot.classList.add("offline");
      dot.title = "Offline (local storage active)";
    }
  }

  let wakeLock = null;
  async function toggleWakeLock() {
    const btn = document.getElementById("btn-wakelock");
    if (!("wakeLock" in navigator)) {
      showToast("Screen Wake Lock not supported on this browser.");
      return;
    }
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
    } catch {
      showToast("Could not lock screen awake.");
    }
  }

  let deferredInstallPrompt = null;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    document.getElementById("btn-install").classList.remove("hidden");
  });

  // -------------------- Rest Timer --------------------
  let timerEndAt = 0;
  let timerInterval = null;

  function playBeep() {
    try {
      if (navigator.vibrate) navigator.vibrate([180, 90, 180]);
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      gain.gain.value = 0.08;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      setTimeout(() => { osc.stop(); ctx.close(); }, 250);
    } catch { /* ignore audio restrictions */ }
  }

  function updateTimerDisplay() {
    const remMs = Math.max(0, timerEndAt - Date.now());
    const sec = Math.ceil(remMs / 1000);
    const m = String(Math.floor(sec / 60)).padStart(2, "0");
    const s = String(sec % 60).padStart(2, "0");
    document.getElementById("timer-display").textContent = `${m}:${s}`;
    if (remMs <= 0) {
      stopTimer(true);
    }
  }

  function startTimer(seconds) {
    timerEndAt = Date.now() + seconds * 1000;
    clearInterval(timerInterval);
    document.getElementById("btn-timer-stop").classList.remove("hidden");
    updateTimerDisplay();
    timerInterval = setInterval(updateTimerDisplay, 250);
  }

  function stopTimer(finished = false) {
    clearInterval(timerInterval);
    timerInterval = null;
    timerEndAt = 0;
    document.getElementById("timer-display").textContent = "00:00";
    document.getElementById("btn-timer-stop").classList.add("hidden");
    if (finished) {
      playBeep();
      showToast("Rest complete! Next set.");
    }
  }

  // -------------------- Navigation --------------------
  function switchTab(tabName) {
    document.querySelectorAll(".tab-panel").forEach((p) => {
      p.classList.toggle("active", p.id === `tab-${tabName}`);
    });
    document.querySelectorAll(".nav-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === tabName);
    });
    if (tabName === "trends") renderTrends();
    if (tabName === "export") renderHistory();
    if (tabName === "profile") renderProfileMetrics();
    if (tabName === "vitals") renderVitalsTab();
    if (tabName === "sleep") renderSleepTab();
  }

  // -------------------- Health & Fitness Calculations --------------------
  function getSortedVitalsDesc() {
    return [...state.vitals].sort((a, b) =>
      `${b.date}T${b.time || "00:00"}`.localeCompare(`${a.date}T${a.time || "00:00"}`)
    );
  }

  function getSortedSleepDesc() {
    return [...state.sleep].sort((a, b) => b.date.localeCompare(a.date));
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
    if (withWaist) {
      state.profile.waistCm = Number(withWaist.waistCm);
    }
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

    // US Navy Body Fat %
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
    const leanMassLbs = leanMassKg !== null ? round1(kgToLbs(leanMassKg)) : null;
    const fatMassLbs = fatMassKg !== null ? round1(kgToLbs(fatMassKg)) : null;
    const ffmi = leanMassKg !== null && heightM > 0 ? round1(leanMassKg / (heightM * heightM)) : null;

    // Mifflin-St Jeor BMR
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
    const actualDelta = tdee > 0 ? Math.round(targetCal - tdee) : 0;
    const weeklyKg = Number(((actualDelta * 7) / 7700).toFixed(2));

    // Healthy weight ranges in kg
    const healthyMinKg = heightM > 0 ? round1(18.5 * heightM * heightM) : 0;
    const healthyMaxKg = heightM > 0 ? round1(24.9 * heightM * heightM) : 0;
    const asianMaxKg = heightM > 0 ? round1(22.9 * heightM * heightM) : 0;

    // Macros
    const proteinPerKg = p.goal === "recomp" || p.goal === "cut" ? 2.0 : 1.8;
    const refWeightKg = bmi >= 28 && healthyMaxKg > 0 ? healthyMaxKg : weightKg;
    const proteinG = Math.round(refWeightKg * proteinPerKg);
    const proteinPerMeal = Math.round(proteinG / 4);
    const fatG = targetCal > 0 ? Math.max(35, Math.round((targetCal * 0.25) / 9)) : 0;
    const carbCals = Math.max(0, targetCal - proteinG * 4 - fatG * 9);
    const carbG = Math.round(carbCals / 4);
    const fiberG = targetCal > 0 ? Math.round((targetCal / 1000) * 14) : 0;

    const waterL = round1(weightKg * 0.035);
    const gymWaterL = round1(waterL + 0.5);

    return {
      bmi: round1(bmi),
      whtr: whtr ? Number(whtr.toFixed(2)) : null,
      idealWaistCm,
      bodyFatPct,
      leanMassKg,
      fatMassKg,
      leanMassLbs,
      fatMassLbs,
      ffmi,
      bmr: Math.round(bmr),
      tdee: Math.round(tdee),
      targetCal,
      calDelta: actualDelta,
      weeklyKg,
      proteinG,
      proteinPerMeal,
      fatG,
      carbG,
      fiberG,
      waterL,
      gymWaterL,
      weightKg: round1(weightKg),
      weightLbs: round1(weightLbs),
      healthyMinKg,
      healthyMaxKg,
      asianMaxKg,
      healthyMinLbs: Math.round(kgToLbs(healthyMinKg)),
      healthyMaxLbs: Math.round(kgToLbs(healthyMaxKg))
    };
  }

  // Philippine (PSH/PHA) Home & Clinic BP Classification
  function classifyBP(sys, dia) {
    if (!sys || !dia) return null;
    if (sys > 180 || dia > 120) {
      return {
        label: "Severe BP Elevation",
        tier: "danger",
        note: "Very high reading (>180/120). Rest 5 mins and re-check. Seek urgent medical care if you have chest pain, severe headache, or shortness of breath."
      };
    }
    if (sys < 90 || dia < 60) {
      return {
        label: "Low BP (Hypotension)",
        tier: "warn",
        note: "Below 90/60 mmHg. If you feel dizzy or lightheaded, hydrate, add electrolytes, and stand up slowly."
      };
    }
    if (sys >= 140 || dia >= 90) {
      return {
        label: "Hypertension Range (>=140/90)",
        tier: "danger",
        note: "Meets the Philippine clinic hypertension cutoff (>=140/90). Track seated resting readings over several days and consult a doctor if persistent."
      };
    }
    if (sys >= 135 || dia >= 85) {
      return {
        label: "High Home BP (>=135/85)",
        tier: "warn",
        note: "Meets the PSH / Asian Home BP hypertension threshold (>=135/85). Monitor morning & evening averages and tighten sleep, sodium, and cardio."
      };
    }
    if (sys >= 120 || dia >= 80) {
      return {
        label: "Borderline BP (120–134 / 80–84)",
        tier: "warn",
        note: "Philippine Borderline range (above ideal <120/80). Good early reminder to watch salt, stress, caffeine, and sleep."
      };
    }
    return {
      label: "Normal BP (<120/80)",
      tier: "good",
      note: "Optimal resting blood pressure (<120/80 mmHg)."
    };
  }

  function classifyBodyStatus(stats) {
    const { bmi, whtr, bodyFatPct } = stats;
    const isMale = state.profile.sex !== "female";
    if (!bmi) return null;

    const highBf = bodyFatPct !== null && (isMale ? bodyFatPct >= 21 : bodyFatPct >= 29);
    const leanBf = bodyFatPct !== null && (isMale ? bodyFatPct < 18 : bodyFatPct < 26);

    if (bmi < 18.5) {
      return {
        label: "Underweight (BMI < 18.5)",
        tier: "warn",
        note: "Consider a slight calorie surplus (+250 kcal) and progressive strength training to build lean mass."
      };
    }
    if (bmi >= 18.5 && bmi < 25) {
      if ((whtr && whtr >= 0.50) || highBf) {
        return {
          label: "Skinny-Fat Risk (Normal BMI, Elevated Waist/BF%)",
          tier: "warn",
          note: "Your scale weight is normal, but central fat / body-fat % is elevated. Best fix: body recomp (high protein, progressive lifting, mild -150 kcal deficit)."
        };
      }
      if (bmi >= 23 && (!whtr || whtr >= 0.48)) {
        return {
          label: "PH/Asian Overweight Borderline (BMI 23–24.9)",
          tier: "info",
          note: "Normal globally, but inside the Asian/PH 23–24.9 at-risk zone. Track waist weekly to confirm muscle gain vs. fat gain."
        };
      }
      return {
        label: "Healthy Body Composition",
        tier: "good",
        note: whtr ? `BMI (${bmi}) and Waist-to-Height (${whtr}) are both in healthy ranges.` : `BMI (${bmi}) is healthy. Add Waist & Neck in Profile for body-fat detection.`
      };
    }
    if (bmi >= 25 && bmi < 30) {
      if (whtr && whtr < 0.49 && (leanBf || bodyFatPct === null)) {
        return {
          label: "Muscular / Dense Frame",
          tier: "good",
          note: `BMI (${bmi}) is slightly above 25, but your Waist-to-Height (${whtr}) is lean (<0.49). Likely solid muscle mass!`
        };
      }
      return {
        label: "Overweight / Asian Obese I (BMI 25–29.9)",
        tier: "warn",
        note: whtr && whtr >= 0.52
          ? `Waist-to-Height (${whtr}) indicates elevated abdominal fat. Keep lifting heavy, hit protein, and run a steady deficit.`
          : "Moderate overweight range. Focus on waist reduction rather than scale drops alone."
      };
    }
    return {
      label: "Obese Range (BMI >= 30)",
      tier: "danger",
      note: "Higher metabolic and blood-pressure strain. Prioritize daily steps, protein, resistance training, and sustainable calorie reduction."
    };
  }

  function analyzeVitalsEntry(entry) {
    const warnings = [];
    const bp = classifyBP(Number(entry.sys), Number(entry.dia));
    if (bp) {
      warnings.push({
        title: `Blood Pressure: ${entry.sys}/${entry.dia} mmHg`,
        badge: bp.label,
        tier: bp.tier,
        desc: bp.note
      });
    }

    const pulse = Number(entry.pulse);
    if (pulse > 0) {
      if (pulse > 100) {
        warnings.push({
          title: `Elevated Resting Pulse (${pulse} bpm)`,
          badge: "Tachycardia Range",
          tier: "warn",
          desc: "Resting heart rate >100 bpm. Can be caused by dehydration, caffeine, poor sleep, or recent workout."
        });
      } else if (pulse < 48) {
        warnings.push({
          title: `Low Pulse (${pulse} bpm)`,
          badge: "Low HR",
          tier: "info",
          desc: "Normal if you do heavy endurance training; otherwise monitor for fatigue or dizziness."
        });
      }
    }

    if (Number(entry.weightVal) > 0) {
      const stats = computeProfileStats(entry.weightVal, entry.weightUnit, entry.waistCm);
      const body = classifyBodyStatus(stats);
      if (body) {
        const extra = stats.bodyFatPct !== null ? ` • Est. BF: ${stats.bodyFatPct}%` : "";
        warnings.push({
          title: `Weight & Body Status (${entry.weightVal} ${entry.weightUnit}${extra})`,
          badge: body.label,
          tier: body.tier,
          desc: body.note
        });
      }
    }

    const recentSleep = getSortedSleepDesc().find((s) => s.date === entry.date);
    if (recentSleep && Number(recentSleep.hours) < 6 && bp && bp.tier !== "good") {
      warnings.push({
        title: "Sleep-BP Connection",
        badge: `${recentSleep.hours}h Slept`,
        tier: "info",
        desc: "You logged under 6 hours of sleep for this date—sleep loss commonly bumps systolic BP up temporarily."
      });
    }

    return warnings;
  }

  function getVitalsAverages(count = 7) {
    const desc = getSortedVitalsDesc();
    const bpList = desc.filter((v) => Number(v.sys) > 0 && Number(v.dia) > 0).slice(0, count);
    const wtList = desc.filter((v) => Number(v.weightVal) > 0).slice(0, count);
    const prefUnit = state.settings.defaultWeightUnit || "lbs";

    let bpAvg = null;
    if (bpList.length) {
      const sys = Math.round(bpList.reduce((s, v) => s + Number(v.sys), 0) / bpList.length);
      const dia = Math.round(bpList.reduce((s, v) => s + Number(v.dia), 0) / bpList.length);
      const pulseList = bpList.filter((v) => Number(v.pulse) > 0);
      const pulse = pulseList.length
        ? Math.round(pulseList.reduce((s, v) => s + Number(v.pulse), 0) / pulseList.length)
        : null;
      bpAvg = { sys, dia, pulse, count: bpList.length, cls: classifyBP(sys, dia) };
    }

    let weightAvg = null;
    if (wtList.length) {
      const sum = wtList.reduce((s, v) => {
        const val = Number(v.weightVal);
        return s + (prefUnit === "lbs" ? toLbs(val, v.weightUnit || "lbs") : toKg(val, v.weightUnit || "lbs"));
      }, 0);
      weightAvg = { val: round1(sum / wtList.length), unit: prefUnit, count: wtList.length };
    }

    return { bpAvg, weightAvg };
  }

  // -------------------- TAB 1: GYM LOGIC --------------------
  function getLastExerciseRecord(exerciseName) {
    const target = exerciseName.trim().toLowerCase();
    const sorted = getSortedWorkoutsDesc();
    for (const w of sorted) {
      if (editingWorkoutId && w.id === editingWorkoutId) continue;
      const found = (w.exercises || []).find((ex) => ex.name.trim().toLowerCase() === target);
      if (found) return { ...found, date: w.date };
    }
    return null;
  }

  function renderSessionCopySelect() {
    const sel = document.getElementById("session-copy-select");
    const workouts = getSortedWorkoutsDesc();
    sel.innerHTML = `<option value="">-- Pick a past session to copy --</option>`;
    workouts.forEach((w) => {
      const label = w.title ? `${w.date} — ${w.title} (${w.exercises.length} ex)` : `${w.date} — ${w.exercises.length} exercises`;
      const opt = document.createElement("option");
      opt.value = w.id;
      opt.textContent = label;
      sel.appendChild(opt);
    });
  }

  function renderExerciseCards() {
    const container = document.getElementById("exercise-cards");
    const exercises = state.draftWorkout.exercises;
    if (!exercises.length) {
      container.innerHTML = `<p class="hint-text">No exercises in this session yet. Add one below or load a past session.</p>`;
      return;
    }

    container.innerHTML = exercises.map((ex, idx) => {
      const last = getLastExerciseRecord(ex.name);
      const lastText = last
        ? `Last (${last.date}): ${last.weight || 0} ${last.unit || "lbs"} × ${last.sets}×${last.reps}`
        : "No previous log yet";

      return `
        <div class="ex-card" data-idx="${idx}">
          <div class="ex-top">
            <div>
              <div class="ex-name">${escapeHtml(ex.name)}</div>
              <div class="ex-last">${escapeHtml(lastText)}</div>
            </div>
            <div class="ex-actions">
              <button type="button" class="ex-move" data-action="up" data-idx="${idx}" ${idx === 0 ? "disabled" : ""} title="Move up" aria-label="Move up">&uarr;</button>
              <button type="button" class="ex-move" data-action="down" data-idx="${idx}" ${idx === exercises.length - 1 ? "disabled" : ""} title="Move down" aria-label="Move down">&darr;</button>
              <button type="button" class="ex-remove" data-action="remove" data-idx="${idx}" title="Remove exercise" aria-label="Remove exercise">&times;</button>
            </div>
          </div>
            <button type="button" class="ex-remove" data-action="remove" data-idx="${idx}" title="Remove exercise">&times;</button>
          </div>
          <div class="ex-inputs">
            <label class="field">
              <span>Weight</span>
              <div class="input-unit-wrap">
                <input type="number" inputmode="decimal" step="0.5" class="input ex-weight" data-idx="${idx}" value="${escapeHtml(ex.weight)}" placeholder="0" />
                <button type="button" class="unit-toggle ex-unit" data-idx="${idx}">${escapeHtml(ex.unit || "lbs")}</button>
              </div>
            </label>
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
      `;
    }).join("");
  }

  function renderGymTab() {
    document.getElementById("workout-date").value = state.draftWorkout.date || getLocalDateISO();
    document.getElementById("workout-title").value = state.draftWorkout.title || "";
    document.getElementById("workout-notes").value = state.draftWorkout.notes || "";
    renderSessionCopySelect();
    renderExerciseCards();
  }

  function addExerciseToDraft(name) {
    const clean = name.trim();
    if (!clean) return;
    const last = getLastExerciseRecord(clean);
    state.draftWorkout.exercises.push({
      name: clean,
      weight: last ? last.weight : "",
      unit: last ? last.unit : state.settings.defaultWeightUnit,
      sets: last ? last.sets : 3,
      reps: last ? last.reps : "10"
    });
    saveState();
    renderExerciseCards();
  }

  function loadSessionIntoDraft(workoutId, editMode = false) {
    const found = state.workouts.find((w) => w.id === workoutId);
    if (!found) return;
    editingWorkoutId = editMode ? found.id : null;
    state.draftWorkout = {
      date: editMode ? found.date : getLocalDateISO(),
      title: found.title || "",
      notes: editMode ? (found.notes || "") : "",
      exercises: (found.exercises || []).map((ex) => ({
        name: ex.name,
        weight: ex.weight,
        unit: ex.unit || state.settings.defaultWeightUnit,
        sets: ex.sets,
        reps: ex.reps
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

    if (!state.draftWorkout.exercises.length) {
      showToast("Add at least one exercise before saving.");
      return;
    }

    const cleanExercises = state.draftWorkout.exercises.map((ex) => ({
      name: ex.name.trim(),
      weight: ex.weight === "" ? 0 : Number(ex.weight),
      unit: ex.unit || state.settings.defaultWeightUnit,
      sets: Math.max(1, parseInt(ex.sets, 10) || 1),
      reps: String(ex.reps || "0").trim()
    }));

    if (editingWorkoutId) {
      const idx = state.workouts.findIndex((w) => w.id === editingWorkoutId);
      if (idx !== -1) {
        state.workouts[idx] = {
          ...state.workouts[idx],
          date,
          title,
          notes,
          exercises: cleanExercises
        };
      }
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
        exercises: cleanExercises,
        createdAt: Date.now()
      });
      showToast("Workout saved to history!");
    }

    state.draftWorkout.date = getLocalDateISO();
    state.draftWorkout.notes = "";
    saveState();
    renderGymTab();
  }

  // -------------------- TAB 2: VITALS LOGIC --------------------
  function renderLiveVitalsPreview() {
    const sys = document.getElementById("vitals-sys").value;
    const dia = document.getElementById("vitals-dia").value;
    const pulse = document.getElementById("vitals-pulse").value;
    const weightVal = document.getElementById("vitals-weight").value;
    const weightUnit = document.getElementById("vitals-weight-unit").textContent;
    const waistCm = document.getElementById("vitals-waist").value;
    const date = document.getElementById("vitals-date").value || getLocalDateISO();

    const hasInput = sys || dia || weightVal;
    const sample = hasInput
      ? { date, sys, dia, pulse, weightVal, weightUnit, waistCm }
      : getSortedVitalsDesc()[0];

    const container = document.getElementById("vitals-live-feedback");
    if (!sample) {
      container.innerHTML = `<p class="hint-text">Enter your blood pressure and/or weight above to see live health warnings and body-composition analysis.</p>`;
      return;
    }

    const alerts = analyzeVitalsEntry(sample);
    const { bpAvg, weightAvg } = getVitalsAverages(7);

    if (bpAvg) {
      alerts.push({
        title: `BP Average (Last ${bpAvg.count}): ${bpAvg.sys}/${bpAvg.dia} mmHg`,
        badge: bpAvg.cls ? bpAvg.cls.label : "Average",
        tier: bpAvg.cls ? bpAvg.cls.tier : "info",
        desc: bpAvg.pulse
          ? `Average pulse: ${bpAvg.pulse} bpm across your last ${bpAvg.count} BP logs.`
          : `Average across your last ${bpAvg.count} BP logs.`
      });
    }
    if (weightAvg) {
      alerts.push({
        title: `Weight Average (Last ${weightAvg.count}): ${weightAvg.val} ${weightAvg.unit}`,
        badge: `${weightAvg.count}-Log Avg`,
        tier: "info",
        desc: "Smooths out daily water and food fluctuations."
      });
    }

    if (!alerts.length) {
      container.innerHTML = `<p class="hint-text">Enter BP (Systolic/Diastolic) or Weight to analyze.</p>`;
      return;
    }

    container.innerHTML = alerts.map((a) => `
      <div class="alert-box ${a.tier}">
        <div class="alert-title">
          <span>${escapeHtml(a.title)}</span>
          <span class="pill pill-${a.tier}">${escapeHtml(a.badge)}</span>
        </div>
        <p class="alert-desc">${escapeHtml(a.desc)}</p>
      </div>
    `).join("");
  }

  function renderVitalsRecent() {
    const list = getSortedVitalsDesc().slice(0, 10);
    const el = document.getElementById("vitals-recent-list");
    if (!list.length) {
      el.innerHTML = `<p class="hint-text">No vitals logged yet.</p>`;
      return;
    }
    el.innerHTML = list.map((v) => {
      const bp = classifyBP(Number(v.sys), Number(v.dia));
      const bpBadge = bp ? `<span class="pill pill-${bp.tier}">${escapeHtml(bp.label)}</span>` : "";
      const bpText = v.sys && v.dia ? `${v.sys}/${v.dia} mmHg` : "No BP";
      const wtText = v.weightVal ? `${v.weightVal} ${v.weightUnit}` : "";
      const pulseText = v.pulse ? `HR ${v.pulse}` : "";
      const waistText = v.waistCm ? `Waist ${v.waistCm} cm` : "";

      return `
        <div class="log-item">
          <div class="log-head">
            <div class="log-title">${escapeHtml(v.date)} ${escapeHtml(v.time || "")}</div>
            ${bpBadge}
          </div>
          <div class="log-meta">${escapeHtml([bpText, wtText, pulseText, waistText].filter(Boolean).join(" • "))}</div>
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

    if (!sys && !dia && !weightVal) {
      showToast("Please enter Blood Pressure or Weight.");
      return;
    }

    const entry = {
      id: editingVitalsId || uid(),
      date,
      time,
      sys,
      dia,
      pulse,
      weightVal,
      weightUnit,
      waistCm,
      notes
    };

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

    ["vitals-sys", "vitals-dia", "vitals-pulse", "vitals-weight", "vitals-waist", "vitals-notes"].forEach((id) => {
      document.getElementById(id).value = "";
    });
    renderVitalsTab();
    renderProfileTab();
  }

  // -------------------- TAB 3: PROFILE LOGIC --------------------
  function updateHeightImperialHint() {
    const cm = Number(document.getElementById("prof-height").value);
    const hint = document.getElementById("prof-height-imperial");
    if (!cm) { hint.textContent = ""; return; }
    const totalInches = cm / 2.54;
    const ft = Math.floor(totalInches / 12);
    const inches = Math.round(totalInches % 12);
    hint.textContent = `≈ ${ft}' ${inches}" (${(cm / 100).toFixed(2)} m)`;
  }

  function renderProfileMetrics() {
    const stats = computeProfileStats();
    const body = classifyBodyStatus(stats);
    const isMale = state.profile.sex !== "female";

    let bmiGlobalCat = "—";
    let bmiAsianCat = "—";
    if (stats.bmi > 0) {
      if (stats.bmi < 18.5) {
        bmiGlobalCat = "Underweight";
        bmiAsianCat = "Underweight";
      } else if (stats.bmi < 23.0) {
        bmiGlobalCat = "Normal";
        bmiAsianCat = "Normal";
      } else if (stats.bmi < 25.0) {
        bmiGlobalCat = "Normal";
        bmiAsianCat = "Overweight (23–24.9)";
      } else if (stats.bmi < 30.0) {
        bmiGlobalCat = "Overweight";
        bmiAsianCat = "Obese I (25–29.9)";
      } else {
        bmiGlobalCat = "Obese";
        bmiAsianCat = "Obese II (>=30)";
      }
    }

    let bfCat = "Add Waist & Neck (cm)";
    if (stats.bodyFatPct !== null) {
      const bf = stats.bodyFatPct;
      if (isMale) {
        bfCat = bf < 6 ? "Essential" : bf < 14 ? "Athletic" : bf < 18 ? "Fitness" : bf < 22 ? "Acceptable" : "Elevated Fat";
      } else {
        bfCat = bf < 14 ? "Essential" : bf < 21 ? "Athletic" : bf < 25 ? "Fitness" : bf < 30 ? "Acceptable" : "Elevated Fat";
      }
    }

    let wtRangeSub = `Asian optimal (18.5–22.9): ${stats.healthyMinKg}–${stats.asianMaxKg} kg`;
    if (stats.weightKg > 0 && stats.asianMaxKg > 0) {
      const diffAsian = round1(stats.weightKg - stats.asianMaxKg);
      if (stats.weightKg < stats.healthyMinKg) {
        wtRangeSub += ` • Now: ${stats.weightKg} kg (${round1(stats.healthyMinKg - stats.weightKg)} kg below)`;
      } else if (diffAsian > 0) {
        wtRangeSub += ` • Now: ${stats.weightKg} kg (+${diffAsian} kg above Asian 22.9)`;
      } else {
        wtRangeSub += ` • Now: ${stats.weightKg} kg (Inside both ranges)`;
      }
    }

    const goalMap = {
      cut: "Fat Loss",
      recomp: "Body Recomp",
      maintain: "Maintain",
      bulk: "Lean Bulk"
    };
    const goalLabel = goalMap[state.profile.goal] || "Target";
    const paceStr = stats.weeklyKg > 0 ? `+${stats.weeklyKg} kg/wk` : `${stats.weeklyKg} kg/wk`;
    const asianWaistLimit = isMale ? 90 : 80;

    const latestBP = getSortedVitalsDesc().find((v) => Number(v.sys) > 0 && Number(v.dia) > 0);
    const bpInfo = latestBP ? classifyBP(Number(latestBP.sys), Number(latestBP.dia)) : null;
    const sodiumNote = bpInfo && bpInfo.tier !== "good"
      ? "BP elevated: aim <2,000 mg sodium/day"
      : "General sodium limit: <2,300 mg/day";

    const summaryBanner = body ? `
      <div class="alert-box ${body.tier}" style="grid-column: 1 / -1;">
        <div class="alert-title">
          <span>Summary (${stats.weightKg} kg / ${stats.weightLbs} lbs)</span>
          <span class="pill pill-${body.tier}">${escapeHtml(body.label)}</span>
        </div>
        <p class="alert-desc">${escapeHtml(body.note)}</p>
      </div>
    ` : "";

    const grid = document.getElementById("profile-metrics-grid");
    grid.innerHTML = `
      ${summaryBanner}
      <div class="metric-tile">
        <div class="metric-label">BMI (Global vs. Asian)</div>
        <div class="metric-val">${stats.bmi || "—"}</div>
        <div class="metric-sub">Global: ${bmiGlobalCat} • PH/Asian: ${bmiAsianCat}</div>
      </div>
      <div class="metric-tile">
        <div class="metric-label">Healthy Weight Range (kg)</div>
        <div class="metric-val">${stats.healthyMinKg} – ${stats.healthyMaxKg} kg</div>
        <div class="metric-sub">${escapeHtml(wtRangeSub)}</div>
      </div>
      <div class="metric-tile">
        <div class="metric-label">Waist-to-Height Ratio</div>
        <div class="metric-val">${stats.whtr ?? "—"}</div>
        <div class="metric-sub">Ideal waist: &lt;${stats.idealWaistCm} cm (&lt;0.50) • PH/Asian: &lt;${asianWaistLimit} cm</div>
      </div>
      <div class="metric-tile">
        <div class="metric-label">Est. Body Fat % (Navy)</div>
        <div class="metric-val">${stats.bodyFatPct !== null ? stats.bodyFatPct + "%" : "—"}</div>
        <div class="metric-sub">${escapeHtml(bfCat)} • Lifting zone: ${isMale ? "12–18%" : "20–26%"}</div>
      </div>
      <div class="metric-tile">
        <div class="metric-label">Lean &amp; Fat Mass / FFMI</div>
        <div class="metric-val">${stats.leanMassKg !== null ? `${stats.leanMassKg} kg lean` : "—"}</div>
        <div class="metric-sub">${stats.leanMassKg !== null ? `Fat: ${stats.fatMassKg} kg (${stats.fatMassLbs} lbs) • FFMI: ${stats.ffmi}` : "Needs Waist & Neck (cm)"}</div>
      </div>
      <div class="metric-tile">
        <div class="metric-label">BMR &amp; Maintenance (TDEE)</div>
        <div class="metric-val">${stats.bmr} / ${stats.tdee} kcal</div>
        <div class="metric-sub">Resting burn / Daily maintenance</div>
      </div>
      <div class="metric-tile">
        <div class="metric-label">Goal Calories (${goalLabel})</div>
        <div class="metric-val">${stats.targetCal} kcal/day</div>
        <div class="metric-sub">Delta: ${stats.calDelta >= 0 ? "+" : ""}${stats.calDelta} kcal • Pace: ${paceStr}</div>
      </div>
      <div class="metric-tile">
        <div class="metric-label">Daily Macros (P / C / F)</div>
        <div class="metric-val">${stats.proteinG}g / ${stats.carbG}g / ${stats.fatG}g</div>
        <div class="metric-sub">Protein ~2g/kg • Fat ~25% • Carbs for gym</div>
      </div>
      <div class="metric-tile">
        <div class="metric-label">Meal Protein &amp; Fiber</div>
        <div class="metric-val">~${stats.proteinPerMeal}g × 4 meals</div>
        <div class="metric-sub">Daily fiber target: ~${stats.fiberG}g/day</div>
      </div>
      <div class="metric-tile">
        <div class="metric-label">Hydration &amp; Sodium</div>
        <div class="metric-val">${stats.waterL} L/day</div>
        <div class="metric-sub">Gym days: ~${stats.gymWaterL} L • ${escapeHtml(sodiumNote)}</div>
      </div>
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
    document.getElementById("prof-waist").value = p.waistCm || "";
    document.getElementById("prof-neck").value = p.neckCm || "";
    document.getElementById("prof-hip").value = p.hipCm || "";
    document.getElementById("prof-activity").value = String(p.activity || 1.55);
    document.getElementById("prof-goal").value = p.goal || "recomp";
    document.getElementById("prof-hip-wrap").classList.toggle("hidden", p.sex !== "female");

    const syncEl = document.getElementById("prof-weight-sync-note");
    syncEl.textContent = p.weightSyncedDate
      ? `Synced from latest Tab 2 log (${p.weightSyncedDate}).`
      : "Auto-updates whenever you log weight in Tab 2.";

    document.getElementById("header-greeting").textContent = p.name
      ? `${p.name}'s Gym & Health Log`
      : "Personal Gym & Health Log";

    updateHeightImperialHint();
    renderProfileMetrics();
  }

  function saveProfile() {
    const p = state.profile;
    p.name = document.getElementById("prof-name").value.trim();
    p.age = Number(document.getElementById("prof-age").value) || 26;
    p.sex = document.getElementById("prof-sex").value;
    p.heightCm = Number(document.getElementById("prof-height").value) || 172;
    p.weightVal = Number(document.getElementById("prof-weight").value) || p.weightVal;
    p.weightUnit = document.getElementById("prof-weight-unit").textContent;
    p.waistCm = document.getElementById("prof-waist").value ? Number(document.getElementById("prof-waist").value) : "";
    p.neckCm = document.getElementById("prof-neck").value ? Number(document.getElementById("prof-neck").value) : "";
    p.hipCm = document.getElementById("prof-hip").value ? Number(document.getElementById("prof-hip").value) : "";
    p.activity = Number(document.getElementById("prof-activity").value) || 1.55;
    p.goal = document.getElementById("prof-goal").value;
    state.settings.defaultWeightUnit = document.getElementById("prof-pref-unit").value;

    saveState();
    renderProfileTab();
    showToast("Profile & targets updated!");
  }

  // -------------------- TAB 4: SLEEP LOGIC --------------------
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

  function renderSleepTab() {
    if (!editingSleepId) {
      document.getElementById("sleep-date").value = getLocalDateISO();
    }

    const sorted = getSortedSleepDesc();
    const last7 = sorted.slice(0, 7);
    const avg = last7.length
      ? round1(last7.reduce((s, x) => s + Number(x.hours), 0) / last7.length)
      : 0;

    const sumCard = document.getElementById("sleep-summary-card");
    if (!last7.length) {
      sumCard.innerHTML = `<h2>Sleep Recovery Summary</h2><p class="hint-text">Log your sleep to see your 7-day average and recovery status.</p>`;
    } else {
      const cls = classifySleep(avg);
      sumCard.innerHTML = `
        <div class="alert-box ${cls.tier}">
          <div class="alert-title">
            <span>Recent Average: ${avg} hrs / night</span>
            <span class="pill pill-${cls.tier}">${escapeHtml(cls.label)}</span>
          </div>
          <p class="alert-desc">${avg < 7 ? "Consistently getting <7 hours impairs muscle recovery and can push morning blood pressure higher." : "Great sleep consistency supporting strength gains and healthy blood pressure."}</p>
        </div>
      `;
    }

    const listEl = document.getElementById("sleep-recent-list");
    if (!sorted.length) {
      listEl.innerHTML = `<p class="hint-text">No sleep logs yet.</p>`;
      return;
    }

    listEl.innerHTML = sorted.slice(0, 10).map((s) => {
      const cls = classifySleep(Number(s.hours));
      const times = s.bedtime && s.waketime ? `(${s.bedtime} → ${s.waketime})` : "";
      return `
        <div class="log-item">
          <div class="log-head">
            <div class="log-title">${escapeHtml(s.date)} — ${s.hours} hrs</div>
            <span class="pill pill-${cls.tier}">${escapeHtml(cls.label)}</span>
          </div>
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

    if (!hours || hours <= 0 || hours > 24) {
      showToast("Enter valid hours slept (0.5–24).");
      return;
    }

    const entry = {
      id: editingSleepId || uid(),
      date,
      bedtime,
      waketime,
      hours: round1(hours),
      quality: sleepQualitySelection,
      notes
    };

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
    document.getElementById("sleep-hours").value = "";
    document.getElementById("sleep-notes").value = "";
    renderSleepTab();
  }

  // -------------------- TAB 5: SVG CHARTS & TRENDS --------------------
  function renderLineChartSVG(containerId, seriesList, options = {}) {
    const el = document.getElementById(containerId);
    const allPts = seriesList.flatMap((s) => s.points);
    if (!allPts.length) {
      el.innerHTML = `<p class="hint-text">Not enough data yet. Log at least 2 entries to view trend.</p>`;
      return;
    }

    const W = 360;
    const H = 175;
    const padL = 36;
    const padR = 14;
    const padT = 14;
    const padB = 26;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const ys = allPts.map((p) => p.y);
    if (options.refLine !== undefined) ys.push(options.refLine);
    let minY = Math.min(...ys);
    let maxY = Math.max(...ys);
    if (minY === maxY) { minY -= 5; maxY += 5; }
    const padRange = (maxY - minY) * 0.12;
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

    const linesSvg = seriesList.map((s) => {
      if (!s.points.length) return "";
      const coords = s.points.map((p, i) => `${mapX(i, s.points.length)},${mapY(p.y)}`);
      const poly = s.points.length > 1
        ? `<polyline fill="none" stroke="${s.color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" points="${coords.join(" ")}" />`
        : "";
      const dots = s.points.map((p, i) => {
        const cx = mapX(i, s.points.length);
        const cy = mapY(p.y);
        return `<circle cx="${cx}" cy="${cy}" r="3.6" fill="${s.color}"><title>${escapeHtml(p.label)}: ${p.y}</title></circle>`;
      }).join("");
      return poly + dots;
    }).join("");

    const firstSeries = seriesList.find((s) => s.points.length) || { points: [] };
    const xFirst = firstSeries.points[0]?.label || "";
    const xLast = firstSeries.points[firstSeries.points.length - 1]?.label || "";
    const xLabels = maxCount > 1
      ? `<text x="${padL}" y="${H - 6}" font-size="9" fill="var(--muted)">${escapeHtml(xFirst)}</text>
         <text x="${W - padR}" y="${H - 6}" text-anchor="end" font-size="9" fill="var(--muted)">${escapeHtml(xLast)}</text>`
      : `<text x="${padL + plotW / 2}" y="${H - 6}" text-anchor="middle" font-size="9" fill="var(--muted)">${escapeHtml(xFirst)}</text>`;

    const legend = seriesList.map((s) =>
      `<span><span class="legend-dot" style="background:${s.color}"></span>${escapeHtml(s.name)}</span>`
    ).join("");

    el.innerHTML = `
      <svg class="chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
        ${gridSvg}
        ${refSvg}
        ${linesSvg}
        ${xLabels}
      </svg>
      <div class="chart-legend">${legend}</div>
    `;
  }

  function renderTrends() {
    try {
      const now = Date.now();
      const weekAgoISO = getLocalDateISO(new Date(now - 7 * 86400000));
      const workouts7d = state.workouts.filter((w) => w.date >= weekAgoISO).length;

      const vitalsDesc = getSortedVitalsDesc();
      const latestWeight = vitalsDesc.find((v) => Number(v.weightVal) > 0);
      const latestBP = vitalsDesc.find((v) => Number(v.sys) > 0 && Number(v.dia) > 0);
      const bpInfo = latestBP ? classifyBP(Number(latestBP.sys), Number(latestBP.dia)) : null;

      const sleep7 = getSortedSleepDesc().slice(0, 7);
      const sleepAvg = sleep7.length
        ? round1(sleep7.reduce((s, x) => s + Number(x.hours), 0) / sleep7.length)
        : null;

      const { bpAvg, weightAvg } = getVitalsAverages(7);

      document.getElementById("trends-snapshot").innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Workouts (Last 7 Days)</div>
          <div class="metric-val">${workouts7d} sessions</div>
          <div class="metric-sub">Total saved: ${state.workouts.length}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Latest Weight</div>
          <div class="metric-val">${latestWeight ? `${latestWeight.weightVal} ${latestWeight.weightUnit}` : `${state.profile.weightVal} ${state.profile.weightUnit}`}</div>
          <div class="metric-sub">${latestWeight ? latestWeight.date : "Profile baseline"}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Latest Blood Pressure</div>
          <div class="metric-val">${latestBP ? `${latestBP.sys}/${latestBP.dia}` : "—"}</div>
          <div class="metric-sub">${bpInfo ? escapeHtml(bpInfo.label) : "No BP logged"}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">7-Day Sleep Avg</div>
          <div class="metric-val">${sleepAvg !== null ? `${sleepAvg} hrs` : "—"}</div>
          <div class="metric-sub">${sleepAvg !== null ? (sleepAvg >= 7 ? "Good recovery" : "Needs more rest") : "No sleep logged"}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Weight Avg (Last ${weightAvg ? weightAvg.count : 0})</div>
          <div class="metric-val">${weightAvg ? `${weightAvg.val} ${weightAvg.unit}` : "—"}</div>
          <div class="metric-sub">Smooths daily water swings</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">BP Avg (Last ${bpAvg ? bpAvg.count : 0})</div>
          <div class="metric-val">${bpAvg ? `${bpAvg.sys}/${bpAvg.dia}` : "—"}</div>
          <div class="metric-sub">${bpAvg?.cls ? escapeHtml(bpAvg.cls.label) : "No BP logged"}</div>
        </div>
      `;

      const allExNames = new Set(DEFAULT_EXERCISES);
      state.workouts.forEach((w) => (w.exercises || []).forEach((e) => allExNames.add(e.name)));
      const sel = document.getElementById("strength-chart-select");
      const prevSel = sel.value || "Incline Bench Press";
      sel.innerHTML = [...allExNames].map((n) => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join("");
      if ([...allExNames].includes(prevSel)) sel.value = prevSel;

      renderStrengthChart();

      const prefUnit = state.settings.defaultWeightUnit;
      const weightPts = [...state.vitals]
        .filter((v) => Number(v.weightVal) > 0)
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(-20)
        .map((v) => ({
          label: v.date.slice(5),
          y: round1(prefUnit === "lbs" ? toLbs(Number(v.weightVal), v.weightUnit || "lbs") : toKg(Number(v.weightVal), v.weightUnit || "lbs"))
        }));
      renderLineChartSVG("chart-weight", [{ name: `Weight (${prefUnit})`, color: "var(--accent)", points: weightPts }]);

      const bpEntries = [...state.vitals]
        .filter((v) => Number(v.sys) > 0 && Number(v.dia) > 0)
        .sort((a, b) => `${a.date}T${a.time || ""}`.localeCompare(`${b.date}T${b.time || ""}`))
        .slice(-20);
      renderLineChartSVG("chart-bp", [
        { name: "Systolic", color: "var(--danger)", points: bpEntries.map((v) => ({ label: v.date.slice(5), y: Number(v.sys) })) },
        { name: "Diastolic", color: "var(--info)", points: bpEntries.map((v) => ({ label: v.date.slice(5), y: Number(v.dia) })) }
      ], { refLine: 120 });

      const sleepPts = [...state.sleep]
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(-20)
        .map((s) => ({ label: s.date.slice(5), y: Number(s.hours) }));
      renderLineChartSVG("chart-sleep", [{ name: "Hours Slept", color: "var(--info)", points: sleepPts }], { refLine: 7 });
    } catch (err) {
      document.getElementById("trends-snapshot").innerHTML = `
        <div class="alert-box danger" style="grid-column: 1 / -1;">
          <div class="alert-title"><span>Trends Error</span></div>
          <p class="alert-desc">${escapeHtml(err.message || String(err))}</p>
        </div>
      `;
    }
  }

  function renderStrengthChart() {
    const exName = document.getElementById("strength-chart-select").value;
    const prefUnit = state.settings.defaultWeightUnit;
    const target = exName.toLowerCase();

    const ptsWeight = [];
    const pts1RM = [];

    [...state.workouts]
      .sort((a, b) => a.date.localeCompare(b.date))
      .forEach((w) => {
        const match = (w.exercises || []).find((e) => e.name.toLowerCase() === target);
        if (match && Number(match.weight) > 0) {
          const wt = prefUnit === "lbs"
            ? toLbs(Number(match.weight), match.unit || "lbs")
            : toKg(Number(match.weight), match.unit || "lbs");
          const { maxReps } = parseReps(match.reps, match.sets);
          ptsWeight.push({ label: w.date.slice(5), y: round1(wt) });
          pts1RM.push({ label: w.date.slice(5), y: round1(estimate1RM(wt, maxReps || 1)) });
        }
      });

    renderLineChartSVG("chart-strength", [
      { name: `Working Weight (${prefUnit})`, color: "var(--accent)", points: ptsWeight.slice(-20) },
      { name: `Est. 1RM (${prefUnit})`, color: "var(--info)", points: pts1RM.slice(-20) }
    ]);
  }

  // -------------------- TAB 6: HISTORY & EXCEL EXPORT --------------------
  function buildExcelWorkbook() {
    if (typeof XLSX === "undefined") {
      throw new Error("Excel library not loaded yet. Connect once online to cache it.");
    }

    const wb = XLSX.utils.book_new();

    // Sheet 1: Workouts
    const workoutRows = [];
    getSortedWorkoutsDesc().forEach((w) => {
      (w.exercises || []).forEach((ex) => {
        const { totalReps, maxReps } = parseReps(ex.reps, ex.sets);
        const wt = Number(ex.weight) || 0;
        workoutRows.push({
          Date: w.date,
          Session_Label: w.title || "",
          Exercise: ex.name,
          Weight: wt,
          Unit: ex.unit || "lbs",
          Sets: ex.sets,
          Reps: ex.reps,
          Total_Reps: totalReps,
          Volume: Math.round(wt * totalReps),
          Est_1RM: round1(estimate1RM(wt, maxReps || 1)),
          Session_Notes: w.notes || ""
        });
      });
    });
    if (!workoutRows.length) {
      workoutRows.push({ Date: "", Session_Label: "", Exercise: "No workouts logged yet", Weight: "", Unit: "", Sets: "", Reps: "", Total_Reps: "", Volume: "", Est_1RM: "", Session_Notes: "" });
    }
    const wsWorkouts = XLSX.utils.json_to_sheet(workoutRows);
    wsWorkouts["!cols"] = [{ wch: 12 }, { wch: 18 }, { wch: 22 }, { wch: 9 }, { wch: 6 }, { wch: 6 }, { wch: 11 }, { wch: 11 }, { wch: 10 }, { wch: 10 }, { wch: 32 }];
    XLSX.utils.book_append_sheet(wb, wsWorkouts, "Workouts");

    // Sheet 2: BP & Weight
    const vitalsRows = getSortedVitalsDesc().map((v) => {
      const bp = classifyBP(Number(v.sys), Number(v.dia));
      const stats = Number(v.weightVal) > 0 ? computeProfileStats(v.weightVal, v.weightUnit, v.waistCm) : null;
      const body = stats ? classifyBodyStatus(stats) : null;
      return {
        Date: v.date,
        Time: v.time || "",
        Systolic_mmHg: v.sys || "",
        Diastolic_mmHg: v.dia || "",
        Pulse_bpm: v.pulse || "",
        BP_Status: bp ? bp.label : "",
        Weight: v.weightVal || "",
        Weight_Unit: v.weightVal ? (v.weightUnit || "lbs") : "",
        Waist_cm: v.waistCm || "",
        BMI: stats ? stats.bmi : "",
        Body_Status: body ? body.label : "",
        Notes: v.notes || ""
      };
    });
    if (!vitalsRows.length) {
      vitalsRows.push({ Date: "", Time: "", Systolic_mmHg: "", Diastolic_mmHg: "", Pulse_bpm: "", BP_Status: "No vitals logged yet", Weight: "", Weight_Unit: "", Waist_cm: "", BMI: "", Body_Status: "", Notes: "" });
    }
    const wsVitals = XLSX.utils.json_to_sheet(vitalsRows);
    wsVitals["!cols"] = [{ wch: 12 }, { wch: 8 }, { wch: 14 }, { wch: 14 }, { wch: 10 }, { wch: 28 }, { wch: 9 }, { wch: 11 }, { wch: 10 }, { wch: 8 }, { wch: 32 }, { wch: 28 }];
    XLSX.utils.book_append_sheet(wb, wsVitals, "BP_and_Weight");

    // Sheet 3: Sleep
    const sleepRows = getSortedSleepDesc().map((s) => ({
      Date: s.date,
      Bedtime: s.bedtime || "",
      Wake_Time: s.waketime || "",
      Hours_Slept: s.hours,
      Quality_1_to_5: s.quality || "",
      Status: classifySleep(Number(s.hours)).label,
      Notes: s.notes || ""
    }));
    if (!sleepRows.length) {
      sleepRows.push({ Date: "", Bedtime: "", Wake_Time: "", Hours_Slept: "", Quality_1_to_5: "", Status: "No sleep logs yet", Notes: "" });
    }
    const wsSleep = XLSX.utils.json_to_sheet(sleepRows);
    wsSleep["!cols"] = [{ wch: 12 }, { wch: 10 }, { wch: 10 }, { wch: 12 }, { wch: 14 }, { wch: 24 }, { wch: 30 }];
    XLSX.utils.book_append_sheet(wb, wsSleep, "Sleep");

    // Sheet 4: Profile Summary
    const stats = computeProfileStats();
    const body = classifyBodyStatus(stats);
    const p = state.profile;
    const profileRows = [
      { Metric: "Name", Value: p.name || "Personal" },
      { Metric: "Age", Value: p.age },
      { Metric: "Sex", Value: p.sex },
      { Metric: "Height (cm)", Value: p.heightCm },
      { Metric: `Current Weight (${p.weightUnit})`, Value: p.weightVal },
      { Metric: "Current Weight (kg)", Value: stats.weightKg },
      { Metric: "Healthy Weight Range Global (kg)", Value: `${stats.healthyMinKg} - ${stats.healthyMaxKg}` },
      { Metric: "Healthy Weight Range Asian (kg)", Value: `${stats.healthyMinKg} - ${stats.asianMaxKg}` },
      { Metric: "Waist (cm)", Value: p.waistCm || "" },
      { Metric: "Neck (cm)", Value: p.neckCm || "" },
      { Metric: "BMI", Value: stats.bmi },
      { Metric: "Waist-to-Height Ratio", Value: stats.whtr ?? "" },
      { Metric: "Estimated Body Fat % (Navy)", Value: stats.bodyFatPct ?? "" },
      { Metric: "Lean Mass (kg) / FFMI", Value: stats.leanMassKg !== null ? `${stats.leanMassKg} kg (FFMI ${stats.ffmi})` : "" },
      { Metric: "Body Composition Status", Value: body ? body.label : "" },
      { Metric: "BMR (kcal/day)", Value: stats.bmr },
      { Metric: "Maintenance TDEE (kcal/day)", Value: stats.tdee },
      { Metric: "Goal", Value: p.goal },
      { Metric: "Target Daily Calories", Value: stats.targetCal },
      { Metric: "Daily Macros (P / C / F)", Value: `${stats.proteinG}g / ${stats.carbG}g / ${stats.fatG}g` },
      { Metric: "Target Daily Fiber (g)", Value: stats.fiberG },
      { Metric: "Target Water (L/day)", Value: stats.waterL }
    ];
    const wsProfile = XLSX.utils.json_to_sheet(profileRows);
    wsProfile["!cols"] = [{ wch: 34 }, { wch: 38 }];
    XLSX.utils.book_append_sheet(wb, wsProfile, "Profile_Summary");

    return wb;
  }

  function downloadExcel() {
    try {
      const wb = buildExcelWorkbook();
      const filename = `IronVital_Log_${getLocalDateISO()}.xlsx`;
      XLSX.writeFile(wb, filename);
      showToast(`Exported ${filename}`);
    } catch (err) {
      showToast(err.message || "Excel export failed.");
    }
  }

  async function shareExcel() {
    try {
      const wb = buildExcelWorkbook();
      const filename = `IronVital_Log_${getLocalDateISO()}.xlsx`;
      const data = XLSX.write(wb, { bookType: "xlsx", type: "array" });
      const file = new File([data], filename, {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ title: "IronVital Export", files: [file] });
      } else {
        downloadExcel();
      }
    } catch (err) {
      if (err?.name !== "AbortError") showToast("Share canceled or unavailable.");
    }
  }

  function renderHistory() {
    const items = [];
    if (historyFilter === "all" || historyFilter === "workout") {
      state.workouts.forEach((w) => {
        items.push({ type: "workout", date: w.date, sortKey: `${w.date}T23:59`, data: w });
      });
    }
    if (historyFilter === "all" || historyFilter === "vitals") {
      state.vitals.forEach((v) => {
        items.push({ type: "vitals", date: v.date, sortKey: `${v.date}T${v.time || "12:00"}`, data: v });
      });
    }
    if (historyFilter === "all" || historyFilter === "sleep") {
      state.sleep.forEach((s) => {
        items.push({ type: "sleep", date: s.date, sortKey: `${s.date}T07:00`, data: s });
      });
    }

    items.sort((a, b) => b.sortKey.localeCompare(a.sortKey));
    document.getElementById("history-count").textContent = `${items.length} entries`;

    const el = document.getElementById("history-list");
    if (!items.length) {
      el.innerHTML = `<p class="hint-text">No entries matching this filter yet.</p>`;
      return;
    }

    el.innerHTML = items.map((item) => {
      if (item.type === "workout") {
        const w = item.data;
        const summary = (w.exercises || [])
          .map((e) => `${e.name} (${e.weight}${e.unit}×${e.sets}×${e.reps})`)
          .join(", ");
        return `
          <div class="log-item">
            <div class="log-head">
              <div class="log-title">${escapeHtml(w.date)} ${w.title ? `— ${escapeHtml(w.title)}` : ""}</div>
              <span class="pill pill-good">Workout</span>
            </div>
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
      if (item.type === "vitals") {
        const v = item.data;
        const bp = classifyBP(Number(v.sys), Number(v.dia));
        return `
          <div class="log-item">
            <div class="log-head">
              <div class="log-title">${escapeHtml(v.date)} ${escapeHtml(v.time || "")}</div>
              <span class="pill pill-${bp ? bp.tier : "info"}">${bp ? escapeHtml(bp.label) : "Vitals"}</span>
            </div>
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
          <div class="log-head">
            <div class="log-title">${escapeHtml(s.date)} — ${s.hours} hrs</div>
            <span class="pill pill-${cls.tier}">Sleep</span>
          </div>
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

  // -------------------- Event Bindings --------------------
  function bindEvents() {
    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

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

    document.querySelectorAll("[data-timer]").forEach((b) => {
      b.addEventListener("click", () => startTimer(Number(b.dataset.timer)));
    });
    document.getElementById("btn-timer-stop").addEventListener("click", () => stopTimer(false));

    const exList = document.getElementById("exercise-cards");
    exList.addEventListener("input", (e) => {
      const idx = Number(e.target.dataset.idx);
      if (!Number.isInteger(idx) || !state.draftWorkout.exercises[idx]) return;
      if (e.target.classList.contains("ex-weight")) state.draftWorkout.exercises[idx].weight = e.target.value;
      if (e.target.classList.contains("ex-sets")) state.draftWorkout.exercises[idx].sets = e.target.value;
      if (e.target.classList.contains("ex-reps")) state.draftWorkout.exercises[idx].reps = e.target.value;
      saveState();
    });
    exList.addEventListener("click", (e) => {
      const btn = e.target.closest("button");
      if (!btn) return;
      const idx = Number(btn.dataset.idx);
      const list = state.draftWorkout.exercises;
      if (!Number.isInteger(idx) || !list[idx]) return;

      const action = btn.dataset.action;
      if (action === "up" && idx > 0) {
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
      } else if (btn.classList.contains("ex-unit")) {
        const cur = list[idx].unit || "lbs";
        list[idx].unit = cur === "lbs" ? "kg" : "lbs";
        saveState();
        renderExerciseCards();
      }
    });

    document.getElementById("workout-date").addEventListener("change", (e) => {
      state.draftWorkout.date = e.target.value;
      saveState();
    });
    document.getElementById("workout-title").addEventListener("input", (e) => {
      state.draftWorkout.title = e.target.value;
      saveState();
    });
    document.getElementById("workout-notes").addEventListener("input", (e) => {
      state.draftWorkout.notes = e.target.value;
      saveState();
    });

    document.getElementById("btn-quick-add").addEventListener("click", () => {
      const sel = document.getElementById("quick-add-select");
      if (!sel.value) return;
      addExerciseToDraft(sel.value);
      sel.value = "";
    });
    document.getElementById("btn-add-custom").addEventListener("click", () => {
      const inp = document.getElementById("custom-exercise-input");
      if (!inp.value.trim()) return;
      addExerciseToDraft(inp.value);
      inp.value = "";
    });

    document.getElementById("btn-load-session").addEventListener("click", () => {
      const id = document.getElementById("session-copy-select").value;
      if (!id) { showToast("Select a past session first."); return; }
      loadSessionIntoDraft(id, false);
    });
    document.getElementById("btn-reset-draft").addEventListener("click", () => {
      editingWorkoutId = null;
      document.getElementById("editing-workout-badge").classList.add("hidden");
      document.getElementById("btn-cancel-edit-workout").classList.add("hidden");
      document.getElementById("btn-save-workout").textContent = "Save Workout Session";
      state.draftWorkout = {
        date: getLocalDateISO(),
        title: "",
        notes: "",
        exercises: makeDefaultDraft(state.settings.defaultWeightUnit)
      };
      saveState();
      renderGymTab();
      showToast("Reset to default 7 exercises.");
    });
    document.getElementById("btn-cancel-edit-workout").addEventListener("click", () => {
      editingWorkoutId = null;
      document.getElementById("editing-workout-badge").classList.add("hidden");
      document.getElementById("btn-cancel-edit-workout").classList.add("hidden");
      document.getElementById("btn-save-workout").textContent = "Save Workout Session";
      state.draftWorkout.date = getLocalDateISO();
      state.draftWorkout.notes = "";
      saveState();
      renderGymTab();
    });
    document.getElementById("btn-save-workout").addEventListener("click", saveWorkoutSession);

    ["vitals-sys", "vitals-dia", "vitals-pulse", "vitals-weight", "vitals-waist", "vitals-date"].forEach((id) => {
      document.getElementById(id).addEventListener("input", renderLiveVitalsPreview);
    });
    document.getElementById("vitals-weight-unit").addEventListener("click", (e) => {
      e.target.textContent = e.target.textContent === "lbs" ? "kg" : "lbs";
      renderLiveVitalsPreview();
    });
    document.getElementById("btn-save-vitals").addEventListener("click", saveVitals);
    document.getElementById("btn-cancel-edit-vitals").addEventListener("click", () => {
      editingVitalsId = null;
      document.getElementById("editing-vitals-badge").classList.add("hidden");
      document.getElementById("btn-cancel-edit-vitals").classList.add("hidden");
      document.getElementById("btn-save-vitals").textContent = "Save Daily Log";
      renderVitalsTab();
    });

    document.getElementById("prof-sex").addEventListener("change", (e) => {
      document.getElementById("prof-hip-wrap").classList.toggle("hidden", e.target.value !== "female");
    });
    document.getElementById("prof-height").addEventListener("input", updateHeightImperialHint);
    document.getElementById("prof-weight-unit").addEventListener("click", (e) => {
      const inp = document.getElementById("prof-weight");
      const val = Number(inp.value);
      const cur = e.target.textContent;
      const next = cur === "lbs" ? "kg" : "lbs";
      e.target.textContent = next;
      if (val > 0) inp.value = round1(next === "kg" ? lbsToKg(val) : kgToLbs(val));
    });
    document.getElementById("btn-save-profile").addEventListener("click", saveProfile);

    document.getElementById("sleep-bedtime").addEventListener("change", autoComputeSleepHours);
    document.getElementById("sleep-waketime").addEventListener("change", autoComputeSleepHours);
    document.querySelectorAll("#sleep-quality-row .qual-btn").forEach((b) => {
      b.addEventListener("click", () => {
        sleepQualitySelection = Number(b.dataset.q);
        document.querySelectorAll("#sleep-quality-row .qual-btn").forEach((x) => x.classList.toggle("active", x === b));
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

    document.getElementById("strength-chart-select").addEventListener("change", renderStrengthChart);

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
      showToast("JSON backup downloaded.");
    });
    document.getElementById("input-import-json").addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          if (!parsed || typeof parsed !== "object" || !parsed.profile) throw new Error("Invalid backup file.");
          localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
          state = loadState();
          syncProfileFromVitals();
          saveState();
          applyTheme(state.settings.theme);
          renderAll();
          showToast("Backup restored!");
        } catch {
          showToast("Could not restore JSON backup.");
        }
      };
      reader.readAsText(file);
      e.target.value = "";
    });
    document.getElementById("btn-reset-all").addEventListener("click", () => {
      if (!confirm("Delete ALL workouts, vitals, sleep logs, and profile data on this device?")) return;
      if (!confirm("Final confirmation: export an Excel or JSON backup first? Press OK to erase everything.")) return;
      localStorage.removeItem(STORAGE_KEY);
      state = defaultState();
      saveState();
      applyTheme(state.settings.theme);
      renderAll();
      showToast("All local data reset.");
    });

    document.getElementById("history-filter-bar").addEventListener("click", (e) => {
      if (!e.target.dataset.filter) return;
      historyFilter = e.target.dataset.filter;
      document.querySelectorAll("#history-filter-bar .chip-btn").forEach((b) => {
        b.classList.toggle("active", b.dataset.filter === historyFilter);
      });
      renderHistory();
    });

    document.addEventListener("click", (e) => {
      const t = e.target;

      if (t.dataset.copyWorkout) {
        loadSessionIntoDraft(t.dataset.copyWorkout, false);
        switchTab("gym");
      } else if (t.dataset.editWorkout) {
        loadSessionIntoDraft(t.dataset.editWorkout, true);
        switchTab("gym");
      } else if (t.dataset.delWorkout) {
        if (!confirm("Delete this workout session?")) return;
        state.workouts = state.workouts.filter((w) => w.id !== t.dataset.delWorkout);
        saveState();
        renderSessionCopySelect();
        renderHistory();
        showToast("Workout deleted.");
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
        renderVitalsTab();
        renderProfileTab();
        renderHistory();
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
        document.querySelectorAll("#sleep-quality-row .qual-btn").forEach((x) => {
          x.classList.toggle("active", Number(x.dataset.q) === sleepQualitySelection);
        });
        document.getElementById("editing-sleep-badge").classList.remove("hidden");
        document.getElementById("btn-cancel-edit-sleep").classList.remove("hidden");
        document.getElementById("btn-save-sleep").textContent = "Update Sleep Log";
        switchTab("sleep");
      } else if (t.dataset.delSleep) {
        if (!confirm("Delete this sleep log?")) return;
        state.sleep = state.sleep.filter((x) => x.id !== t.dataset.delSleep);
        saveState();
        renderSleepTab();
        renderHistory();
        showToast("Sleep log deleted.");
      }
    });

    window.addEventListener("online", updateOnlineStatus);
    window.addEventListener("offline", updateOnlineStatus);
  }

  function renderAll() {
    renderGymTab();
    renderVitalsTab();
    renderProfileTab();
    renderSleepTab();
    renderHistory();
  }

  // -------------------- Service Worker & Boot --------------------
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js", { scope: "./" }).catch(() => {});
    });
  }

  applyTheme(state.settings.theme);
  updateOnlineStatus();
  bindEvents();
  renderAll();
})();
