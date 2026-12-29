/**
 * Where everything stands on Ari's Island, for the three screen shapes. All numbers are
 * pixels on the drawing board (1024 by 768, 768 by 1024, or 390 wide and as tall as it
 * needs to be). IslandScene scales the board to the real screen.
 */
import { PLACE_H, PLACE_W } from "./placeArt";

export type Shape = "landscape" | "portrait" | "phone";
export interface Spot {
  readonly x: number;
  readonly y: number;
}
export interface Island {
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
}
export interface SceneLayout {
  readonly shape: Shape;
  readonly width: number;
  readonly height: number;
  /** Where the sky meets the sea. */
  readonly horizon: number;
  readonly island: Island;
  readonly placeScale: number;
  /** Top left corner of each place, in place order. */
  readonly places: ReadonlyArray<Spot>;
  readonly quietHill: Spot;
  /** Where Ari stands when nothing is waiting. */
  readonly ariHome: Spot;
  /** Where the paths meet. */
  readonly plaza: Spot;
  /** Foot of each treasure, by its position in the catalog. */
  readonly treasures: ReadonlyArray<Spot>;
}

export const TREASURE_SIZE = 62;
export const QUIET_HILL_W = 180;
export const QUIET_HILL_H = 130;

export function shapeFor(width: number, height: number): Shape {
  if (width < 600) return "phone";
  return width / height > 1.05 ? "landscape" : "portrait";
}

const grid = (xs: number[], ys: number[]): Spot[] =>
  ys.flatMap((y, row) => xs.map((x, col) => ({ x: x + (row % 2 ? 6 : -6), y: y + (col % 2 ? 8 : 0) })));

// The sky and the sea have their own treasures: kite, rainbow and boat.
function withSkyAndSea(ground: Spot[], kite: Spot, rainbow: Spot, boat: Spot): Spot[] {
  const order = [...ground];
  return Array.from({ length: 18 }, (_, i) => (i === 0 ? kite : i === 4 ? rainbow : i === 7 ? boat : order.shift()!));
}

export function layoutFor(shape: Shape, placeCount: number, hasQuietHill: boolean): SceneLayout {
  const count = Math.max(1, placeCount);

  if (shape === "landscape") {
    const placeScale = 0.93;
    const top: Spot[] = [{ x: 34, y: 140 }, { x: 618, y: 140 }];
    const places =
      count === 1 ? [{ x: 326, y: 300 }]
      : count === 2 ? [{ x: 40, y: 270 }, { x: 612, y: 270 }]
      : count === 3 ? [...top, { x: 326, y: 408 }]
      : [...top, { x: 34, y: 408 }, { x: 618, y: 408 }];
    const ground =
      count === 3
        ? [
            { x: 118, y: 486 }, { x: 206, y: 506 }, { x: 288, y: 478 }, { x: 100, y: 570 }, { x: 186, y: 592 },
            { x: 270, y: 566 }, { x: 222, y: 664 }, { x: 736, y: 478 }, { x: 820, y: 506 }, { x: 906, y: 486 },
            { x: 756, y: 566 }, { x: 840, y: 592 }, { x: 924, y: 570 }, { x: 802, y: 664 }, { x: 300, y: 650 },
          ]
        : grid([444, 512, 580], [372, 440, 508, 576, 644]);
    return {
      shape, width: 1024, height: 768, horizon: 128,
      island: { cx: 512, cy: 438, rx: 496, ry: 270 },
      placeScale, places,
      quietHill: { x: 422, y: 148 },
      ariHome: { x: 512, y: hasQuietHill ? 372 : 300 },
      plaza: { x: 512, y: 350 },
      treasures: withSkyAndSea(ground, { x: 742, y: 116 }, { x: 604, y: 124 }, { x: 212, y: 752 }),
    };
  }

  if (shape === "portrait") {
    const placeScale = 0.87;
    const top: Spot[] = [{ x: 28, y: 176 }, { x: 392, y: 176 }];
    const places =
      count === 1 ? [{ x: 210, y: 300 }]
      : count === 2 ? [{ x: 28, y: 300 }, { x: 392, y: 300 }]
      : count === 3 ? [...top, { x: 210, y: 428 }]
      : [...top, { x: 28, y: 428 }, { x: 392, y: 428 }];
    const ground = [
      ...grid([134, 198, 262], [752, 824]), ...grid([506, 570, 634], [752, 824]), { x: 250, y: 884 }, { x: 384, y: 892 }, { x: 518, y: 884 },
    ];
    return {
      shape, width: 768, height: 1024, horizon: 152,
      island: { cx: 384, cy: 556, rx: 370, ry: 362 },
      placeScale, places,
      quietHill: { x: 294, y: 668 },
      ariHome: { x: 384, y: hasQuietHill ? 850 : 760 },
      plaza: { x: 384, y: 672 },
      treasures: withSkyAndSea(ground, { x: 684, y: 150 }, { x: 384, y: 152 }, { x: 150, y: 990 }),
    };
  }

  const placeScale = 0.92;
  const step = PLACE_H * placeScale + 26;
  const firstY = 118;
  const places = Array.from({ length: count }, (_, i) => ({ x: (390 - PLACE_W * placeScale) / 2, y: firstY + i * step }));
  const afterPlaces = firstY + count * step;
  const coveY = afterPlaces + (hasQuietHill ? QUIET_HILL_H + 20 : 0);
  const height = coveY + 480;
  return {
    shape, width: 390, height, horizon: 96,
    island: { cx: 195, cy: (130 + coveY + 330) / 2, rx: 202, ry: (coveY + 330 - 130) / 2 },
    placeScale, places,
    quietHill: { x: 105, y: afterPlaces },
    ariHome: { x: 195, y: coveY + 130 },
    plaza: { x: 195, y: afterPlaces },
    // The sky is behind the top bar here, so kite and rainbow come down to the beach.
    // Ari may stand in the middle of the first row, so that spot stays free.
    treasures: (() => {
      const cove = grid([54, 124, 195, 266, 336], [76, 146, 216, 286].map((y) => coveY + y)).filter((_, i) => i !== 2 && i !== 7);
      return withSkyAndSea(cove.slice(2), cove[0], cove[1], { x: 300, y: coveY + 382 });
    })(),
  };
}

/** A soft, slightly uneven outline, so shores look drawn and not stamped. */
export function shore({ cx, cy, rx, ry }: Island, grow: number): string {
  const n = 28;
  const points = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    const squareness = 0.62;
    const round = (v: number) => Math.sign(v) * Math.abs(v) ** squareness;
    const wobble = Math.sin(i * 2.4) * 7 + Math.sin(i * 1.3 + 1) * 5;
    return [cx + round(Math.cos(a)) * (rx + grow + wobble), cy + round(Math.sin(a)) * (ry + grow + wobble * 0.7)];
  });
  const at = (i: number) => points[(i + n) % n];
  const f = (v: number) => v.toFixed(1);
  let d = `M${f(points[0][0])} ${f(points[0][1])}`;
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    d += ` C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return `${d}Z`;
}
