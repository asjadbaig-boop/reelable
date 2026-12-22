import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";

export const clamped = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
export const out = Easing.bezier(0.22, 1, 0.36, 1);
/** Seconds since the start of this part. */
export const useTime = () => useCurrentFrame() / useVideoConfig().fps;

const FEEL = {
  /** Quick with a small overshoot: badges, tags, words. */
  pop: { damping: 13, stiffness: 210, mass: 0.7 },
  /** Slower with weight: the product. */
  heavy: { damping: 13, stiffness: 95, mass: 1 },
  /** No overshoot: windows and moves. */
  calm: { damping: 22, stiffness: 130, mass: 0.9 },
};
/** 0 to 1 with a spring, starting at `at`. */
export const springAt = (t: number, at: number, feel: keyof typeof FEEL = "pop") =>
  t <= at ? 0 : spring({ frame: (t - at) * 30, fps: 30, config: FEEL[feel] });
/** 1 until just before `end`, then quickly to 0. */
export const leave = (t: number, end: number, move = 0.22) => interpolate(t, [end - move, end], [1, 0], { ...clamped, easing: Easing.in(Easing.cubic) });
export const between = (t: number, from: number, to: number, a = 0, b = 1) => interpolate(t, [from, to], [a, b], { ...clamped, easing: out });
/** Swings like a hanging tag and comes to rest. */
export const swing = (t: number, at: number, degrees: number) => t < at ? degrees : degrees * Math.exp(-(t - at) * 3.2) * Math.cos((t - at) * 9);
