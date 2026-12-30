const lengthsOf = (before, after) => {
  const lengths = Array.from({ length: before.length + 1 }, () => new Uint32Array(after.length + 1));
  for (let left = before.length - 1; left >= 0; left -= 1) {
    for (let right = after.length - 1; right >= 0; right -= 1) {
      lengths[left][right] = before[left] === after[right] ? lengths[left + 1][right + 1] + 1 : Math.max(lengths[left + 1][right], lengths[left][right + 1]);
    }
  }
  return lengths;
};

const sharedStart = (before, after) => {
  let same = 0;
  while (same < before.length && same < after.length && before[same] === after[same]) same += 1;
  return same;
};

export const lineChanges = (textBefore, textAfter) => {
  const allBefore = textBefore.split("\n");
  const allAfter = textAfter.split("\n");
  const start = sharedStart(allBefore, allAfter);
  const before = allBefore.slice(start);
  const after = allAfter.slice(start);
  const lengths = lengthsOf(before, after);
  const changes = [];
  let left = 0;
  let right = 0;
  while (left < before.length || right < after.length) {
    const isSame = left < before.length && right < after.length && before[left] === after[right];
    if (isSame) {
      left += 1;
      right += 1;
    } else if (left < before.length && (right >= after.length || lengths[left + 1][right] >= lengths[left][right + 1])) {
      changes.push({ sign: "-", line: start + left + 1, text: before[left] });
      left += 1;
    } else {
      changes.push({ sign: "+", line: start + right + 1, text: after[right] });
      right += 1;
    }
  }
  return changes;
};
