import type { Wheel } from "../project/types";

/**
 * A point on the wheel becomes an amount of red, green and blue. The three sum
 * up to nothing, so a wheel changes the colour and not the brightness.
 */
export function wheelToColour({ x, y, level }: Wheel, strength: number): [number, number, number] {
  const third = (2 * Math.PI) / 3;
  const turn = Math.atan2(y, x);
  const far = Math.min(1, Math.hypot(x, y));
  return [0, 1, 2].map((i) => far * Math.cos(turn - i * third) * strength + level * strength) as [
    number,
    number,
    number,
  ];
}
