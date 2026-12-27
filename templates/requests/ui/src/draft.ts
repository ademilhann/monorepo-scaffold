import { useState } from "react";

const PREFIX = "requests-draft:";

const readDraft = (key: string) => {
  try {
    return localStorage.getItem(PREFIX + key) ?? "";
  } catch {
    return "";
  }
};

const saveDraft = (key: string, text: string) => {
  try {
    if (text === "") {
      localStorage.removeItem(PREFIX + key);
    } else {
      localStorage.setItem(PREFIX + key, text);
    }
  } catch {
    return;
  }
};

export const hasDraft = (key: string) => readDraft(key).trim() !== "";

export function useDraft(key: string) {
  const [text, setText] = useState(() => readDraft(key));
  const write = (next: string) => {
    setText(next);
    saveDraft(key, next);
  };
  return [text, write] as const;
}

export function forgetDrafts() {
  try {
    Object.keys(localStorage)
      .filter((key) => key.startsWith(PREFIX))
      .forEach((key) => localStorage.removeItem(key));
  } catch {
    return;
  }
}
