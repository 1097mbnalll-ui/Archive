import { Easing, interpolate } from "remotion";
import type { CameraMove } from "../shared/types";

const easings = {
  linear: Easing.linear,
  ease: Easing.bezier(0.45, 0, 0.55, 1),
  "slow-in": Easing.bezier(0.6, 0, 0.9, 1),
  "slow-out": Easing.bezier(0.1, 0, 0.3, 1),
} as const;

export const progressOf = (frame: number, duration: number, easing: CameraMove["easing"]) =>
  interpolate(frame, [0, Math.max(1, duration)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: easings[easing],
  });

export const cameraAt = (cam: CameraMove, p: number) => ({
  zoom: cam.from.zoom * Math.pow(cam.to.zoom / cam.from.zoom, p),
  x: cam.from.x + (cam.to.x - cam.from.x) * p,
  y: cam.from.y + (cam.to.y - cam.from.y) * p,
});

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
