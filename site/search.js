const WEIGHTS = { title: 6, heading: 4, text: 1 };
const SHOWN = 12;
const AROUND = 60;

const wordsOf = (query) => query.toLowerCase().split(/\s+/).filter(Boolean);

const scoreOf = (part, words) => {
  const fields = Object.keys(WEIGHTS).map((field) => [part[field].toLowerCase(), WEIGHTS[field]]);
  const scores = words.map((word) => fields.reduce((sum, [text, weight]) => sum + (text.includes(word) ? weight : 0), 0));
  return scores.every((score) => score > 0) ? scores.reduce((sum, score) => sum + score, 0) : 0;
};

export const excerptOf = (text, words) => {
  const at = Math.max(0, text.toLowerCase().indexOf(words[0]) - AROUND);
  const from = at === 0 ? 0 : text.indexOf(" ", at) + 1;
  return `${from > 0 ? "… " : ""}${text.slice(from, from + AROUND * 2.5).replace(/\s\S*$/, "")}`;
};

export const found = (parts, query) => {
  const words = wordsOf(query);
  if (words.length === 0) return [];
  return parts
    .map((part) => ({ ...part, score: scoreOf(part, words), excerpt: excerptOf(part.text, words) }))
    .filter(({ score }) => score > 0)
    .sort((one, other) => other.score - one.score)
    .slice(0, SHOWN);
};
