import { grade, itemKey, progress, shuffle, validateBank } from "./core.js";
import { starterBank } from "./data.js";

const app = document.querySelector("#app");
const modeNames = { study: "Studiu", practice: "Antrenament", exam: "Examen", review: "Consolidare", audio: "Audio" };
const empty = { banks: [], attempts: [], exam: null };
let data, db, builtIn, session, timer;
let filters = { disciplineId: "", chapterId: "", origin: "" };

function node(tag, value = "", className = "") {
  const element = document.createElement(tag);
  element.textContent = value;
  element.className = className;
  return element;
}

function button(text, action, secondary = false) {
  const element = node("button", text, secondary ? "secondary" : "");
  element.type = "button";
  element.onclick = action;
  return element;
}

function select(label, entries, value = "") {
  const wrapper = node("label", label + " ");
  const input = node("select");
  for (const [id, text] of entries) {
    const option = node("option", text);
    option.value = id;
    input.append(option);
  }
  input.value = value;
  wrapper.append(input);
  return { wrapper, input };
}

function message(error) {
  const output = document.querySelector("#message") ?? app.appendChild(node("p", "", "error"));
  output.setAttribute("role", "alert");
  output.textContent = error.message ?? error;
}

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("iti-quiz-studio", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("data");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function readData() {
  return new Promise((resolve, reject) => {
    const request = db.transaction("data").objectStore("data").get("state");
    request.onsuccess = () => resolve(request.result ?? empty);
    request.onerror = () => reject(request.error);
  });
}

async function save(update) {
  const transaction = db.transaction("data", "readwrite");
  const store = transaction.objectStore("data");
  let next;
  await new Promise((resolve, reject) => {
    const request = store.get("state");
    request.onsuccess = () => {
      try {
        next = update(request.result ?? empty);
        store.put(next, "state");
      } catch (error) {
        reject(error);
        transaction.abort();
      }
    };
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
  data = next;
}

function questions() {
  return [builtIn, ...data.banks].flatMap(bank => bank.questions
    .filter(q => q.review.status === "verified")
    .map(q => ({ ...q, bankId: bank.bankId, sources: bank.sources })));
}

function selected(items) {
  return items.filter(q => Object.entries(filters).every(([key, value]) => !value || q[key] === value));
}

function download(filename, payload) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
  const link = node("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function readImport(file) {
  if (!file || file.size > 25 * 1024 * 1024) throw new Error("Alege un fișier JSON de maximum 25 MB.");
  const body = JSON.parse((await file.text()).replace(/^\uFEFF/, ""));
  if (body.schemaVersion === 1 && body.kind === "progress") {
    if (!Array.isArray(body.attempts) || !body.attempts.every(a => typeof a.id === "string" &&
        typeof a.key === "string" && Number.isFinite(a.at) && typeof a.correct === "boolean")) {
      throw new Error("Fișierul de progres conține încercări invalide.");
    }
    return {
      description: body.attempts.length + " încercări. Încercările existente cu același ID se păstrează.",
      update: current => {
        const merged = new Map(current.attempts.map(a => [a.id, a]));
        for (const attempt of body.attempts) {
          if (!merged.has(attempt.id)) merged.set(attempt.id, attempt);
        }
        return { ...current, attempts: [...merged.values()] };
      }
    };
  }
  const bank = validateBank(body);
  if (bank.bankId === builtIn.bankId) throw new Error("Identificatorul este rezervat băncii incluse.");
  return {
    description: bank.bankId + " · " + bank.questions.length + " întrebări · revizia " + bank.bankVersion,
    update: current => {
      const previous = current.banks.find(candidate => candidate.bankId === bank.bankId);
      if (previous && previous.bankVersion >= bank.bankVersion) throw new Error("Există deja această revizie a băncii sau una mai recentă.");
      return { ...current, banks: [...current.banks.filter(candidate => candidate.bankId !== bank.bankId), bank] };
    }
  };
}

function transferPanel() {
  const details = node("details", "", "card");
  details.append(node("summary", "Import și export"));
  const controls = node("div", "", "row");
  controls.append(button("Exportă progresul", () => download("iti-progres.json",
    { schemaVersion: 1, kind: "progress", attempts: data.attempts }), true));
  for (const bank of [builtIn, ...data.banks]) {
    controls.append(button("Exportă " + bank.bankId, () => download(bank.bankId + ".json", bank), true));
  }
  const input = node("input");
  input.type = "file";
  input.accept = ".json,application/json";
  const label = node("label", "Alege o bancă sau un fișier de progres JSON");
  label.append(node("br"), input);
  const preview = node("div");
  input.onchange = async () => {
    preview.replaceChildren();
    try {
      const change = await readImport(input.files[0]);
      preview.append(node("p", change.description), button("Confirmă importul", async event => {
        event.currentTarget.disabled = true;
        try {
          await save(change.update);
          home("Import salvat pe acest dispozitiv.");
        } catch (error) {
          message(error);
        }
      }));
    } catch (error) {
      message(error);
    }
  };
  details.append(controls, label, preview);
  return details;
}

function home(status = "") {
  clearInterval(timer);
  window.speechSynthesis?.cancel();
  session = null;
  const items = questions();
  const known = new Set(items.map(itemKey));
  const history = data.attempts.filter(a => known.has(a.key));
  const scheduled = progress(history);
  const due = q => (scheduled.get(itemKey(q))?.due ?? Infinity) <= Date.now();
  const stats = node("div", "", "stats");
  for (const [number, label] of [[scheduled.size, "Întrebări parcurse"],
    [history.length ? Math.round(history.filter(a => a.correct).length / history.length * 100) + "%" : "—", "Răspunsuri corecte"],
    [items.filter(due).length, "De repetat"]]) {
    const stat = node("div", label);
    stat.prepend(node("strong", String(number)));
    stats.append(stat);
  }
  const controls = node("section", "", "card");
  const all = label => [["", label]];
  const available = key => [...new Set(items.filter(q => key !== "chapterId" || !filters.disciplineId ||
    q.disciplineId === filters.disciplineId).map(q => q[key]))].map(value => [value, value]);
  const fields = node("div", "", "row");
  for (const [key, label, entries] of [
    ["disciplineId", "Disciplină", [...all("Toate"), ...available("disciplineId")]],
    ["chapterId", "Capitol", [...all("Toate"), ...available("chapterId")]],
    ["origin", "Proveniență", [...all("Toate"), ["original", "Originale"], ["supplemental", "Suplimentare"]]]
  ]) {
    const field = select(label, entries, filters[key]);
    field.input.onchange = () => {
      filters[key] = field.input.value;
      if (key === "disciplineId") filters.chapterId = "";
      home();
      app.querySelector('[data-filter="' + key + '"]')?.focus();
    };
    field.input.dataset.filter = key;
    fields.append(field.wrapper);
  }
  const chosen = selected(items);
  const modes = node("div", "", "modes");
  for (const [mode, label] of Object.entries(modeNames)) {
    modes.append(button(label, () => {
      if (mode === "exam") return setupExam(chosen);
      const pool = mode === "review" ? chosen.filter(due) : chosen;
      if (!pool.length) return message(mode === "review" ? "Nu ai întrebări scadente pentru filtrele alese." : "Nu sunt întrebări pentru filtrele alese.");
      session = { mode, items: pool, index: 0, responses: [] };
      renderQuestion();
    }));
  }
  controls.append(node("h2", "Alege ce vrei să exersezi"), fields, modes);
  if (data.exam) controls.append(button("Reia examenul salvat", () => resumeExam(data.exam), true));
  const notice = node("p", status);
  notice.id = "message";
  notice.setAttribute("role", "status");
  const originals = items.filter(q => q.origin === "original" && q.assessmentId === "iti-birotica-2026-12-09");
  const full = new Set(originals.map(q => q.originalNumber).filter(n => n >= 1 && n <= 70));
  app.replaceChildren(node("p", "Pregătire pentru examenele ITI", "meta"), node("h1", "Învață în ritmul tău."),
    stats, controls, node("p", "Recapitulare 9 decembrie · " + full.size + "/70 originale validate în banca dispozitivului. În inventar sunt confirmate vizual 10 capturi.", "meta"),
    notice, transferPanel());
}

function setupExam(pool) {
  if (data.exam) return resumeExam(data.exam);
  if (!pool.length) return message("Nu sunt întrebări pentru filtrele alese.");
  const full = new Map();
  for (const q of questions()) {
    if (q.origin === "original" && q.assessmentId === "iti-birotica-2026-12-09" && q.originalNumber <= 70) full.set(q.originalNumber, q);
  }
  const form = node("form", "", "card");
  const field = (label, value, max) => {
    const wrapper = node("label", label + " ");
    const input = node("input");
    Object.assign(input, { type: "number", min: 1, max, value, required: true });
    wrapper.append(input);
    form.append(wrapper);
    return input;
  };
  form.append(node("h1", "Examen"));
  const count = field("Întrebări", Math.min(20, pool.length), pool.length);
  const minutes = field("Minute", 25, 180);
  const submit = node("button", "Începe simularea");
  form.append(submit);
  const start = async items => {
    try {
      const exam = { id: crypto.randomUUID(), mode: "exam", items, index: 0, responses: [],
        deadline: Date.now() + minutes.valueAsNumber * 60000 };
      await save(current => {
        if (current.exam) throw new Error("Există deja un examen în curs.");
        return { ...current, exam };
      });
      resumeExam(exam);
    } catch (error) { message(error); }
  };
  form.onsubmit = event => {
    event.preventDefault();
    start(shuffle(pool).slice(0, count.valueAsNumber));
  };
  if (full.size === 70) form.append(button("Începe recapitularea originală · 70 întrebări", () => {
    if (minutes.reportValidity()) start([...full.values()].sort((a, b) => a.originalNumber - b.originalNumber));
  }, true));
  app.replaceChildren(button("Înapoi", () => home(), true), form);
}

function resumeExam(exam) {
  session = structuredClone(exam);
  if (Date.now() >= session.deadline || session.index >= session.items.length) return finishExam();
  renderQuestion();
}

function answerForm(q) {
  const form = node("form");
  const group = node("fieldset");
  group.append(node("legend", q.interaction.selectionCount ? "Alege " + q.interaction.selectionCount + " variante" : "Răspuns"));
  const control = q.interaction;
  if (q.type === "matching") {
    for (const label of control.fields) {
      const field = select(label, [["", "Alege"], ...control.options.map(option => [option.id, option.label])]);
      field.input.required = true;
      group.append(field.wrapper);
    }
  } else if (control.fields) {
    for (const label of control.fields) {
      const wrapper = node("label", label);
      const input = node(q.type === "code_interpretation" ? "textarea" : "input");
      wrapper.append(node("br"), input);
      group.append(wrapper);
    }
  } else {
    const options = q.type === "true_false" ? [{ id: "true", label: "Adevărat" }, { id: "false", label: "Fals" }] : control.options;
    for (const option of options) {
      const wrapper = node("label", "", "choice");
      const input = node("input");
      input.type = q.type === "multiple_choice" ? "checkbox" : "radio";
      input.required = input.type === "radio";
      input.name = "option";
      input.value = option.id;
      wrapper.append(input, node("span", option.label));
      group.append(wrapper);
    }
  }
  form.append(group, node("button", "Confirmă răspunsul"));
  const read = () => {
    if (control.fields) return [...group.querySelectorAll("input,select,textarea")].map(input => input.value);
    const values = [...group.querySelectorAll(":checked")].map(input => input.value);
    if (q.type === "multiple_choice") return values;
    return q.type === "true_false" ? values[0] === "true" : values[0];
  };
  return { form, read };
}

function answerText(q) {
  if (q.type === "true_false") return q.answer ? "Adevărat" : "Fals";
  if (q.interaction.options) {
    return [q.answer].flat().map((id, index) => {
      const label = q.interaction.options.find(option => option.id === id).label;
      return q.type === "matching" ? q.interaction.fields[index] + " → " + label : label;
    }).join(" · ");
  }
  return q.answer.map((variants, index) => q.interaction.fields[index] + " → " + variants.join(" / ")).join(" · ");
}

function solution(q, summary = "Răspuns și explicație") {
  const details = node("details", "", "card");
  details.append(node("summary", summary), node("p", answerText(q)), node("p", q.explanation));
  return details;
}

function audio(q) {
  const panel = node("div");
  const segments = [q.prompt, ...(q.audio?.segments ?? []), q.explanation];
  let index = 0;
  const transcript = node("p", segments[index]);
  const speed = select("Viteză", [["0.8", "0,8×"], ["1", "1×"], ["1.2", "1,2×"]], "1");
  let playbackRequest = 0;
  const speak = async () => {
    const request = ++playbackRequest;
    const engine = window.speechSynthesis;
    const findVoice = () => engine?.getVoices().find(v => v.localService && /^ro(?:-|$)/i.test(v.lang));
    let voice = findVoice();
    if (engine && !engine.getVoices().length) {
      await new Promise(resolve => {
        const loaded = () => {
          clearTimeout(timeout);
          engine.removeEventListener("voiceschanged", loaded);
          resolve();
        };
        const timeout = setTimeout(loaded, 1200);
        engine.addEventListener("voiceschanged", loaded, { once: true });
        if (engine.getVoices().length) loaded();
      });
      voice = findVoice();
    }
    if (!panel.isConnected || request !== playbackRequest) return;
    if (!voice) return message("Nu este disponibilă o voce românească locală. Transcriptul este disponibil.");
    engine.cancel();
    const utterance = new SpeechSynthesisUtterance(segments[index]);
    utterance.lang = voice.lang;
    utterance.voice = voice;
    utterance.rate = Number(speed.input.value);
    utterance.onstart = () => {
      if (panel.isConnected && request === playbackRequest) document.querySelector("#message").textContent = "";
    };
    utterance.onerror = event => {
      if (panel.isConnected && request === playbackRequest && !["interrupted", "canceled"].includes(event.error)) {
        message("Redarea nu a pornit. Transcriptul este disponibil.");
      }
    };
    engine.speak(utterance);
  };
  const next = button("Propoziția următoare", () => {
    playbackRequest++;
    window.speechSynthesis?.cancel();
    index = (index + 1) % segments.length;
    transcript.textContent = segments[index];
  }, true);
  const row = node("div", "", "row");
  row.append(button("Redă / repetă", speak),
    button("Pauză", () => window.speechSynthesis?.pause(), true),
    button("Continuă", () => window.speechSynthesis?.resume(), true), next, speed.wrapper);
  panel.append(transcript, row);
  return panel;
}

function attempt(q, correct, id = crypto.randomUUID()) {
  return { id, correct, key: itemKey(q), at: Date.now() };
}

async function finishExam() {
  clearInterval(timer);
  const exam = session;
  if (!exam || exam.finishing) return;
  exam.finishing = true;
  try {
    await save(current => {
      if (current.exam?.id !== exam.id) return current;
      const evaluated = current.exam.items.map((q, index) => attempt(q, current.exam.responses[index]?.correct ?? false, exam.id + ":" + index));
      return { ...current, exam: null, attempts: [...current.attempts, ...evaluated] };
    });
    if (session !== exam) return;
    const correct = exam.responses.filter(response => response.correct).length;
    app.replaceChildren(node("h1", "Rezultatul examenului"), node("p", correct + " / " + exam.items.length + " puncte"),
      button("Acasă", () => home()), ...exam.items.map((q, i) =>
        solution(q, (i + 1) + ". " + q.prompt + " — " + (exam.responses[i]?.correct ? "Corect" : exam.responses[i] ? "Greșit" : "Fără răspuns"))));
  } catch (error) {
    exam.finishing = false;
    message(error);
  }
}

function renderQuestion() {
  clearInterval(timer);
  window.speechSynthesis?.cancel();
  const active = session;
  const q = active.items[active.index];
  if (!q) return active.mode === "exam" ? finishExam() : home("Sesiune încheiată.");
  const card = node("article", "", "card");
  const top = node("div", "", "row");
  top.append(button("Acasă", () => home(), true),
    node("span", modeNames[active.mode] + " · " + (active.index + 1) + "/" + active.items.length));
  const headline = node("h2", q.prompt);
  headline.tabIndex = -1;
  card.append(node("p", q.disciplineId + " · " + q.chapterId + " · " +
    (q.origin === "original" ? "Original #" + q.originalNumber : "Suplimentară"), "meta"), headline);
  for (const media of q.media ?? []) {
    const image = node("img");
    image.src = media.src;
    image.alt = media.alt;
    const zoom = node("details");
    const description = node("summary", "Vezi și mărește imaginea");
    zoom.append(description, image, button("Comută imaginea la dimensiunea originală", () => {
      image.classList.toggle("original-size");
    }, true));
    zoom.open = true;
    card.append(zoom);
  }
  if (q.interaction.code) {
    const pre = node("pre");
    pre.append(node("code", q.interaction.code));
    card.append(pre);
  }
  const next = button("Mai departe", () => { active.index++; renderQuestion(); });
  if (active.mode === "study" || active.mode === "audio") {
    if (active.mode === "audio") card.append(audio(q));
    card.append(solution(q), next);
  } else {
    const { form, read } = answerForm(q);
    card.append(form);
    form.onsubmit = async event => {
      event.preventDefault();
      if (active.mode === "exam" && Date.now() >= active.deadline) return finishExam();
      const value = read();
      if (q.type === "multiple_choice" && (!value.length || (q.interaction.selectionCount && value.length !== q.interaction.selectionCount))) {
        return message("Alege numărul cerut de opțiuni.");
      }
      const controls = [...form.elements];
      controls.forEach(control => { control.disabled = true; });
      const correct = grade(q, value);
      try {
        if (active.mode === "exam") {
          await save(current => {
            const exam = current.exam;
            if (exam?.id !== active.id || exam.index !== active.index) throw new Error("Examenul a fost actualizat într-o altă fereastră.");
            if (Date.now() >= exam.deadline) return current;
            return { ...current, exam: { ...exam, index: exam.index + 1, responses: [...exam.responses, { value, correct }] } };
          });
          if (session !== active) return;
          if (!data.exam) return home("Examenul a fost predat.");
          return resumeExam(data.exam);
        }
        await save(current => ({ ...current, attempts: [...current.attempts, attempt(q, correct)] }));
        if (session !== active) return;
        const feedback = solution(q, correct ? "Corect" : "Mai exersează");
        feedback.open = true;
        card.append(feedback, next);
        if (!correct && active.mode === "review") card.append(button("Repetă acum", () => renderQuestion(), true));
        next.focus();
      } catch (error) {
        controls.forEach(control => { control.disabled = false; });
        message(error);
      }
    };
  }
  if (active.mode !== "exam") {
    card.append(node("p", q.sourceRefs.map(ref =>
      q.sources.find(source => source.id === ref.sourceId).title + " · " + ref.locator).join(" / "), "meta"));
  }
  const notice = node("p", "", "error");
  notice.id = "message";
  notice.setAttribute("role", "status");
  app.replaceChildren(top, card, notice);
  headline.focus();
  if (active.mode === "exam") {
    const clock = node("span");
    top.append(clock, button("Predă examenul", finishExam, true));
    const tick = () => {
      const seconds = Math.max(0, Math.ceil((active.deadline - Date.now()) / 1000));
      clock.textContent = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
      if (!seconds) finishExam();
    };
    timer = setInterval(tick, 250);
    tick();
  }
}

try {
  [db, builtIn] = await Promise.all([openDb(), starterBank().then(validateBank)]);
  data = await readData();
  home();
} catch (error) {
  message(error);
}

if ("serviceWorker" in navigator) {
  const offline = document.querySelector("#offline");
  navigator.serviceWorker.register("./sw.js").then(() => navigator.serviceWorker.ready).then(() => {
    offline.textContent = "Disponibil offline";
  }).catch(() => { offline.textContent = "Acces offline indisponibil"; });
}
