const SHIPPED = [
  { text: "Merged", sun: 0.15 },
  { text: "Tested, built and scanned", sun: 0.35 },
  { text: "Deployed as 1.3.0", sun: 0.55 },
];

const ENDINGS = {
  healthy: {
    stages: [{ text: "Every address answers", sun: 1 }],
    outcome: "Live. Good morning.",
    time: "day",
  },
  broken: {
    stages: [
      { text: "The API does not answer", sun: 0.3, isBad: true },
      { text: "Everything is back on 1.2.4", sun: 0 },
    ],
    outcome: "Nobody had to wake up. The revert waits for your Approve.",
    time: "night",
  },
};

export const releaseOf = (kind) => {
  const { stages, outcome, time } = ENDINGS[kind];
  return { stages: [...SHIPPED, ...stages], outcome, time };
};
