export const intervals = [1, 3, 7, 14, 30];
const day = 86400000;
export const types = ["single_choice", "multiple_choice", "true_false", "visual_identification", "fill_blank", "code_interpretation", "step_execution", "matching"];
export const itemKey = q => JSON.stringify([q.bankId, q.id, q.revision]);
const normalize = (value, fold) => fold ? String(value).trim().toLocaleLowerCase("ro") : String(value).replaceAll("\r\n", "\n");

export function grade(q, response) {
  if (q.type === "multiple_choice") {
    return response.length === q.answer.length && q.answer.every(value => response.includes(value));
  }
  if (q.type === "fill_blank" || q.type === "step_execution" || q.type === "code_interpretation") {
    return q.answer.every((variants, index) => variants.some(value =>
      normalize(value, q.interaction.foldCase) === normalize(response[index], q.interaction.foldCase)));
  }
  if (q.type === "matching") return q.answer.every((value, index) => response[index] === value);
  return response === q.answer;
}

export function progress(attempts) {
  const states = new Map();
  for (const attempt of [...attempts].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id))) {
    const previous = states.get(attempt.key)?.level ?? -1;
    const level = attempt.correct ? Math.min(previous + 1, intervals.length - 1) : -1;
    states.set(attempt.key, { level, due: attempt.at + day * intervals[Math.max(0, level)] });
  }
  return states;
}

const nonempty = value => typeof value === "string" && value.trim().length > 0;
const unique = values => new Set(values).size === values.length;
const choicesValid = choices => Array.isArray(choices) && choices.length >= 2 &&
  choices.every(option => nonempty(option.id) && nonempty(option.label)) && unique(choices.map(option => option.id));
const imagesValid = images => Array.isArray(images) && images.every(image =>
  nonempty(image.alt) && /^data:image\/(png|jpeg|webp);base64,[a-z0-9+/]+=*$/i.test(image.src));

export function validateBank(bank) {
  const error = message => { throw new Error(message); };
  if (bank.schemaVersion !== 1 || !nonempty(bank.bankId) || !Number.isInteger(bank.bankVersion) ||
      !Array.isArray(bank.questions) || !bank.questions.length || !Array.isArray(bank.sources)) error("Format de bancă necunoscut.");
  if (!unique(bank.sources.map(s => s.id)) || !bank.sources.every(s => nonempty(s.id) && nonempty(s.title)) ||
      !unique(bank.questions.map(q => q.id))) error("Surse sau întrebări cu identificatori invalizi.");
  const sources = new Set(bank.sources.map(s => s.id));
  const originalNumbers = new Set();
  for (const q of bank.questions) {
    const invalid = () => error("Întrebare invalidă în pachet: " + q.id);
    if (![q.id, q.disciplineId, q.chapterId, q.prompt, q.explanation].every(nonempty) ||
        !Number.isInteger(q.revision) || q.revision < 1 || !types.includes(q.type) ||
        !["basic", "intermediate", "advanced"].includes(q.difficulty) ||
        !["original", "supplemental"].includes(q.origin) ||
        !["verified", "draft"].includes(q.review?.status) || !q.interaction ||
        !Array.isArray(q.sourceRefs) || !q.sourceRefs.length ||
        !q.sourceRefs.every(r => sources.has(r.sourceId) && nonempty(r.locator)) ||
        !imagesValid(q.media ?? [])) invalid();
    if (q.origin === "original") {
      const position = JSON.stringify([q.assessmentId, q.originalNumber]);
      if (!nonempty(q.assessmentId) || !Number.isInteger(q.originalNumber) ||
          q.originalNumber < 1 || originalNumbers.has(position)) invalid();
      originalNumbers.add(position);
    }
    if (q.type === "visual_identification" && !q.media?.length) invalid();
    if (["single_choice", "multiple_choice", "visual_identification", "matching"].includes(q.type)) {
      const options = q.interaction.options;
      if (!choicesValid(options)) invalid();
      const validId = id => options.some(option => option.id === id);
      if (q.type === "multiple_choice") {
        if (!Array.isArray(q.answer) || !q.answer.length || !unique(q.answer) || !q.answer.every(validId)) invalid();
      } else if (q.type === "matching") {
        if (!Array.isArray(q.interaction.fields) || !q.interaction.fields.every(nonempty) ||
            !Array.isArray(q.answer) || q.answer.length !== q.interaction.fields.length || !q.answer.length ||
            !q.answer.every(validId)) invalid();
      } else if (!validId(q.answer)) invalid();
    }
    if (q.type === "true_false" && typeof q.answer !== "boolean") invalid();
    if (["fill_blank", "step_execution", "code_interpretation"].includes(q.type) &&
        (!Array.isArray(q.interaction.fields) || !q.interaction.fields.every(nonempty) ||
         !Array.isArray(q.answer) || q.answer.length !== q.interaction.fields.length || !q.answer.length ||
         !q.answer.every(list => Array.isArray(list) && list.length && list.every(v => typeof v === "string")))) invalid();
  }
  return bank;
}

export function shuffle(items) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}
