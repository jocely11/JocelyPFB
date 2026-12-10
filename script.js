// =========================
// WELLNEST SCRIPT
// =========================
(() => {
"use strict";

// ---------- Constants ----------
const KEYS = {
    history: "wellnestHistory",
    factors: "stressFactors",
    tasks: "academicTasks",
    reflections: "wellnestReflections",
    legacyReflection: "weeklyReflection",
    care: "wellnestCareDone",
    lastExport: "wellnestLastExport"
};

const BACKUP_VERSION = 1;
const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const WORKLOADS = ["Low", "Medium", "High"];
const TASK_TYPES = ["Assignment", "Exam", "Project", "Presentation"];

const MOODS = {
    5: { emoji: "😄", label: "Great" },
    4: { emoji: "🙂", label: "Good" },
    3: { emoji: "😐", label: "Okay" },
    2: { emoji: "😔", label: "Low" },
    1: { emoji: "😢", label: "Very Low" }
};

const LABEL_TO_SCORE = { great: 5, good: 4, okay: 3, low: 2, "very low": 1 };

const PAGES = {
    home:       { title: () => greetingText(), subtitle: "Take a small step today for a healthier, happier you." },
    checkin:    { title: () => "Daily Check-In", subtitle: "Take a moment to check in with yourself." },
    wellness:   { title: () => "My Wellness", subtitle: "Understand your patterns over time." },
    feelings:   { title: () => "Why Am I Feeling This?", subtitle: "Name a feeling and explore what might be behind it." },
    stressmap:  { title: () => "Stress Map", subtitle: "See which factors show up most often." },
    academic:   { title: () => "Academic Tracker", subtitle: "Keep track of deadlines and the pressure they bring." },
    selfcare:   { title: () => "Self Care", subtitle: "A small step for you today 🌱" },
    reflection: { title: () => "Weekly Reflection", subtitle: "Look back on your week with kindness." },
    resources:  { title: () => "Resources", subtitle: "Support is available whenever you need it." },
    backup:     { title: () => "Data & Backup", subtitle: "Save your data to a file on your device, or restore it." }
};

const FACTOR_TIPS = {
    "Assignments": "Break the assignment into small steps and start with just 15 minutes.",
    "Exams": "Plan short study blocks with breaks, and prioritise sleep before the exam.",
    "Presentations": "Rehearse out loud a few times; nerves often ease with familiarity.",
    "Lack of Sleep": "Try a fixed bedtime and keep screens away for 30 minutes before sleep.",
    "Social Life": "Reach out to one person you trust. Quality matters more than quantity.",
    "Family": "It may help to talk to someone neutral, such as a counselor or a mentor.",
    "Financial Concerns": "Campus financial aid offices or advisors may know options you haven't heard of."
};

// ---------- Helpers ----------
const $ = id => document.getElementById(id);

function load(key, fallback) {
    try {
        const v = JSON.parse(localStorage.getItem(key));
        return v === null || v === undefined ? fallback : v;
    } catch (e) {
        return fallback;
    }
}

function save(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
        return true;
    } catch (e) {
        toast("⚠️ Could not save data (browser storage unavailable).");
        return false;
    }
}

function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
}

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

const pad = n => String(n).padStart(2, "0");
const toISO = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayISO = () => toISO(new Date());

function parseISO(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d);
}

function shortDate(iso) {
    return parseISO(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function daysUntil(iso) {
    const today = parseISO(todayISO());
    return Math.round((parseISO(iso) - today) / 86400000);
}

const avg = (arr, fn) => arr.reduce((s, x) => s + fn(x), 0) / arr.length;

function greetingText() {
    const h = new Date().getHours();
    if (h < 12) return "Good Morning 🌱";
    if (h < 18) return "Good Afternoon ☀️";
    return "Good Evening 🌙";
}

let toastTimer;
function toast(msg) {
    const t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
}

// ---------- Data access ----------
const clamp = (n, min, max, fb) => {
    n = Number(n);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fb;
};
const clip = (v, n) => String(v ?? "").slice(0, n);

function normalizeEntry(e) {
    let score = Number(e.moodScore);
    if (!score) {
        // data lama menyimpan teks seperti "😄 Great"
        const label = String(e.mood || "").replace(/[^\w\s]/g, "").trim().toLowerCase();
        score = LABEL_TO_SCORE[label] || 3;
    }
    let iso = /^\d{4}-\d{2}-\d{2}$/.test(e.date) ? e.date : null;
    if (!iso) {
        const d = new Date(e.date);
        iso = isNaN(d) ? todayISO() : toISO(d);
    }
    return {
        id: e.id || uid(),
        date: iso,
        moodScore: Math.round(clamp(score, 1, 5, 3)),
        stress: Math.round(clamp(e.stress, 1, 5, 3)),
        energy: Math.round(clamp(e.energy, 1, 5, 3)),
        sleep: clamp(e.sleep, 0, 24, 0),
        journal: clip(e.journal, 2000)
    };
}

function getHistory() {
    const raw = load(KEYS.history, []);
    return (Array.isArray(raw) ? raw : [])
        .map(normalizeEntry)
        .sort((a, b) => a.date.localeCompare(b.date));
}

function normalizeFactor(f) {
    if (typeof f === "string") f = { factor: f };
    return {
        id: f.id || uid(),
        factor: clip(f.factor, 40),
        feeling: clip(f.feeling, 30),
        date: ISO_RE.test(f.date) ? f.date : todayISO()
    };
}

function normalizeTask(t) {
    return {
        id: t.id || uid(),
        name: clip(t.name || "Untitled", 80),
        type: TASK_TYPES.includes(t.type) ? t.type : "Assignment",
        deadline: ISO_RE.test(t.deadline) ? t.deadline : todayISO(),
        workload: WORKLOADS.includes(t.workload) ? t.workload : "Low",
        done: !!t.done
    };
}

const asArray = v => (Array.isArray(v) ? v : []);
const isObj = v => v && typeof v === "object" && !Array.isArray(v);

const getFactors = () => asArray(load(KEYS.factors, [])).map(normalizeFactor);

function getTasks() {
    return asArray(load(KEYS.tasks, [])).filter(isObj).map(normalizeTask);
}

function getReflections() {
    const raw = load(KEYS.reflections, []);
    return Array.isArray(raw) ? raw : [];
}

function migrateLegacy() {
    // simpan versi yang sudah dinormalisasi sekali saja
    if (localStorage.getItem(KEYS.history)) save(KEYS.history, getHistory());
    if (localStorage.getItem(KEYS.tasks)) save(KEYS.tasks, getTasks());
    if (localStorage.getItem(KEYS.factors)) save(KEYS.factors, getFactors());

    const old = localStorage.getItem(KEYS.legacyReflection);
    if (old && old.trim() && getReflections().length === 0) {
        save(KEYS.reflections, [{ id: uid(), date: todayISO(), text: old.replace(/^"|"$/g, "") }]);
    }
    if (old !== null) localStorage.removeItem(KEYS.legacyReflection);
}

// =========================
// ROUTER (menu kiri + tombol navigasi)
// =========================
const sections = document.querySelectorAll(".page-section");
const menuLinks = document.querySelectorAll(".menu-link");

function navigate() {
    let id = location.hash.replace("#", "");
    if (!PAGES[id]) id = "home";

    sections.forEach(s => s.classList.toggle("active", s.id === id));

    menuLinks.forEach(a => {
        const on = a.dataset.target === id;
        a.classList.toggle("active", on);
        if (on) a.setAttribute("aria-current", "page");
        else a.removeAttribute("aria-current");
    });

    const page = PAGES[id];
    $("pageTitle").textContent = page.title();
    $("pageSubtitle").textContent = page.subtitle;
    document.title = `${page.title().replace(/\s[^\w\s]+$/u, "")} · Wellnest`;

    renderAll();
    window.scrollTo(0, 0);
}

window.addEventListener("hashchange", navigate);

// =========================
// DAILY CHECK-IN
// =========================
let selectedMood = 0;
const moodButtons = document.querySelectorAll(".mood-btn");

function setMood(score) {
    selectedMood = score;
    moodButtons.forEach(b => {
        const on = Number(b.dataset.score) === score;
        b.classList.toggle("selected", on);
        b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    if (score) $("moodError").hidden = true;
}

moodButtons.forEach(b => b.addEventListener("click", () => setMood(Number(b.dataset.score))));

["stress", "energy"].forEach(id => {
    $(id).addEventListener("input", () => { $(id + "Out").textContent = $(id).value; });
});

function resetCheckinForm() {
    $("checkinForm").reset();
    setMood(0);
    $("stressOut").textContent = "3";
    $("energyOut").textContent = "3";
    $("sleepError").hidden = true;
}

$("checkinForm").addEventListener("submit", e => {
    e.preventDefault();

    const sleepRaw = $("sleep").value.trim();
    const sleep = Number(sleepRaw);
    let valid = true;

    if (!selectedMood) { $("moodError").hidden = false; valid = false; }
    if (sleepRaw === "" || isNaN(sleep) || sleep < 0 || sleep > 24) {
        $("sleepError").hidden = false; valid = false;
    } else {
        $("sleepError").hidden = true;
    }
    if (!valid) return;

    const history = getHistory();
    const today = todayISO();
    const existing = history.findIndex(h => h.date === today);

    const entry = {
        id: existing >= 0 ? history[existing].id : uid(),
        date: today,
        moodScore: selectedMood,
        stress: Number($("stress").value),
        energy: Number($("energy").value),
        sleep,
        journal: $("journal").value.trim()
    };

    if (existing >= 0) history[existing] = entry;
    else history.push(entry);

    if (!save(KEYS.history, history)) return;

    toast(existing >= 0 ? "✅ Today's check-in updated" : "✅ Check-in saved");
    resetCheckinForm();
    location.hash = "#wellness";
});

// =========================
// HOME / DASHBOARD
// =========================
function buildInsight(entries) {
    if (entries.length === 0) return "Complete a daily check-in to receive insights.";

    const recent = entries.slice(-7);
    const stress = avg(recent, e => e.stress);
    const sleep = avg(recent, e => e.sleep);
    const energy = avg(recent, e => e.energy);

    if (stress >= 4) return "Your recent entries show higher stress levels. Consider taking breaks.";
    if (energy <= 2) return "Low energy was recorded. Hydration and movement may help.";
    if (sleep < 6) return "Your recent entries show lower sleep. Consider resting earlier.";
    return "Keep checking in with yourself. Small habits matter.";
}

function renderDashboard() {
    const history = getHistory();
    const latest = history[history.length - 1];

    if (latest) {
        const m = MOODS[latest.moodScore];
        $("dashboardMood").textContent = `${m.emoji} ${m.label}`;
        $("dashboardStress").textContent = latest.stress + "/5";
        $("dashboardEnergy").textContent = latest.energy + "/5";
        $("dashboardSleep").textContent = latest.sleep + " hrs";
    } else {
        ["Mood", "Stress", "Energy", "Sleep"].forEach(k => { $("dashboard" + k).textContent = "No Data"; });
    }

    $("insightText").textContent = buildInsight(history);

    const doneToday = history.some(h => h.date === todayISO());
    $("openCheckin").textContent = doneToday ? "Update Today's Check-In →" : "Start Check-In →";
    $("heroText").textContent = doneToday
        ? "You've checked in today. You can update it anytime."
        : "Take a moment to check in with yourself. Your well-being matters.";
    $("checkinNotice").hidden = !doneToday;

    const hasData = history.length + getTasks().length + getFactors().length + getReflections().length > 0;
    const last = load(KEYS.lastExport, null);
    const stale = !last || (Date.now() - new Date(last).getTime()) > 7 * 86400000;
    $("backupReminder").hidden = !(hasData && stale);
}

// =========================
// MY WELLNESS
// =========================
function renderStatistics() {
    const history = getHistory();

    if (history.length === 0) {
        ["Mood", "Stress", "Energy", "Sleep"].forEach(k => { $("avg" + k).textContent = "-"; });
        return;
    }

    const moodAvg = avg(history, h => h.moodScore);
    const nearest = MOODS[Math.min(5, Math.max(1, Math.round(moodAvg)))];

    $("avgMood").textContent = `${nearest.emoji} ${moodAvg.toFixed(1)}/5`;
    $("avgStress").textContent = avg(history, h => h.stress).toFixed(1) + "/5";
    $("avgEnergy").textContent = avg(history, h => h.energy).toFixed(1) + "/5";
    $("avgSleep").textContent = avg(history, h => h.sleep).toFixed(1) + " hrs";
}

function renderChart() {
    const container = $("chartContainer");
    const history = getHistory().slice(-7);

    if (history.length === 0) {
        container.innerHTML = `<p class="empty">No data yet. <a href="#checkin">Do your first check-in →</a></p>`;
        return;
    }

    const metric = $("chartMetric").value;
    const pick = {
        mood: h => h.moodScore,
        stress: h => h.stress,
        energy: h => h.energy,
        sleep: h => h.sleep
    }[metric];
    const max = metric === "sleep" ? Math.max(10, ...history.map(pick)) : 5;

    container.innerHTML = history.map(h => {
        const v = pick(h);
        const pct = Math.max(4, Math.round((v / max) * 100));
        return `
        <div class="bar-col" title="${esc(shortDate(h.date))}: ${v}">
            <span class="bar-val">${v}</span>
            <div class="bar" style="height:${pct}%"></div>
            <span class="bar-label">${esc(shortDate(h.date))}</span>
        </div>`;
    }).join("");
}

function renderHistory() {
    const container = $("historyContainer");
    const history = getHistory();

    if (history.length === 0) {
        container.innerHTML = `<p class="empty">No check-ins yet. <a href="#checkin">Start your first check-in →</a></p>`;
        return;
    }

    container.innerHTML = history.slice().reverse().map(h => {
        const m = MOODS[h.moodScore];
        return `
        <div class="history-item">
            <div class="item-head">
                <strong>${esc(shortDate(h.date))}</strong>
                <button type="button" class="link-danger" data-delete-checkin="${esc(h.id)}">Delete</button>
            </div>
            <p>${m.emoji} ${m.label}</p>
            <p>Stress: ${h.stress}/5 · Energy: ${h.energy}/5 · Sleep: ${h.sleep} hrs</p>
            ${h.journal ? `<p class="journal">“${esc(h.journal)}”</p>` : ""}
        </div>`;
    }).join("");
}

$("historyContainer").addEventListener("click", e => {
    const btn = e.target.closest("[data-delete-checkin]");
    if (!btn) return;
    if (!confirm("Delete this check-in?")) return;
    save(KEYS.history, getHistory().filter(h => h.id !== btn.dataset.deleteCheckin));
    toast("Check-in deleted");
    renderAll();
});

$("chartMetric").addEventListener("change", renderChart);

// =========================
// WHY AM I FEELING THIS?
// =========================
$("analyzeBtn").addEventListener("click", () => {
    const feeling = $("feelingSelect").value;
    const factor = $("factorSelect").value;

    $("analysisResult").innerHTML =
        `You identified <strong>${esc(factor)}</strong> as a possible factor contributing
         to feeling <strong>${esc(feeling)}</strong>. This reflection is not a diagnosis
         but may help you understand your experiences.`;
    $("analysisTip").textContent = "💡 " + (FACTOR_TIPS[factor] || "");
    $("analysisCard").hidden = false;

    const factors = getFactors();
    factors.push({ id: uid(), factor, feeling, date: todayISO() });
    save(KEYS.factors, factors);
    toast("Added to your Stress Map");
    renderStressMap();
});

// =========================
// STRESS MAP
// =========================
function renderStressMap() {
    const container = $("stressMapResults");
    const factors = getFactors();
    $("clearStress").hidden = factors.length === 0;

    if (factors.length === 0) {
        $("stressSummary").textContent = "";
        container.innerHTML = `<p class="empty">Nothing here yet. Use
            <a href="#feelings">Why Am I Feeling This?</a> to add your first factor.</p>`;
        return;
    }

    const counts = {};
    factors.forEach(f => { counts[f.factor] = (counts[f.factor] || 0) + 1; });
    const rows = Object.entries(counts).sort((a, b) => b[1] - a[1]);

    $("stressSummary").textContent =
        `Most frequent: ${rows[0][0]} (${rows[0][1]} of ${factors.length} reflections).`;

    container.innerHTML = rows.map(([name, n]) => {
        const pct = Math.round((n / factors.length) * 100);
        return `
        <div class="stress-item">
            <p>${esc(name)} <span class="muted">- ${n}× (${pct}%)</span></p>
            <div class="progress"><div class="progress-fill" style="width:${pct}%"></div></div>
        </div>`;
    }).join("");
}

$("clearStress").addEventListener("click", () => {
    if (!confirm("Clear your whole Stress Map?")) return;
    save(KEYS.factors, []);
    renderStressMap();
    toast("Stress Map cleared");
});

// =========================
// ACADEMIC TASKS
// =========================
const WORKLOAD_WEIGHT = { Low: 1, Medium: 2, High: 3 };

function dueText(task) {
    const d = daysUntil(task.deadline);
    if (task.done) return "Completed";
    if (d < 0) return `Overdue by ${Math.abs(d)} day${Math.abs(d) === 1 ? "" : "s"}`;
    if (d === 0) return "Due today";
    if (d === 1) return "Due tomorrow";
    return `Due in ${d} days`;
}

function pressureInfo(tasks) {
    const active = tasks.filter(t => !t.done);
    let score = 0, soon = 0;
    active.forEach(t => {
        const d = daysUntil(t.deadline);
        const urgency = d <= 2 ? 3 : d <= 7 ? 2 : 1;
        if (d <= 7) soon++;
        score += WORKLOAD_WEIGHT[t.workload] * urgency;
    });
    let level = "None", cls = "ok";
    if (active.length) {
        if (score <= 3) { level = "Light"; cls = "ok"; }
        else if (score <= 8) { level = "Moderate"; cls = "mid"; }
        else { level = "Heavy"; cls = "high"; }
    }
    return { active: active.length, soon, level, cls };
}

function renderTasks() {
    const container = $("taskContainer");
    const tasks = getTasks();
    const info = pressureInfo(tasks);

    $("pressureSummary").innerHTML = info.active === 0
        ? `<h2>Academic pressure: <span class="badge ok">None</span></h2>
           <p class="muted">No active tasks. Add your deadlines below.</p>`
        : `<h2>Academic pressure: <span class="badge ${info.cls}">${info.level}</span></h2>
           <p class="muted">${info.active} active task${info.active === 1 ? "" : "s"},
           ${info.soon} due within 7 days.</p>`;

    if (tasks.length === 0) {
        container.innerHTML = `<p class="empty">No tasks yet. Add your first one above.</p>`;
        return;
    }

    tasks.sort((a, b) =>
        Number(a.done) - Number(b.done) || a.deadline.localeCompare(b.deadline));

    container.innerHTML = tasks.map(t => {
        const overdue = !t.done && daysUntil(t.deadline) < 0;
        return `
        <div class="task-card ${t.done ? "done" : ""}">
            <div class="item-head">
                <h3>${esc(t.name)}</h3>
                <span class="badge ${t.workload === "High" ? "high" : t.workload === "Medium" ? "mid" : "ok"}">${esc(t.workload)}</span>
            </div>
            <p>${esc(t.type)} · ${esc(shortDate(t.deadline))}</p>
            <p class="${overdue ? "overdue" : ""}">${dueText(t)}</p>
            <div class="task-actions">
                <button type="button" class="secondary-btn" data-toggle-task="${esc(t.id)}">${t.done ? "Undo" : "Mark Done"}</button>
                <button type="button" class="link-danger" data-delete-task="${esc(t.id)}">Delete</button>
            </div>
        </div>`;
    }).join("");
}

$("taskForm").addEventListener("submit", e => {
    e.preventDefault();

    const name = $("taskName").value.trim();
    const deadline = $("deadline").value;
    if (!name || !deadline) return;

    const tasks = getTasks();
    tasks.push({
        id: uid(),
        name,
        type: $("taskType").value,
        deadline,
        workload: $("workload").value,
        done: false
    });
    save(KEYS.tasks, tasks);
    $("taskForm").reset();
    toast("Task added");
    renderTasks();
    generateSelfCare();
});

$("taskContainer").addEventListener("click", e => {
    const toggle = e.target.closest("[data-toggle-task]");
    const del = e.target.closest("[data-delete-task]");
    if (!toggle && !del) return;

    let tasks = getTasks();
    if (toggle) {
        tasks = tasks.map(t => t.id === toggle.dataset.toggleTask ? { ...t, done: !t.done } : t);
    } else {
        if (!confirm("Delete this task?")) return;
        tasks = tasks.filter(t => t.id !== del.dataset.deleteTask);
    }
    save(KEYS.tasks, tasks);
    renderTasks();
    generateSelfCare();
});

// =========================
// SELF CARE
// =========================
function getCareDone() {
    const data = load(KEYS.care, {});
    return data.date === todayISO() && Array.isArray(data.ids) ? data.ids : [];
}

function generateSelfCare() {
    const container = $("careContainer");
    const history = getHistory();

    if (history.length === 0) {
        $("careProgress").textContent = "";
        container.innerHTML = `<p class="empty">Complete a check-in to receive personalised suggestions.
            <a href="#checkin">Go to Daily Check-In →</a></p>`;
        return;
    }

    const latest = history[history.length - 1];
    const tips = [];

    if (latest.stress >= 4) tips.push({ id: "stress", title: "High Stress", description: "Take a 10-minute screen break." });
    if (latest.sleep < 6) tips.push({ id: "sleep", title: "Low Sleep", description: "Try preparing for sleep earlier tonight." });
    if (latest.energy <= 2) tips.push({ id: "energy", title: "Low Energy", description: "Take a short walk and drink some water." });
    if (latest.moodScore <= 2) tips.push({ id: "mood", title: "Low Mood", description: "Message someone you trust, or do one small thing you enjoy." });
    if (pressureInfo(getTasks()).level === "Heavy") {
        tips.push({ id: "academic", title: "Heavy Workload", description: "Pick the single most urgent task and work on it for 25 minutes." });
    }
    if (tips.length === 0) tips.push({ id: "keep", title: "Keep Going", description: "You're maintaining healthy wellness habits." });

    const done = getCareDone();
    $("careProgress").textContent =
        `Based on your latest check-in (${shortDate(latest.date)}). ${done.filter(id => tips.some(t => t.id === id)).length} of ${tips.length} done today.`;

    container.innerHTML = tips.map(t => {
        const isDone = done.includes(t.id);
        return `
        <div class="care-card ${isDone ? "done" : ""}">
            <h2 class="card-title">🌱 ${esc(t.title)}</h2>
            <p>${esc(t.description)}</p>
            <button type="button" class="secondary-btn" data-care="${t.id}">${isDone ? "✓ Done" : "Try This"}</button>
        </div>`;
    }).join("");
}

$("careContainer").addEventListener("click", e => {
    const btn = e.target.closest("[data-care]");
    if (!btn) return;

    let ids = getCareDone();
    ids = ids.includes(btn.dataset.care)
        ? ids.filter(i => i !== btn.dataset.care)
        : [...ids, btn.dataset.care];

    save(KEYS.care, { date: todayISO(), ids });
    generateSelfCare();
    if (ids.includes(btn.dataset.care)) toast("Nice, a small step counts 🌱");
});

// =========================
// WEEKLY REFLECTION
// =========================
function renderReflections() {
    const container = $("reflectionList");
    const list = getReflections().slice().reverse();

    if (list.length === 0) {
        container.innerHTML = `<p class="empty">No reflections saved yet.</p>`;
        return;
    }

    container.innerHTML = list.map(r => `
        <div class="history-item">
            <div class="item-head">
                <strong>${esc(shortDate(r.date))}</strong>
                <button type="button" class="link-danger" data-delete-reflection="${esc(r.id)}">Delete</button>
            </div>
            <p class="journal">${esc(r.text)}</p>
        </div>`).join("");
}

$("saveReflection").addEventListener("click", () => {
    const text = $("weeklyReflection").value.trim();
    if (!text) { toast("Write something first ✍️"); return; }

    const list = getReflections();
    list.push({ id: uid(), date: todayISO(), text });
    if (!save(KEYS.reflections, list)) return;

    $("weeklyReflection").value = "";
    toast("✅ Reflection saved");
    renderReflections();
});

$("reflectionList").addEventListener("click", e => {
    const btn = e.target.closest("[data-delete-reflection]");
    if (!btn) return;
    if (!confirm("Delete this reflection?")) return;
    save(KEYS.reflections, getReflections().filter(r => r.id !== btn.dataset.deleteReflection));
    renderReflections();
});

// =========================
// DATA & BACKUP (file JSON di perangkat pengguna)
// =========================
function buildBackup() {
    return {
        app: "wellnest",
        version: BACKUP_VERSION,
        exportedAt: new Date().toISOString(),
        data: {
            checkins: getHistory(),
            stressFactors: getFactors(),
            academicTasks: getTasks(),
            weeklyReflections: getReflections(),
            selfCare: load(KEYS.care, {})
        }
    };
}

function renderBackup() {
    const b = buildBackup().data;
    $("dataSummary").innerHTML = [
        [b.checkins.length, "check-ins"],
        [b.academicTasks.length, "academic tasks"],
        [b.stressFactors.length, "stress map entries"],
        [b.weeklyReflections.length, "reflections"]
    ].map(([n, l]) => `<li><strong>${n}</strong>${l}</li>`).join("");

    const last = load(KEYS.lastExport, null);
    $("lastExport").textContent = last
        ? "Last export: " + new Date(last).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })
        : "You haven't exported a backup yet.";
}

$("exportBtn").addEventListener("click", () => {
    const payload = buildBackup();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `wellnest-backup-${todayISO()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    save(KEYS.lastExport, payload.exportedAt);
    toast("✅ Backup file downloaded");
    renderBackup();
    renderDashboard();
});

function parseBackup(text) {
    let obj;
    try { obj = JSON.parse(text); }
    catch (e) { throw new Error("This file is not valid JSON."); }

    if (!isObj(obj) || obj.app !== "wellnest" || !isObj(obj.data)) {
        throw new Error("This is not a Wellnest backup file.");
    }
    if (Number(obj.version) > BACKUP_VERSION) {
        throw new Error("This backup was made by a newer version of Wellnest.");
    }

    const d = obj.data;
    let skipped = 0;
    const keep = (list, validate, normalize) => asArray(list).reduce((out, item) => {
        if (isObj(item) && validate(item)) out.push(normalize(item)); else skipped++;
        return out;
    }, []);

    const care = isObj(d.selfCare) && ISO_RE.test(d.selfCare.date)
        ? { date: d.selfCare.date, ids: asArray(d.selfCare.ids).map(String).slice(0, 20) }
        : {};

    const result = {
        checkins: keep(d.checkins, e => ISO_RE.test(e.date), normalizeEntry),
        stressFactors: keep(d.stressFactors, f => typeof f.factor === "string" && f.factor in FACTOR_TIPS, normalizeFactor),
        academicTasks: keep(d.academicTasks, t => typeof t.name === "string" && ISO_RE.test(t.deadline), normalizeTask),
        weeklyReflections: keep(d.weeklyReflections, r => typeof r.text === "string" && r.text.trim() !== "",
            r => ({ id: r.id || uid(), date: ISO_RE.test(r.date) ? r.date : todayISO(), text: clip(r.text, 5000) })),
        care
    };
    result.skipped = skipped;   // dihitung setelah semua daftar diproses
    return result;
}

const mergeById = (current, incoming) => {
    const map = new Map(current.map(x => [x.id, x]));
    incoming.forEach(x => map.set(x.id, x));
    return [...map.values()];
};

function setImportMsg(text, cls) {
    const el = $("importMsg");
    el.textContent = text;
    el.className = "import-msg " + (cls || "");
}

$("importBtn").addEventListener("click", async () => {
    const file = $("importFile").files[0];
    if (!file) { setImportMsg("Please choose a backup file first.", "error"); return; }
    if (file.size > MAX_IMPORT_BYTES) { setImportMsg("File is too large (max 5 MB).", "error"); return; }

    let parsed;
    try {
        parsed = parseBackup(await file.text());
    } catch (err) {
        setImportMsg("⚠️ " + err.message, "error");
        return;
    }

    const replace = document.querySelector('input[name="importMode"]:checked').value === "replace";
    if (replace && !confirm("Replace ALL current data with the backup? This cannot be undone.")) return;

    let checkins, factors, tasks, reflections;
    if (replace) {
        checkins = parsed.checkins;
        factors = parsed.stressFactors;
        tasks = parsed.academicTasks;
        reflections = parsed.weeklyReflections;
        save(KEYS.care, parsed.care);
    } else {
        // check-in digabung per tanggal (data backup menang jika tanggalnya sama)
        const byDate = new Map(getHistory().map(h => [h.date, h]));
        parsed.checkins.forEach(h => byDate.set(h.date, { ...h, id: byDate.get(h.date)?.id || h.id }));
        checkins = [...byDate.values()];
        factors = mergeById(getFactors(), parsed.stressFactors);
        tasks = mergeById(getTasks(), parsed.academicTasks);
        reflections = mergeById(getReflections(), parsed.weeklyReflections);
    }

    const ok = save(KEYS.history, checkins) && save(KEYS.factors, factors) &&
               save(KEYS.tasks, tasks) && save(KEYS.reflections, reflections);
    if (!ok) return;

    $("importFile").value = "";
    setImportMsg(
        `✅ Imported ${parsed.checkins.length} check-ins, ${parsed.academicTasks.length} tasks, ` +
        `${parsed.stressFactors.length} stress entries and ${parsed.weeklyReflections.length} reflections` +
        (parsed.skipped ? ` (${parsed.skipped} invalid entries skipped).` : "."), "ok");
    toast("Data imported");
    renderAll();
});

$("resetAll").addEventListener("click", () => {
    if (!confirm("Delete ALL Wellnest data from this browser? This cannot be undone.")) return;
    if (!confirm("Are you absolutely sure? Consider exporting a backup first.")) return;
    Object.values(KEYS).forEach(k => localStorage.removeItem(k));
    setImportMsg("", "");
    toast("All data deleted");
    renderAll();
});

// =========================
// RENDER ALL + INIT
// =========================
function renderAll() {
    renderDashboard();
    renderStatistics();
    renderChart();
    renderHistory();
    renderStressMap();
    renderTasks();
    generateSelfCare();
    renderReflections();
    renderBackup();
}

migrateLegacy();
navigate();

})();
