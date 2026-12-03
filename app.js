import { createExam, createTopicPractice, createMixedPractice, TASK_META, ANSWER_COLUMNS, normalizeAnswer, isAnswerCorrect } from "./generators.js?v=20261128a";
import {
  getActiveCodes,
  createStudentCodes,
  startExam,
  getSession,
  saveAnswers,
  saveProgress,
  recordTabSwitch,
  saveResult,
  getResults,
  clearLocalData,
  getSavedTheme,
  saveTheme,
  initSupabase,
  authenticateStaff,
  getStaffSession,
  clearStaffSession,
  getTeachers,
  createTeacher,
  deleteTeacher,
  getLocalProfile,
  registerProfile,
  loginProfile,
  getProfileHistory,
  getProfiles,
  getEvents,
  createEvent,
  getCustomTests,
  saveCustomTest,
  deleteCustomTest,
  makeTestCode,
  getAiConfig,
  saveAiConfig,
  askGemini,
  askGeminiJson,
  generateAiQuestions,
  gradeAnswersWithAi,
} from "./storage.js?v=20261128a";

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));
const views = ["login-view", "exam-view", "result-view", "teacher-view"];

let session = null;
let currentIndex = 0;
let timerHandle = null;
let awayActive = false;
let examFinished = false;
let inputSaveTimer = null;
let staffActor = getStaffSession();
let studentProfile = getLocalProfile();
let loginMode = "profile"; // profile | event (legacy; event entry now inside profile)

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[char]));
}

function showView(id) {
  views.forEach((view) => {
    const el = $(`#${view}`);
    if (el) el.classList.toggle("hidden", view !== id);
  });
}

function modal(content) {
  $("#modal-root").innerHTML = `<div class="modal-backdrop"><div class="modal-dialog">${content}</div></div>`;
}

function clearModal() {
  $("#modal-root").innerHTML = "";
}

// ---------------- Тема ----------------

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  saveTheme(theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", theme === "dark" ? "#0d1522" : "#f4f7fb");
}

function initTheme() {
  const saved = getSavedTheme();
  applyTheme(saved);
  const toggleBtn = $("#theme-toggle");
  if (toggleBtn) {
    toggleBtn.addEventListener("click", () => {
      const current = document.documentElement.getAttribute("data-theme") || "light";
      const next = current === "dark" ? "light" : "dark";
      applyTheme(next);
    });
  }
}

// ---------------- Инициализация ----------------

async function initialize() {
  initTheme();
  staffActor = getStaffSession();
  studentProfile = getLocalProfile();
  bindLoginModeSwitch();
  setLoginMode("profile");
  if (studentProfile?.code) {
    $("#profile-code").value = studentProfile.code || "";
  }
  showProfileDashboard();
  bindProfileDashboard();

  try {
    await Promise.race([
      initSupabase(),
      new Promise((resolve) => setTimeout(resolve, 8000)),
    ]);
  } catch (err) {
    console.warn("Init Supabase failed:", err);
  }

  try {
    const saved = await Promise.race([
      getSession(),
      new Promise((resolve) => setTimeout(() => resolve(null), 8000)),
    ]);
    if (saved) {
      session = saved;
      currentIndex = Math.max(0, Math.min(saved.lastIndex || 0, saved.questions.length - 1));
      if (saved.mode === "event" && Date.now() - saved.startedAt >= 30 * 60 * 1000) {
        await finishExam("Время истекло");
        return;
      }
      activateExam();
    }
  } catch (err) {
    console.warn("Session restore failed:", err);
  }
}


// ---------------- Вход ученика ----------------

function bindProfileDashboard() {
  $("#profile-logout")?.addEventListener("click", () => {
    localStorage.removeItem("oge.profile.v1");
    studentProfile = null;
    $("#profile-code").value = "";
    $("#profile-event-code").value = "";
    $("#profile-event-error").textContent = "";
    showProfileDashboard();
  });

  $("#start-practice-btn")?.addEventListener("click", async () => {
    const err = $("#profile-event-error");
    err.textContent = "";
    const btn = $("#start-practice-btn");
    btn.disabled = true;
    try {
      if (!studentProfile?.code) throw new Error("Сначала войдите в профиль.");
      const created = await startExam({ code: studentProfile.code, questions: createExam(), profile: studentProfile, mode: "practice" });
      session = created;
      currentIndex = 0;
      activateExam();
    } catch (e) {
      err.textContent = e.message || "Не удалось начать тренировку.";
    } finally {
      btn.disabled = false;
    }
  });

  $("#start-topic-practice-btn")?.addEventListener("click", async () => {
    const err = $("#profile-event-error");
    err.textContent = "";
    const btn = $("#start-topic-practice-btn");
    const prev = btn?.textContent;
    if (btn) { btn.disabled = true; btn.textContent = "Загрузка..."; }
    try {
      if (!studentProfile?.code) throw new Error("Сначала войдите в профиль.");
      const num = Number($("#topic-practice-select")?.value || 1);
      const questions = createTopicPractice(num, 5);
      const created = await startExam({ code: studentProfile.code, questions, profile: studentProfile, mode: "practice" });
      session = created;
      currentIndex = 0;
      activateExam();
    } catch (e) {
      err.textContent = e.message || "Не удалось начать отработку темы.";
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = prev || "Отработать тему"; }
    }
  });

  $("#start-ai-practice-btn")?.addEventListener("click", async () => {
    const err = $("#profile-event-error");
    err.textContent = "";
    const btn = $("#start-ai-practice-btn");
    const prev = btn?.textContent;
    if (btn) { btn.disabled = true; btn.textContent = "Генерация..."; }
    try {
      if (!studentProfile?.code) throw new Error("Сначала войдите в профиль.");
      const cfg = await getAiConfig();
      if (!cfg.enabled || !cfg.apiKey) throw new Error("ИИ не подключён. Попросите учителя добавить ключ Gemini в панели.");
      const topic = String($("#ai-practice-topic")?.value || "").trim();
      const questions = await generateAiQuestions({
        title: topic ? `ОГЭ: ${topic}` : "Вариант ОГЭ по информатике",
        count: 8,
        topic,
      });
      const created = await startExam({ code: studentProfile.code, questions, profile: studentProfile, mode: "practice" });
      session = created;
      currentIndex = 0;
      activateExam();
    } catch (e) {
      err.textContent = e.message || "Не удалось сгенерировать вариант.";
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = prev || "Вариант от ИИ"; }
    }
  });

  $("#start-event-btn")?.addEventListener("click", async () => {
    const err = $("#profile-event-error");
    err.textContent = "";
    const btn = $("#start-event-btn");
    btn.disabled = true;
    try {
      const eventCode = String($("#profile-event-code").value || "").trim().toUpperCase();
      if (!/^(EVT|TST)-\d{6}$/.test(eventCode)) throw new Error("Введите корректный ID события/теста (EVT-123456 или TST-123456).");
      const created = await startExam({ code: studentProfile.code, questions: createExam(), eventCode, profile: studentProfile });
      session = created;
      currentIndex = 0;
      activateExam();
    } catch (e) {
      err.textContent = e.message || "Не удалось войти в событие.";
    } finally {
      btn.disabled = false;
    }
  });
}

function setLoginMode(mode) {
  loginMode = mode === "event" ? "event" : "profile";
  $$("#login-mode-switch [data-mode]").forEach((btn) => btn.classList.toggle("active", btn.dataset.mode === loginMode));
  $("#profile-fields")?.classList.toggle("hidden", loginMode !== "profile");
  $("#event-fields")?.classList.toggle("hidden", loginMode !== "event");
  $("#login-error").textContent = "";
}

function bindLoginModeSwitch() {
  $$("#login-mode-switch [data-mode]").forEach((btn) => btn.addEventListener("click", () => setLoginMode(btn.dataset.mode)));
}

function showProfileDashboard() {
  const logged = !!studentProfile?.code;
  $("#login-form")?.classList.toggle("hidden", logged);
  $("#profile-dashboard")?.classList.toggle("hidden", !logged);
  if (logged) {
    $("#profile-greeting").textContent = studentProfile.name || "Ученик";
    const meta = [studentProfile.className, `ID ${studentProfile.code}`].filter(Boolean).join(" · ");
    $("#profile-meta").textContent = meta;
  }
  renderProfileHistory();
}

async function renderProfileHistory() {
  const box = $("#profile-history");
  if (!box) return;
  if (!studentProfile?.code) {
    box.innerHTML = `<div class="empty-note">Войдите в профиль, чтобы видеть историю.</div>`;
    return;
  }
  box.innerHTML = `<div class="empty-note">Загрузка истории...</div>`;
  try {
    const history = await getProfileHistory(studentProfile.code);
    if (!history.length) {
      box.innerHTML = `<div class="empty-note">Попыток пока нет.</div>`;
      return;
    }
    box.innerHTML = history.slice(0, 8).map((r) => {
      const total = r.total || (r.answers?.length || 0) || 8;
      const g = getOgeGrade(r.score, total);
      return `
      <div class="history-row">
        <div>
          <b>${r.score}/${total}</b> <span class="status-badge ${g.tone === "danger" ? "forced" : "completed"}">${escapeHtml(g.label)}</span>
          <div class="muted small">${escapeHtml(new Date(r.finishedAt).toLocaleString("ru-RU"))} · ${r.eventCode ? `Событие: ${escapeHtml(r.eventTitle || r.eventCode)}` : "Тренировка"}</div>
        </div>
        <span class="status-badge ${String(r.status).includes("Принуд") ? "forced" : "completed"}">${escapeHtml(r.status)}</span>
      </div>`;
    }).join("");
  } catch {
    box.innerHTML = `<div class="empty-note">Не удалось загрузить историю.</div>`;
  }
}

$("#login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const errorEl = $("#login-error");
  const submitBtn = $("#submit-login");
  errorEl.textContent = "";
  submitBtn.disabled = true;
  submitBtn.style.opacity = "0.7";

  try {
    const code = String(form.get("profileCode") || "").trim().toUpperCase();
    if (!/^\d{6}$/.test(code)) throw new Error("Введите 6-значный ID профиля.");
    const profile = await loginProfile({ code });
    studentProfile = profile;
    showProfileDashboard();
  } catch (error) {
    errorEl.textContent = error.message || "Не удалось войти.";
  } finally {
    submitBtn.disabled = false;
    submitBtn.style.opacity = "1";
  }
});

// ---------------- Экзамен ----------------

function activateExam() {
  examFinished = false;
  showView("exam-view");
  document.body.classList.add("in-exam");
  if (session.mode !== "practice") {
    document.addEventListener("contextmenu", blockContextMenu);
  }
  renderExam();
  clearInterval(timerHandle);
  updateTimer();
  timerHandle = setInterval(updateTimer, 1000);
}

function blockContextMenu(event) {
  if (document.body.classList.contains("in-exam")) {
    event.preventDefault();
  }
}

function renderExam() {
  const root = $("#exam-view");
  const question = session.questions[currentIndex];
  const answeredCount = session.questions.filter((item) => String(session.answers[item.number] ?? "").trim()).length;
  const progressPct = Math.round((answeredCount / session.questions.length) * 100);

  const nav = session.questions
    .map(
      (item, index) =>
        `<button class="nav-task ${index === currentIndex ? "current" : ""} ${String(session.answers[item.number] ?? "").trim() ? "answered" : ""}" data-index="${index}" aria-label="Задание ${item.number}">${item.number}</button>`
    )
    .join("");

  const inputType = question.answerType === "number" ? "number" : "text";
  const modeLabel = session.mode === "event"
    ? `${String(session.eventCode||"").startsWith("TST-") ? "Тест" : "Событие"}: ${escapeHtml(session.eventTitle || session.eventCode || "")}`
    : "Тренировка";

  root.innerHTML = `
    <div class="exam-topbar">
      <div class="student-meta">
        <div class="student-avatar" aria-hidden="true">${escapeHtml((session.studentName || "У")[0])}</div>
        <div class="student-meta-text">
          <b>${escapeHtml(session.studentName || "Ученик")}${session.className ? ` <span style="color:var(--text-muted);font-weight:600">(${escapeHtml(session.className)})</span>` : ""}</b>
          <span>${modeLabel} · ID: ${escapeHtml(session.code)}</span>
        </div>
      </div>
      <div id="timer" class="timer-box ${session.mode === "event" ? "" : "timer-practice"}" aria-live="polite">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
        <span class="timer-value">${session.mode === "event" ? "30:00" : "00:00"}</span>
      </div>
    </div>

    <div class="exam-layout">
      <aside class="card task-nav" aria-label="Навигация по заданиям">
        <p class="nav-header">Навигация по тесту</p>
        <div class="nav-grid">${nav}</div>
        <div class="nav-legend" aria-label="Обозначения">
          <div class="legend-item"><span class="legend-color legend-color-current" aria-hidden="true"></span><span>Текущий вопрос</span></div>
          <div class="legend-item"><span class="legend-color legend-color-answered" aria-hidden="true"></span><span>Ответ сохранён</span></div>
          <div class="legend-item"><span class="legend-color legend-color-empty" aria-hidden="true"></span><span>Не отвечено</span></div>
        </div>
      </aside>

      <article class="card task-content-card">
        <div class="task-eyebrow">
          <span class="task-pill">Задание ${question.number}</span>
          <span class="task-points">1 балл</span>
        </div>
        <h2 class="task-title">${escapeHtml(question.title)}</h2>
        <div class="task-prompt">${question.prompt}</div>

        ${session.mode === "practice" && question.hint ? `
        <div class="hint-block">
          <button class="button button-ghost button-compact hint-toggle" type="button" id="hint-toggle">💡 Подсказка: как это решать?</button>
          <div class="hint-content hidden" id="hint-content">${question.hint}</div>
        </div>` : ""}

        <div class="task-answer-box">
          <label for="answer-input">Ответ на задание</label>
          <div class="answer-row">
            <input
              id="answer-input"
              class="task-answer-input"
              type="${inputType}"
              inputmode="${inputType === "number" ? "numeric" : "text"}"
              autocomplete="off"
              spellcheck="false"
              value="${escapeHtml(session.answers[question.number] ?? "")}"
              placeholder="Введите ответ"
              aria-label="Ответ на задание ${question.number}"
            >
            ${session.mode === "practice" ? `<button class="button button-ghost" type="button" id="check-answer-btn">Проверить ответ</button>` : ""}
          </div>
          <p id="instant-check-note" class="instant-check-note" aria-live="polite"></p>
        </div>

        <div class="task-nav-buttons">
          <button class="button button-ghost" type="button" id="prev-task" ${currentIndex === 0 ? "disabled" : ""}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
            <span>Предыдущее</span>
          </button>
          <button class="button button-primary" type="button" id="next-task">
            <span>${currentIndex === session.questions.length - 1 ? "К проверке" : "Следующее"}</span>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
          </button>
        </div>
      </article>
    </div>

    <div class="exam-footer-bar">
      <div class="progress-info">
        <span class="progress-meta">Прогресс: <b>${answeredCount} из ${session.questions.length}</b></span>
        <div class="progress-bar-wrap" aria-hidden="true">
          <div class="progress-bar-fill" style="width: ${progressPct}%"></div>
        </div>
      </div>
      <button class="button button-danger" type="button" id="finish-exam">
        <span>Завершить тест</span>
      </button>
    </div>
  `;

  root.querySelectorAll(".nav-task").forEach((button) => {
    button.addEventListener("click", () => {
      currentIndex = Number(button.dataset.index);
      persistIndex().then(renderExam);
    });
  });

  const answerInput = $("#answer-input");
  answerInput.addEventListener("input", (event) => {
    session.answers[question.number] = event.target.value;
    clearTimeout(inputSaveTimer);
    inputSaveTimer = setTimeout(async () => {
      if (!session || examFinished) return;
      await saveAnswers(session.answers);
      await persistIndex();

      const newAnsweredCount = session.questions.filter((item) =>
        String(session.answers[item.number] ?? "").trim()
      ).length;
      const progressFill = $(".progress-bar-fill");
      if (progressFill) {
        progressFill.style.width = `${Math.round((newAnsweredCount / session.questions.length) * 100)}%`;
      }
      const progressSpan = $(".progress-info .progress-meta b") || $(".progress-info span b");
      if (progressSpan) {
        progressSpan.textContent = `${newAnsweredCount} из ${session.questions.length}`;
      }

      root.querySelectorAll(".nav-task").forEach((btn, index) => {
        const item = session.questions[index];
        btn.classList.toggle("answered", Boolean(String(session.answers[item.number] ?? "").trim()));
      });
    }, 300);
  });

  $("#prev-task").addEventListener("click", () => moveTo(currentIndex - 1));
  $("#next-task").addEventListener("click", () => {
    if (currentIndex === session.questions.length - 1) {
      confirmFinish();
    } else {
      moveTo(currentIndex + 1);
    }
  });
  $("#finish-exam").addEventListener("click", confirmFinish);

  $("#hint-toggle")?.addEventListener("click", () => {
    $("#hint-content")?.classList.toggle("hidden");
  });

  $("#check-answer-btn")?.addEventListener("click", async () => {
    if (!session || examFinished) return;
    const q = session.questions[currentIndex];
    const val = String(session.answers[q.number] ?? "");
    const ok = isAnswerCorrect(val, q.answer);
    const note = $("#instant-check-note");
    const input = $("#answer-input");
    if (input) {
      input.classList.toggle("is-correct", ok);
      input.classList.toggle("is-wrong", !ok && val.trim() !== "");
      if (val.trim() === "") { input.classList.remove("is-correct","is-wrong"); }
    }
    if (note) {
      if (!val.trim()) { note.textContent = "Введите ответ."; note.className = "instant-check-note"; }
      else if (ok) { note.textContent = "Верно!"; note.className = "instant-check-note ok"; }
      else { note.textContent = "Пока неверно. Попробуй ещё раз или открой подсказку."; note.className = "instant-check-note bad"; }
    }
    await saveAnswers(session.answers);
  });
}

async function persistIndex() {
  if (!session || examFinished) return;
  await saveProgress({ answers: session.answers, lastIndex: currentIndex });
}

async function moveTo(index) {
  clearTimeout(inputSaveTimer);
  await saveAnswers(session.answers);
  currentIndex = index;
  await persistIndex();
  renderExam();
}

function updateTimer() {
  if (!session || examFinished) return;
  const timer = $("#timer");
  if (session.mode !== "event") {
    if (timer) {
      const elapsed = Math.max(0, Date.now() - session.startedAt);
      const minutes = Math.floor(elapsed / 60000);
      const seconds = Math.floor((elapsed % 60000) / 1000);
      const formatted = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
      const valueEl = timer.querySelector(".timer-value");
      if (valueEl) valueEl.textContent = formatted;
      else timer.textContent = formatted;
      timer.classList.remove("urgent");
    }
    return;
  }
  const remaining = Math.max(0, 30 * 60 * 1000 - (Date.now() - session.startedAt));
  const minutes = Math.floor(remaining / 60000);
  const seconds = Math.floor((remaining % 60000) / 1000);
  const formatted = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  if (timer) {
    const valueEl = timer.querySelector(".timer-value");
    if (valueEl) valueEl.textContent = formatted;
    else timer.textContent = formatted;
    timer.classList.toggle("urgent", remaining <= 5 * 60 * 1000);
  }
  if (remaining <= 0) {
    clearInterval(timerHandle);
    timerHandle = null;
    finishExam("Время истекло");
  }
}

function confirmFinish() {
  const answeredCount = session.questions.filter((item) =>
    String(session.answers[item.number] ?? "").trim()
  ).length;
  const unanswered = session.questions.length - answeredCount;
  const totalQ = session.questions.length;

  modal(`
    <h2>Завершить тест?</h2>
    <p>${unanswered > 0 ? `Без ответа: <b>${unanswered}</b> из ${totalQ}.` : `Все задания заполнены (${totalQ}).`} После отправки изменить ответы нельзя.</p>
    <div class="modal-actions">
      <button class="button button-ghost" type="button" id="cancel-modal">Вернуться</button>
      <button class="button button-primary" type="button" id="confirm-finish">Отправить</button>
    </div>
  `);
  $("#cancel-modal").addEventListener("click", clearModal);
  $("#confirm-finish").addEventListener("click", () => {
    clearModal();
    finishExam("Завершён штатно");
  });
}

// ---------------- Завершение ----------------

async function finishExam(status) {
  if (!session || examFinished) return;
  examFinished = true;
  clearInterval(timerHandle);
  clearTimeout(inputSaveTimer);
  await saveAnswers(session.answers);

  const localChecked = session.questions.map((question) => {
    const rawVal = session.answers[question.number];
    return {
      number: question.number,
      title: question.title,
      answer: String(rawVal ?? ""),
      correct: isAnswerCorrect(rawVal, question.answer),
    };
  });

  let checked = localChecked;
  let gradingSource = "local";
  let gradingNote = "";

  try {
    const aiCfg = await getAiConfig();
    const canAiGrade = aiCfg.enabled && aiCfg.apiKey && session.questions.some((q) => String(q.answer ?? "").trim() || String(q.prompt ?? "").trim());
    if (canAiGrade) {
      const ai = await gradeAnswersWithAi(session.questions, session.answers);
      const byNumber = new Map((ai || []).map((r) => [Number(r.number), r]));
      checked = localChecked.map((item) => {
        const r = byNumber.get(Number(item.number));
        if (!r) return item;
        return { ...item, correct: Boolean(r.correct), aiReason: String(r.reason || "").slice(0, 300) };
      });
      gradingSource = "ai";
    }
  } catch (err) {
    console.warn("AI grading failed, fallback to local:", err);
    gradingNote = "ИИ-проверка недоступна, использована локальная проверка.";
  }

  const enrichedAnswers = checked.map((item) => {
    const q = session.questions.find((x) => Number(x.number) === Number(item.number)) || {};
    return { ...item, correctAnswer: String(q.answer ?? ""), hint: String(q.hint ?? "") };
  });
  const result = {
    id: session.id,
    code: session.code,
    studentName: session.studentName || "Ученик",
    className: session.className || "",
    profileCode: session.profileCode || "",
    eventCode: session.eventCode || "",
    eventTitle: session.eventTitle || "",
    mode: session.mode || "practice",
    startedAt: new Date(session.startedAt).toISOString(),
    finishedAt: new Date().toISOString(),
    durationSeconds: Math.max(0, Math.floor((Date.now() - session.startedAt) / 1000)),
    score: enrichedAnswers.filter((item) => item.correct).length,
    total: enrichedAnswers.length,
    tabSwitches: session.tabSwitches || 0,
    status,
    gradingSource,
    gradingNote,
    answers: enrichedAnswers,
    questions: session.questions.map((q) => ({ number: q.number, title: q.title, answer: q.answer, hint: q.hint || "", sourceTask: q.sourceTask || q.number })),
  };

  await saveResult(result);
  document.body.classList.remove("in-exam");
  document.removeEventListener("contextmenu", blockContextMenu);
  session = null;
  showResult(result);
}

function formatDuration(seconds) {
  const minutes = Math.floor(seconds / 60);
  return `${minutes} мин ${String(seconds % 60).padStart(2, "0")} сек`;
}

function getOgeGrade(score, total) {
  const t = Number(total) || 0;
  const s = Number(score) || 0;
  if (t <= 8) {
    if (s <= 2) return { label: "Не сдал (ниже порога)", tone: "danger", short: "2" };
    if (s <= 4) return { label: "Порог пройден (оценка 3)", tone: "warn", short: "3" };
    if (s <= 6) return { label: "Уверенная 4", tone: "success", short: "4" };
    return { label: "Отлично (5)", tone: "success", short: "5" };
  }
  const pct = t ? s / t : 0;
  if (pct < 0.3) return { label: "Ниже порога", tone: "danger", short: "2" };
  if (pct < 0.5) return { label: "Порог", tone: "warn", short: "3" };
  if (pct < 0.75) return { label: "Хорошо", tone: "success", short: "4" };
  return { label: "Отлично", tone: "success", short: "5" };
}

function showResult(result) {
  showView("result-view");
  const totalQ = Number(result.total) || (result.answers || []).length || 0;
  const correctCount = (result.answers || []).filter((a) => a.correct).length;
  const wrongCount = Math.max(0, totalQ - correctCount);
  const gradeInfo = getOgeGrade(correctCount, totalQ);
  const gradingLabel = result.gradingSource === "ai" ? "Проверено ИИ" : "Локальная проверка";

  const answerByNum = Object.fromEntries((result.answers || []).map((a) => [Number(a.number), a]));
  const questions = (result.questions || []).length ? result.questions : (result.answers || []);
  $("#result-view").innerHTML = `
    <div class="card result-card">
      <div class="result-header">
        <p class="card-eyebrow">${result.mode === "practice" ? "Тренировка" : "Событие"} · ${gradingLabel}</p>
        <h2>Результат: ${correctCount} / ${totalQ}</h2>
        ${result.gradingNote ? `<p class="form-note">${escapeHtml(result.gradingNote)}</p>` : ""}
      </div>

      <div class="result-score-banner">
        <div class="result-big-number">${correctCount}<small> / ${totalQ}</small></div>
        <div class="result-grade" data-tone="${gradeInfo.tone}">${escapeHtml(gradeInfo.label)}</div>
      </div>

      <div class="result-details-grid">
        <div class="result-detail-box"><span>Верно</span><b>${correctCount}</b></div>
        <div class="result-detail-box"><span>Неверно</span><b>${wrongCount}</b></div>
        <div class="result-detail-box"><span>Время</span><b>${formatDuration(result.durationSeconds)}</b></div>
      </div>

      <h3 class="section-title">Разбор и работа над ошибками</h3>
      <div class="review-list">
        ${(result.answers || []).map((item) => {
          const q = (result.questions || []).find((x) => Number(x.number) === Number(item.number)) || {};
          const hint = q.hint || item.hint || "";
          const correctAnswer = q.answer ?? item.correctAnswer ?? "";
          return `
          <div class="review-row ${item.correct ? "correct" : "wrong"}">
            <div class="review-row-main-wrap">
              <span class="review-row-main"><span class="review-num">№${item.number}</span><b>${escapeHtml(item.title || "")}</b></span>
              <span class="review-status-tag">${item.correct ? "<span>Верно</span>" : "<span>Неверно</span>"}</span>
            </div>
            ${!item.correct ? `
              <div class="review-detail">
                <div><span class="muted">Ваш ответ:</span> <b>${escapeHtml(item.answer || "—")}</b></div>
                <div><span class="muted">Правильный ответ:</span> <b>${escapeHtml(String(correctAnswer || "—"))}</b></div>
                ${hint ? `<div class="review-hint"><span class="muted">Как нужно было решать:</span><div>${hint}</div></div>` : ""}
              </div>` : ""}
          </div>`;
        }).join("")}
      </div>

      <div class="result-actions">
        <button class="button button-ghost" type="button" id="to-login-btn">На главную</button>
      </div>
    </div>
  `;

  $("#to-login-btn").addEventListener("click", () => {
    showProfileDashboard();
    showView("login-view");
  });
}

// ---------------- Античит ----------------

function registerDeparture() {
  if (!session || examFinished || awayActive) return;
  if (session.mode !== "event") return; // античит только для событий
  awayActive = true;
  handleDeparture();
}

async function handleDeparture() {
  const count = await recordTabSwitch();
  if (!session || examFinished) return;
  session.tabSwitches = count;

  if (count >= 3) {
    await finishExam("Принудительно (уход со вкладки)");
    modal(`
      <div class="modal-header">
        <div class="modal-icon modal-icon-danger" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v4"/><path d="M12 16h.01"/></svg>
        </div>
        <div>
          <h2>Тестирование остановлено</h2>
          <p>Зафиксирован 3-й уход с вкладки. Работа автоматически завершена и передана учителю со статусом нарушения.</p>
        </div>
      </div>
      <div class="modal-actions">
        <button class="button button-primary" type="button" id="close-forced">ОК</button>
      </div>
    `);
    $("#close-forced").addEventListener("click", clearModal);
    return;
  }

  $("#modal-root").innerHTML = `
    <div class="warning-screen" role="alertdialog" aria-modal="true" aria-labelledby="warning-title">
      <div class="warning-card">
        <div class="warning-icon" aria-hidden="true">
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
        </div>
        <p class="warning-eyebrow">Нарушение ${count} из 3</p>
        <h2 id="warning-title">Не покидайте страницу экзамена</h2>
        <p>Зафиксировано переключение окна. При 3-м нарушении тест завершится автоматически без возможности продолжения.</p>
        <button class="button button-primary" type="button" id="return-exam">Вернуться к тесту</button>
      </div>
    </div>
  `;

  $("#return-exam").addEventListener("click", () => {
    clearModal();
    window.focus();
  });
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") {
    registerDeparture();
  } else if (document.visibilityState === "visible") {
    if (awayActive) registerDeparture();
    awayActive = false;
  }
});
window.addEventListener("blur", registerDeparture);
window.addEventListener("focus", () => {
  if (awayActive) registerDeparture();
  awayActive = false;
});

// ---------------- Панель учителя ----------------

$("#teacher-open").addEventListener("click", async () => {
  if (session && !examFinished) return;
  if (staffActor) {
    await renderTeacher();
    return;
  }

  modal(`
    <div class="modal-header">
      <div class="modal-icon" aria-hidden="true">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
      </div>
      <div>
        <h2>Вход в панель</h2>
        <p>Администратор входит по паролю. Учитель — по логину и паролю.</p>
      </div>
    </div>
    <div class="form-group">
      <label for="staff-login">Логин учителя (для админа оставьте пустым)</label>
      <input id="staff-login" type="text" class="task-answer-input" style="max-width:100%" autocomplete="username" placeholder="teacher1">
    </div>
    <div class="form-group">
      <label for="staff-password">Пароль</label>
      <input id="staff-password" type="password" class="task-answer-input" style="max-width:100%" autocomplete="current-password" placeholder="Введите пароль">
    </div>
    <p id="teacher-login-error" class="form-error" aria-live="polite"></p>
    <div class="modal-actions">
      <button class="button button-ghost" type="button" id="teacher-cancel">Отмена</button>
      <button class="button button-primary" type="button" id="teacher-login">Войти</button>
    </div>
  `);

  $("#teacher-cancel").addEventListener("click", clearModal);
  const submit = async () => {
    const login = $("#staff-login").value;
    const password = $("#staff-password").value;
    try {
      staffActor = await authenticateStaff(password, login);
      clearModal();
      await renderTeacher();
    } catch (err) {
      $("#teacher-login-error").textContent = err.message || "Ошибка входа.";
    }
  };
  $("#teacher-login").addEventListener("click", submit);
  $("#staff-password").addEventListener("keydown", (e) => { if (e.key === "Enter") submit(); });
  $("#staff-login").addEventListener("keydown", (e) => { if (e.key === "Enter") submit(); });
});


function collectTestQuestionsFromDom() {
  return Array.from(document.querySelectorAll(".test-q-row")).map((row, i) => ({
    number: i + 1,
    title: row.querySelector(".test-q-title")?.value?.trim() || `Вопрос ${i + 1}`,
    prompt: row.querySelector(".test-q-prompt")?.value?.trim() || "",
    answer: row.querySelector(".test-q-answer")?.value?.trim() || "",
    answerType: row.querySelector(".test-q-type")?.value === "number" ? "number" : "text",
  }));
}
async function renderTeacher() {
  try {
  staffActor = getStaffSession();
  if (!staffActor) {
    showView("login-view");
    return;
  }
  showView("teacher-view");
  const [events, customTests] = await Promise.all([getEvents(), getCustomTests()]);
  const selectedEventCode = window.__selectedEventCode || (events[0]?.code || customTests[0]?.code || "");
  window.__selectedEventCode = selectedEventCode;
  const [allCodes, results, teachers, profiles, allResults] = await Promise.all([
    getActiveCodes(selectedEventCode),
    getResults(selectedEventCode),
    staffActor.role === "admin" ? getTeachers() : Promise.resolve([]),
    getProfiles(),
    getResults(""),
  ]);
  const selectedCustomTest = customTests.find((t) => t.code === selectedEventCode) || null;
  const activeCodes = allCodes.filter((c) => !c.used);
  const selectedEvent = events.find((e) => e.code === selectedEventCode) || customTests.find((t) => t.code === selectedEventCode) || null;
  const filteredResults = results;
  const sortedResults = [...filteredResults].sort((a, b) => new Date(b.finishedAt) - new Date(a.finishedAt));

  // Аналитические агрегаты
  const totalCompleted = sortedResults.length;
  const avgScore = totalCompleted
    ? (sortedResults.reduce((acc, r) => acc + (Number(r.score) || 0), 0) / totalCompleted).toFixed(1)
    : 0;
  const maxScore = totalCompleted ? Math.max(...sortedResults.map((r) => Number(r.score) || 0)) : 0;
  const maxPossible = sortedResults.reduce((m, r) => Math.max(m, (r.answers || []).length, 0), 0) || 8;
  const totalTabSwitches = sortedResults.reduce((acc, r) => acc + (r.tabSwitches || 0), 0);

  // Статистика успешности по вопросам
  const maxQ = sortedResults.reduce((m, r) => Math.max(m, (r.answers || []).length, 0), 0);
  const taskStats = Array.from({ length: maxQ }, (_, i) => {
    const num = i + 1;
    if (!totalCompleted) return { num, correctPct: 0, count: 0 };
    let correctCount = 0;
    let total = 0;
    sortedResults.forEach((res) => {
      const task = (res.answers || [])[i];
      if (task) { total += 1; if (task.correct) correctCount += 1; }
    });
    return { num, correctPct: total ? Math.round((correctCount / total) * 100) : 0, count: correctCount };
  });

  $("#teacher-view").innerHTML = `
    <div class="teacher-wrap">
      <div class="teacher-header-bar">
        <div class="teacher-header-text">
          <p class="card-eyebrow">${staffActor.role === "admin" ? "Администратор" : "Учитель"}</p>
          <h1>${staffActor.role === "admin" ? "Панель администратора" : "Панель учителя"}</h1>
          <p class="panel-subtitle">${escapeHtml(staffActor.name)}</p>
        </div>
        <div class="teacher-header-actions">
          <button class="button button-ghost" type="button" id="teacher-logout">Выйти</button>
          <button class="button button-ghost" type="button" id="teacher-home">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12h18"/><path d="M9 6 3 12l6 6"/></svg>
            <span>На главную</span>
          </button>
        </div>
      </div>

      <div class="analytics-grid" aria-label="Сводная аналитика">
        <article class="analytic-card">
          <div class="analytic-card-head">
            <span class="analytic-icon" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><path d="M20 8v6"/><path d="M23 11h-6"/></svg></span>
            <span>Сдано работ</span>
          </div>
          <div class="analytic-number highlight">${totalCompleted}</div>
        </article>
        <article class="analytic-card">
          <div class="analytic-card-head">
            <span class="analytic-icon" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="m7 16 4-4 3 3 5-7"/></svg></span>
            <span>Средний балл</span>
          </div>
          <div class="analytic-number">${avgScore}<small class="analytic-suffix"> / ${maxPossible}</small></div>
        </article>
        <article class="analytic-card">
          <div class="analytic-card-head">
            <span class="analytic-icon" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg></span>
            <span>Максимальный балл</span>
          </div>
          <div class="analytic-number">${maxScore}<small class="analytic-suffix"> / ${maxPossible}</small></div>
        </article>
        <article class="analytic-card">
          <div class="analytic-card-head">
            <span class="analytic-icon analytic-icon-danger" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg></span>
            <span>Уходов со вкладки</span>
          </div>
          <div class="analytic-number danger">${totalTabSwitches}</div>
        </article>
      </div>

      

      ${taskStats.length ? `<section class="task-stats-panel" aria-label="Успешность по вопросам">
        <div class="panel-head">
          <div>
            <h3 class="panel-title">Успешность по вопросам</h3>
            <p class="panel-subtitle">Процент правильных ответов по каждому вопросу.</p>
          </div>
        </div>
        <div class="task-bars-grid">
          ${taskStats.map((t) => `
            <div class="task-bar-col">
              <div class="task-bar-track" aria-hidden="true">
                <div class="task-bar-fill" style="height: ${Math.max(6, t.correctPct)}%"></div>
              </div>
              <span class="task-bar-label">№${t.num}</span>
              <span class="task-bar-pct">${t.correctPct}%</span>
            </div>`).join("")}
        </div>
      </section>` : ""}

      <section class="task-stats-panel" aria-label="Матрица готовности класса">
        <div class="panel-head">
          <div>
            <h3 class="panel-title">Матрица готовности класса (Светофор ОГЭ)</h3>
            <p class="panel-subtitle">Процент правильных решений по номерам ОГЭ для каждого профиля.</p>
          </div>
        </div>
        ${profiles.length ? `<div class="table-responsive"><table class="table-results matrix-table">
          <thead><tr><th>Ученик</th>${ANSWER_COLUMNS.map((n)=>`<th>№${n}</th>`).join("")}</tr></thead>
          <tbody>
            ${profiles.map((p) => {
              const byTask = {};
              for (const n of ANSWER_COLUMNS) byTask[n] = { ok: 0, total: 0 };
              for (const r of allResults.filter((x) => String(x.profileCode||x.code||"").toUpperCase() === p.code || String(x.code||"").toUpperCase() === p.code)) {
                for (const a of (r.answers || [])) {
                  const q = (r.questions || []).find((qq)=>Number(qq.number)===Number(a.number)) || {};
                  const taskNum = Number(q.sourceTask || a.sourceTask || a.number);
                  if (!byTask[taskNum]) continue;
                  byTask[taskNum].total += 1;
                  if (a.correct) byTask[taskNum].ok += 1;
                }
              }
              return `<tr><td><b>${escapeHtml(p.name)}</b><div class="muted small">${escapeHtml(p.className||"")}</div></td>${ANSWER_COLUMNS.map((n)=>{ const s=byTask[n]; const pct=s.total?Math.round((s.ok/s.total)*100):null; const cls=pct==null?"matrix-na":pct>=80?"matrix-green":pct>=50?"matrix-yellow":"matrix-red"; return `<td><span class="matrix-cell ${cls}">${pct==null?"—":pct+"%"}</span></td>`; }).join("")}</tr>`;
            }).join("")}
          </tbody>
        </table></div>` : `<div class="empty-note">Нет профилей учеников.</div>`}
      </section>

      <div class="teacher-main-grid">
        <div class="teacher-sidebar">
          <div class="card">
            <div class="card-block-head">
              <h2>Профиль ученика (6 цифр)</h2>
              <p class="panel-subtitle">Создаёт постоянный ID профиля ученика. Не EVT и не тест.</p>
            </div>
            <div class="form-group">
              <label for="new-profile-name">Имя и фамилия</label>
              <input id="new-profile-name" class="task-answer-input" style="max-width:100%" placeholder="Иванов Иван">
            </div>
            <div class="form-group">
              <label for="new-profile-class">Класс (необязательно)</label>
              <input id="new-profile-class" class="task-answer-input" style="max-width:100%" placeholder="9А">
            </div>
            <div class="sidebar-actions">
              <button class="button button-primary" type="button" id="btn-create-profile">Создать профиль (6 цифр)</button>
            </div>
            <p id="created-profile-note" class="form-note hidden"></p>
          </div>

          <div class="card">
            <div class="card-block-head">
              <h2>Событие / Тест (EVT/TST)</h2>
              <p class="panel-subtitle">Событие/тест для класса. Для входа ученика по ID события используйте блок ниже.</p>
            </div>
            <div class="form-group">
              <label for="event-title">Название</label>
              <input id="event-title" class="task-answer-input" style="max-width:100%" placeholder="Пробник 9А">
            </div>
            <div class="sidebar-actions" style="gap:8px;display:flex;flex-wrap:wrap">
              <button class="button button-primary" type="button" id="btn-create-event">Создать событие</button>
              <button class="button button-ghost" type="button" id="btn-create-test">Создать тест</button>
            </div>
            <div class="sidebar-section" style="margin-top:14px;padding-top:14px;border-top:1px solid var(--border)">
              <div class="card-block-head"><h3 style="margin:0 0 6px">Пятиминутка по теме урока</h3><p class="panel-subtitle">Быстрый тест по 1-2 номерам ОГЭ.</p></div>
              <div class="form-group">
                <label>Номера ОГЭ</label>
                <div class="quick-topic-grid">
                  ${ANSWER_COLUMNS.map((n)=>`<label class="check-row"><input type="checkbox" class="quick-topic-num" value="${n}"> <span>№${n}</span></label>`).join("")}
                </div>
              </div>
              <div class="form-group">
                <label for="quick-topic-count">Задач на номер</label>
                <select id="quick-topic-count" class="task-answer-input" style="max-width:100%">
                  <option value="2">2</option><option value="3" selected>3</option><option value="4">4</option><option value="5">5</option>
                </select>
              </div>
              <div class="sidebar-actions">
                <button class="button button-primary" type="button" id="btn-create-quick-topic">Создать пятиминутку</button>
              </div>
            </div>
            <div class="form-group" style="margin-top:12px">
              <label for="event-select">Активное событие/тест</label>
              <select id="event-select" class="task-answer-input" style="max-width:100%">
                ${[...events.map(e=>({...e,_type:'event'})), ...customTests.map(t=>({...t,_type:'test'}))].length
                  ? [...events.map(e=>({code:e.code,label:`[Событие] ${e.title} (${e.code})`})), ...customTests.map(t=>({code:t.code,label:`[Тест] ${t.title} (${t.code})`}))].map(o=>`<option value="${escapeHtml(o.code)}" ${o.code===selectedEventCode?"selected":""}>${escapeHtml(o.label)}</option>`).join("")
                  : `<option value="">Нет событий/тестов</option>`}
              </select>
            </div>
            ${selectedCustomTest ? `<p class="form-note">ID теста: <b>${escapeHtml(selectedCustomTest.code)}</b> · Вопросов: ${selectedCustomTest.questions.length}</p>` : selectedEvent ? `<p class="form-note">ID события: <b>${escapeHtml(selectedEvent.code)}</b></p>` : `<p class="form-note">Создайте событие или тест.</p>`}
          </div>

          ${staffActor.role === "admin" ? `
          <div class="card">
            <div class="card-block-head">
              <h2>Учителя</h2>
              <p class="panel-subtitle">Назначьте учителей: они смогут входить по своему логину и паролю.</p>
            </div>
            <div class="form-group">
              <label for="new-teacher-name">Имя учителя</label>
              <input id="new-teacher-name" class="task-answer-input" style="max-width:100%" placeholder="Иванова М.А.">
            </div>
            <div class="form-group">
              <label for="new-teacher-login">Логин</label>
              <input id="new-teacher-login" class="task-answer-input" style="max-width:100%" placeholder="teacher1" autocomplete="off">
            </div>
            <div class="form-group">
              <label for="new-teacher-password">Пароль</label>
              <input id="new-teacher-password" type="text" class="task-answer-input" style="max-width:100%;-webkit-text-security:disc" placeholder="Пароль учителя" autocomplete="off" spellcheck="false" autocapitalize="off" data-lpignore="true" data-1p-ignore="true" name="teacher_new_secret">
            </div>
            <div class="sidebar-actions">
              <button class="button button-primary" type="button" id="btn-create-teacher">Добавить учителя</button>
            </div>
            <div class="sidebar-section">
              <div class="sidebar-section-header">
                <span class="sidebar-section-title">Назначенные учителя <span class="count-chip">${teachers.length}</span></span>
              </div>
              <div class="active-codes-list">
                ${teachers.length ? teachers.map((t) => `
                  <div class="code-item-row">
                    <span class="code-student" title="${escapeHtml(t.name)} (${escapeHtml(t.login)})">${escapeHtml(t.name)} · <code>${escapeHtml(t.login)}</code></span>
                    <button class="button button-ghost button-compact" type="button" data-delete-teacher="${escapeHtml(t.id)}">Удалить</button>
                  </div>`).join("") : '<div class="empty-note">Учителя не назначены.</div>'}
              </div>
            </div>
          </div>` : ""}

                    <div class="card">
            <div class="card-block-head">
              <h2>ID учеников</h2>
              <p class="panel-subtitle">Создайте 6-значные ID для выбранного события/теста.</p>
            </div>

            <div class="form-group">
              <label for="students-class">Класс (по умолчанию)</label>
              <input id="students-class" class="task-answer-input" style="max-width:100%" placeholder="9А" value="9А">
            </div>
            <div class="form-group">
              <label for="students-names">Список учеников</label>
              <textarea id="students-names" class="student-input-textarea" placeholder="Иванов И.&#10;Петрова А.&#10;Сидоров Д."></textarea>
            </div>
            <div class="sidebar-actions">
              <button class="button button-primary" type="button" id="btn-create-named-codes" ${selectedEvent ? "" : "disabled"}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14"/><path d="M5 12h14"/></svg>
                <span>Создать ID</span>
              </button>
            </div>

            <div class="sidebar-section">
              <div class="sidebar-section-header">
                <span class="sidebar-section-title">Активные ID <span class="count-chip">${activeCodes.length}</span></span>
                <button class="button button-ghost button-compact" type="button" id="copy-active-codes">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                  <span>Копировать</span>
                </button>
              </div>
              <div class="active-codes-list">
                ${activeCodes.length
      ? activeCodes
        .map(
          (c) => `
                    <div class="code-item-row">
                      <span class="code-badge">${escapeHtml(c.code)}</span>
                      <span class="code-student" title="${escapeHtml(c.studentName || "Ученик")} (${escapeHtml(c.className || "9А")})">${escapeHtml(c.studentName || "Ученик")} (${escapeHtml(c.className || "9А")})</span>
                    </div>`
        )
        .join("")
      : '<div class="empty-note">Нет активных ID. Создайте их выше.</div>'
    }
              </div>
            </div>

            ${staffActor.role === "admin" ? `
            <div class="sidebar-section sidebar-section-danger">
              <button class="button button-danger button-wide" type="button" id="clear-local-btn">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                <span>Очистить данные</span>
              </button>
            </div>` : ""}
          </div>

          <div class="card" id="custom-test-builder">
            <div class="card-block-head">
              <h2>Конструктор теста</h2>
              <p class="panel-subtitle">5–15 вопросов. Заполните и сохраните выбранный тест.</p>
            </div>
            ${selectedCustomTest ? `
              <div class="form-group">
                <label for="test-title-input">Название теста</label>
                <input id="test-title-input" class="task-answer-input" style="max-width:100%" value="${escapeHtml(selectedCustomTest.title)}">
              </div>
              <div id="test-questions-list" class="test-questions-list">
                ${selectedCustomTest.questions.map((q, idx) => `
                  <div class="test-q-row" data-qidx="${idx}">
                    <div class="test-q-head"><b>Вопрос ${idx + 1}</b><button class="button button-ghost button-compact" type="button" data-remove-q="${idx}">Удалить</button></div>
                    <input class="task-answer-input test-q-title" style="max-width:100%;margin-bottom:8px" placeholder="Заголовок (необязательно)" value="${escapeHtml(q.title || "")}">
                    <textarea class="student-input-textarea test-q-prompt" style="min-height:70px;margin-bottom:8px" placeholder="Текст вопроса">${escapeHtml(q.prompt || "")}</textarea>
                    <div style="display:grid;grid-template-columns:1fr 140px;gap:8px">
                      <input class="task-answer-input test-q-answer" style="max-width:100%" placeholder="Правильный ответ" value="${escapeHtml(q.answer || "")}">
                      <select class="task-answer-input test-q-type" style="max-width:100%">
                        <option value="text" ${q.answerType !== "number" ? "selected" : ""}>Текст</option>
                        <option value="number" ${q.answerType === "number" ? "selected" : ""}>Число</option>
                      </select>
                    </div>
                  </div>`).join("")}
              </div>
              <div class="sidebar-actions" style="gap:8px;display:flex;flex-wrap:wrap;margin-top:12px">
                <button class="button button-ghost" type="button" id="btn-add-question">Добавить вопрос</button>
                <button class="button button-ghost" type="button" id="btn-ai-generate">Сгенерировать с ИИ</button>
                <button class="button button-primary" type="button" id="btn-save-test">Сохранить тест</button>
                <button class="button button-danger" type="button" id="btn-delete-test">Удалить тест</button>
              </div>
              <p id="test-save-note" class="form-note"></p>
            ` : `<p class="form-note">Выберите тест или создайте новый кнопкой «Создать тест».</p>`}
          </div>

          <div class="card">
            <div class="card-block-head">
              <h2>ИИ (Gemini)</h2>
              <p class="panel-subtitle">Ключ хранится в Supabase и кэшируется локально.</p>
            </div>
            <div class="form-group">
              <label for="ai-api-key">API ключ Gemini</label>
              <input id="ai-api-key" type="text" class="task-answer-input" style="max-width:100%;-webkit-text-security:disc" placeholder="AIza..." autocomplete="off" spellcheck="false" autocapitalize="off" data-lpignore="true" data-1p-ignore="true" name="gemini_api_token">
            </div>
            <label class="check-row"><input type="checkbox" id="ai-enabled"> <span>Включить ИИ</span></label>
            <div class="sidebar-actions" style="gap:8px;display:flex;flex-wrap:wrap">
              <button class="button button-primary" type="button" id="btn-save-ai">Сохранить настройки ИИ</button>
            </div>
            <p id="ai-save-note" class="form-note"></p>
          </div>
        </div>

        <div class="teacher-content">
          <div class="card">
            <div class="results-header">
              <div>
                <h2>Ведомость результатов</h2>
                <p class="panel-subtitle">Всего записей: ${sortedResults.length}</p>
              </div>
              <div class="results-header-actions">
                <button class="button button-primary" type="button" id="download-csv-btn">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/></svg>
                  <span>Скачать CSV</span>
                </button>
              </div>
            </div>

            <div class="table-responsive">
              ${sortedResults.length
      ? `
                <table class="table-results">
                  <thead>
                    <tr>
                      <th class="col-student">Ученик (Имя)</th>
                      <th class="col-class">Класс</th>
                      <th class="col-code">ID</th>
                      <th class="col-event">Событие</th>
                      <th class="col-date">Дата</th>
                      <th class="col-time">Время</th>
                      <th class="col-score">Баллы</th>
                      <th class="col-answers">Ответы по заданиям</th>
                      <th class="col-exits">Выходы</th>
                      <th class="col-status">Статус</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${sortedResults
        .map(
          (res) => `
                      <tr>
                        <td class="col-student"><b>${escapeHtml(res.studentName || res.fullName || "—")}</b></td>
                        <td class="col-class">${escapeHtml(res.className || "—")}</td>
                        <td class="col-code"><code>${escapeHtml(res.code)}</code></td>
                        <td class="col-event">${res.eventCode ? `<div><b>${escapeHtml(res.eventTitle || "Событие")}</b><div class="muted small">${escapeHtml(res.eventCode)}</div></div>` : '<span class="muted">Тренировка</span>'}</td>
                        <td class="col-date">${escapeHtml(new Date(res.finishedAt).toLocaleString("ru-RU"))}</td>
                        <td class="col-time">${formatDuration(res.durationSeconds)}</td>
                        <td class="col-score score-cell">${res.score} / ${(res.answers||[]).length || 8}</td>
                        <td class="col-answers answers-cell">
                          ${(res.answers || [])
              .map((a) => `№${a.number}: «${escapeHtml(a.answer || "—")}» ${a.correct ? "✓" : "✗"}`)
              .join(" · ")}
                        </td>
                        <td class="col-exits"><span style="color:${res.tabSwitches > 0 ? "var(--danger-text)" : "inherit"};font-weight:700">${res.mode === "practice" ? "—" : res.tabSwitches}</span></td>
                        <td class="col-status">
                          <span class="status-badge ${res.status.includes("Принудительно") ? "forced" : "completed"}">
                            ${escapeHtml(res.status)}
                          </span>
                        </td>
                      </tr>`
        )
        .join("")}
                  </tbody>
                </table>`
      : '<div class="empty-state">Результатов пока нет.</div>'
    }
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  // Обработчики панели учителя
  $("#teacher-home")?.addEventListener("click", () => showView("login-view"));
  $("#teacher-logout")?.addEventListener("click", () => {
    clearStaffSession();
    staffActor = null;
    showView("login-view");
  });

  $("#btn-create-profile")?.addEventListener("click", async () => {
    const name = $("#new-profile-name").value.trim();
    const className = $("#new-profile-class").value.trim();
    const note = $("#created-profile-note");
    try {
      const profile = await registerProfile({ name, className });
      $("#new-profile-name").value = "";
      $("#new-profile-class").value = "";
      if (note) {
        note.textContent = `Профиль создан: ${profile.name} — ID ${profile.code} (6 цифр).`;
        note.classList.remove("hidden");
      }
      modal(`<h2>Профиль создан</h2><p><b>${escapeHtml(profile.name)}</b></p><p>ID профиля: <code style="font-size:20px;font-weight:700">${escapeHtml(profile.code)}</code></p><div class="modal-actions"><button class="button button-primary" type="button" id="modal-ok">ОК</button></div>`);
      $("#modal-ok")?.addEventListener("click", clearModal);
    } catch (err) { alert(err.message || "Не удалось создать профиль."); }
  });

  $("#btn-create-event")?.addEventListener("click", async () => {
    const title = $("#event-title").value.trim();
    try {
      const ev = await createEvent({ title, owner: staffActor.name });
      window.__selectedEventCode = ev.code;
      await renderTeacher();
    } catch (err) { alert(err.message || "Не удалось создать событие."); }
  });
  $("#event-select")?.addEventListener("change", async (e) => {
    window.__selectedEventCode = e.target.value;
    await renderTeacher();
  });

  if (staffActor.role === "admin") {
    $("#btn-create-teacher")?.addEventListener("click", async () => {
      const name = $("#new-teacher-name").value.trim();
      const login = $("#new-teacher-login").value.trim();
      const password = $("#new-teacher-password").value.trim();
      try {
        await createTeacher({ name, login, password });
        await renderTeacher();
      } catch (err) {
        alert(err.message || "Не удалось добавить учителя.");
      }
    });
    document.querySelectorAll("[data-delete-teacher]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-delete-teacher");
        if (!id) return;
        if (!confirm("Удалить этого учителя?")) return;
        await deleteTeacher(id);
        await renderTeacher();
      });
    });
    $("#clear-local-btn")?.addEventListener("click", () => {
      modal(`
        <div class="modal-header">
          <div class="modal-icon modal-icon-danger" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
          </div>
          <div>
            <h2>Очистить данные?</h2>
            <p>Будут удалены локальные коды, результаты и учителя на этом устройстве. Действие нельзя отменить.</p>
          </div>
        </div>
        <div class="modal-actions">
          <button class="button button-ghost" type="button" id="cancel-clear">Отмена</button>
          <button class="button button-danger" type="button" id="confirm-clear">Очистить</button>
        </div>
      `);
      $("#cancel-clear").addEventListener("click", clearModal);
      $("#confirm-clear").addEventListener("click", async () => {
        await clearLocalData();
        clearModal();
        clearStaffSession();
        staffActor = null;
        showView("login-view");
      });
    });
  }

  $("#btn-create-named-codes")?.addEventListener("click", async () => {
    const rawNames = $("#students-names").value;
    const defaultCls = $("#students-class").value.trim() || "9А";
    const names = rawNames.split("\n").map((s) => s.trim()).filter(Boolean);
    const ev = selectedEvent;
    if (!ev) { alert("Сначала выберите событие/тест."); return; }
    if (names.length === 0) { alert("Введите хотя бы одно имя ученика."); return; }
    const btn = $("#btn-create-named-codes");
    if (btn) btn.disabled = true;
    try {
      const created = await createStudentCodes(names, defaultCls, ev);
      $("#students-names").value = "";
      await renderTeacher();
      const list = created.map((c) => `<div><code>${escapeHtml(c.code)}</code> — ${escapeHtml(c.studentName)}</div>`).join("");
      modal(`
        <h2>ID учеников созданы</h2>
        <p><b>${escapeHtml(ev.title)}</b> (${escapeHtml(ev.code)})</p>
        <div style="margin:12px 0;max-height:240px;overflow:auto">${list || "—"}</div>
        <div class="modal-actions"><button class="button button-primary" type="button" id="modal-ok">ОК</button></div>
      `);
      $("#modal-ok").addEventListener("click", clearModal);
    } catch (err) {
      alert(err.message || "Не удалось создать ID");
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  $("#copy-active-codes")?.addEventListener("click", async () => {
    const active = activeCodes;
    if (!active.length) {
      alert("Нет активных ID.");
      return;
    }
    const text = active
      .map((item) => `${item.code} — ${item.studentName || "Ученик"} (${item.className || "9А"})`)
      .join("\n");

    try {
      await navigator.clipboard.writeText(text);
      alert(`Скопировано: ${active.length}`);
    } catch {
      modal(`
        <div class="modal-header">
          <div class="modal-icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
          </div>
          <div>
            <h2>Список активных кодов</h2>
            <p>Скопируйте коды вручную.</p>
          </div>
        </div>
        <textarea class="student-input-textarea" style="min-height:160px" readonly>${escapeHtml(text)}</textarea>
        <div class="modal-actions">
          <button class="button button-primary" type="button" id="close-copy">Закрыть</button>
        </div>
      `);
      $("#close-copy").addEventListener("click", clearModal);
    }
  });

  // Custom test builder handlers
  $("#btn-create-test")?.addEventListener("click", async () => {
    const title = $("#event-title").value.trim() || "Новый тест";
    try {
      const code = makeTestCode();
      const test = await saveCustomTest({
        code, title, owner: staffActor.name, active: true,
        questions: Array.from({ length: 5 }, (_, i) => ({ number: i+1, title: `Вопрос ${i+1}`, prompt: "", answer: "", answerType: "text" })),
      }, { draft: true });
      window.__selectedEventCode = test.code;
      await renderTeacher();
    } catch (err) { alert(err.message || "Не удалось создать тест."); }
  });

  $("#btn-create-quick-topic")?.addEventListener("click", async () => {
    const nums = Array.from(document.querySelectorAll(".quick-topic-num:checked")).map((x) => Number(x.value)).filter(Boolean);
    if (nums.length < 1 || nums.length > 2) { alert("Выберите 1 или 2 номера ОГЭ."); return; }
    const countPer = Math.min(5, Math.max(1, Number($("#quick-topic-count")?.value || 3)));
    const titleBase = $("#event-title").value.trim() || `Пятиминутка №${nums.join(", №")}`;
    try {
      const questions = createMixedPractice(nums, countPer);
      const code = makeTestCode();
      const test = await saveCustomTest({
        code, title: titleBase, owner: staffActor.name, active: true, questions,
      });
      window.__selectedEventCode = test.code;
      await renderTeacher();
      modal(`<h2>Пятиминутка создана</h2><p><b>${escapeHtml(test.title)}</b></p><p>ID: <code style="font-size:20px;font-weight:700">${escapeHtml(test.code)}</code></p><div class="modal-actions"><button class="button button-primary" type="button" id="modal-ok">ОК</button></div>`);
      $("#modal-ok")?.addEventListener("click", clearModal);
    } catch (err) { alert(err.message || "Не удалось создать пятиминутку."); }
  });

  $("#btn-add-question")?.addEventListener("click", async () => {
    if (!selectedCustomTest) return;
    if (selectedCustomTest.questions.length >= 15) { alert("Максимум 15 вопросов."); return; }
    const q = collectTestQuestionsFromDom();
    q.push({ number: q.length + 1, title: `Вопрос ${q.length + 1}`, prompt: "", answer: "", answerType: "text" });
    await saveCustomTest({ ...selectedCustomTest, questions: q, title: $("#test-title-input")?.value?.trim() || selectedCustomTest.title }, { draft: true });
    await renderTeacher();
  });

  document.querySelectorAll("[data-remove-q]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!selectedCustomTest) return;
      const idx = Number(btn.getAttribute("data-remove-q"));
      let q = collectTestQuestionsFromDom();
      if (q.length <= 5) { alert("Минимум 5 вопросов."); return; }
      q.splice(idx, 1);
      q = q.map((item, i) => ({ ...item, number: i + 1 }));
      await saveCustomTest({ ...selectedCustomTest, questions: q, title: $("#test-title-input")?.value?.trim() || selectedCustomTest.title }, { draft: true });
      await renderTeacher();
    });
  });

  $("#btn-save-test")?.addEventListener("click", async () => {
    if (!selectedCustomTest) return;
    const note = $("#test-save-note");
    try {
      const questions = collectTestQuestionsFromDom();
      const title = $("#test-title-input")?.value?.trim() || selectedCustomTest.title;
      if (questions.some((q) => !q.prompt.trim() || !q.answer.trim())) throw new Error("Заполните текст и ответ для каждого вопроса.");
      await saveCustomTest({ ...selectedCustomTest, title, questions });
      if (note) note.textContent = "Тест сохранён.";
      await renderTeacher();
    } catch (err) { if (note) note.textContent = err.message || "Ошибка сохранения."; else alert(err.message); }
  });

  $("#btn-delete-test")?.addEventListener("click", async () => {
    if (!selectedCustomTest) return;
    if (!confirm("Удалить этот тест?")) return;
    await deleteCustomTest(selectedCustomTest.code);
    window.__selectedEventCode = "";
    await renderTeacher();
  });

  $("#btn-ai-generate")?.addEventListener("click", async () => {
    if (!selectedCustomTest) return;
    const note = $("#test-save-note");
    const btn = $("#btn-ai-generate");
    const prev = btn?.textContent;
    if (btn) { btn.disabled = true; btn.textContent = "Генерация..."; }
    try {
      const title = $("#test-title-input")?.value?.trim() || selectedCustomTest.title;
      const count = Math.min(15, Math.max(5, selectedCustomTest.questions.length || 5));
      const questions = await generateAiQuestions({ title: `ОГЭ: ${title}`, count, topic: title });
      await saveCustomTest({ ...selectedCustomTest, title, questions });
      if (note) note.textContent = "Вопросы сгенерированы ИИ.";
      await renderTeacher();
    } catch (err) {
      if (note) note.textContent = err.message || "Ошибка ИИ.";
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = prev || "Сгенерировать с ИИ"; }
    }
  });

  // AI config
  try {
    const aiCfg = await getAiConfig();
    const aiKey = $("#ai-api-key");
    const aiEnabled = $("#ai-enabled");
    if (aiKey) aiKey.value = aiCfg.apiKey || "";
    if (aiEnabled) aiEnabled.checked = !!aiCfg.enabled;
  } catch {}
  $("#btn-save-ai")?.addEventListener("click", async () => {
    const n = $("#ai-save-note");
    const btn = $("#btn-save-ai");
    if (btn) btn.disabled = true;
    try {
      await saveAiConfig({ apiKey: $("#ai-api-key")?.value?.trim() || "", enabled: !!$("#ai-enabled")?.checked });
      if (n) n.textContent = "Настройки ИИ сохранены (Supabase + локально).";
    } catch (err) {
      if (n) n.textContent = err.message || "Не удалось сохранить настройки ИИ.";
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  $("#download-csv-btn")?.addEventListener("click", () => downloadCsv(sortedResults));
  } catch (err) {
    console.error("renderTeacher error", err);
    $("#teacher-view").innerHTML = `<div class="card" style="margin:24px"><h2>Ошибка панели учителя</h2><p class="form-error" style="display:block">${escapeHtml(err?.message || String(err))}</p><button class="button button-primary" id="teacher-back-error">На главную</button></div>`;
    $("#teacher-back-error")?.addEventListener("click", () => showView("login-view"));
  }
}

function csvCell(value) {
  return `"${String(value ?? "").replace(/"/g, '""')}"`;
}

function downloadCsv(results) {
  const maxQ = results.reduce((m, r) => Math.max(m, (r.answers || []).length, 0), 0) || 8;
  const answerColumns = Array.from({ length: maxQ }, (_, i) => i + 1);
  const header = [
    "Имя",
    "Класс",
    "ID",
    "Событие/Тест",
    "Режим",
    "Дата начала",
    "Дата завершения",
    "Время",
    "Баллы",
    ...answerColumns.map((n) => `Вопрос ${n}`),
    "Выходы",
    "Статус",
  ];

  const lines = [
    header,
    ...results.map((res) => {
      const answerMap = Object.fromEntries(
        (res.answers || []).map((item) => [
          item.number,
          `${item.answer || ""}${item.correct ? " (верно)" : " (неверно)"}`,
        ])
      );
      const total = res.total || (res.answers || []).length || 8;
      return [
        res.studentName || res.fullName || "",
        res.className || "",
        res.code,
        res.eventTitle || res.eventCode || "",
        res.mode || "",
        new Date(res.startedAt).toLocaleString("ru-RU"),
        new Date(res.finishedAt).toLocaleString("ru-RU"),
        formatDuration(res.durationSeconds),
        `${res.score}/${total}`,
        ...answerColumns.map((n) => {
          const a = (res.answers || [])[n - 1];
          return a ? `${a.answer || ""}${a.correct ? " (верно)" : " (неверно)"}` : "";
        }),
        res.tabSwitches || 0,
        res.status,
      ];
    }),
  ]
    .map((row) => row.map(csvCell).join(";"))
    .join("\r\n");

  const blob = new Blob(["\uFEFF", lines], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `oge-vedomost-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

// Запуск инициализации приложения
initialize();


