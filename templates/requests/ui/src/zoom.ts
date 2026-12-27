export interface Sight {
  scale: number;
  x: number;
  y: number;
}

interface Spot {
  x: number;
  y: number;
}

const CLOSEST = 6;

export const WHOLE_PICTURE: Sight = { scale: 1, x: 0, y: 0 };

export function zoomed(sight: Sight, factor: number, around: Spot): Sight {
  const scale = Math.min(CLOSEST, Math.max(1, sight.scale * factor));
  if (scale === 1) {
    return WHOLE_PICTURE;
  }
  const change = scale / sight.scale;
  return { scale, x: around.x - (around.x - sight.x) * change, y: around.y - (around.y - sight.y) * change };
}

export function moved(sight: Sight, by: Spot, room: Spot): Sight {
  const limitX = (room.x * (sight.scale - 1)) / 2;
  const limitY = (room.y * (sight.scale - 1)) / 2;
  const within = (value: number, limit: number) => Math.min(limit, Math.max(-limit, value));
  return { scale: sight.scale, x: within(sight.x + by.x, limitX), y: within(sight.y + by.y, limitY) };
}

export const between = (one: Spot, other: Spot): Spot => ({ x: (one.x + other.x) / 2, y: (one.y + other.y) / 2 });

export const distance = (one: Spot, other: Spot) => Math.hypot(one.x - other.x, one.y - other.y);
