export const done = (note = "") => ({ state: "done", note });
export const missing = (note = "") => ({ state: "missing", note });
export const optional = (note = "") => ({ state: "optional", note });

export const doneWhen = (isDone, doneNote, missingNote) => (isDone ? done(doneNote) : missing(missingNote));

export const listOf = (names, most = 3) => (names.length > most ? `${names.slice(0, most).join(", ")} and ${names.length - most} more` : names.join(", "));
