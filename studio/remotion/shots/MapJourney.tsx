import { AbsoluteFill, Easing, Img, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { useAsset } from "../assets";
import { progressOf } from "../camera";
import type { Identity } from "../identity";

// A fixed relief plate (real elevation, no modern borders) under a moving
// camera. Labels and routes are drawn in screen space so they stay crisp and
// constant in size while the land beneath them moves.

type LonLat = { lon: number; lat: number };

export const MapJourney: React.FC<{
  plate: string;
  plateSize: { width: number; height: number };
  bounds: { west: number; south: number; east: number; north: number };
  camera: { from: LonLat & { zoom: number }; to: LonLat & { zoom: number } };
  places: { name: string; lon: number; lat: number; at: number; emphasis?: boolean }[];
  routes: { coords: [number, number][]; at: number; style: "main" | "faint"; label?: string }[];
  caption?: string;
  durationInFrames: number;
  identity: Identity;
}> = ({ plate, plateSize, bounds, camera, places, routes, caption, durationInFrames, identity }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const asset = useAsset();
  const { palette, fonts } = identity;

  const toPlate = (lon: number, lat: number) => ({
    x: ((lon - bounds.west) / (bounds.east - bounds.west)) * plateSize.width,
    y: ((bounds.north - lat) / (bounds.north - bounds.south)) * plateSize.height,
  });

  const p = progressOf(frame, durationInFrames, "ease");
  const zoom = camera.from.zoom * Math.pow(camera.to.zoom / camera.from.zoom, p);
  const lon = camera.from.lon + (camera.to.lon - camera.from.lon) * p;
  const lat = camera.from.lat + (camera.to.lat - camera.from.lat) * p;
  const fit = Math.max(width / plateSize.width, height / plateSize.height);
  const scale = fit * zoom;
  const c = toPlate(lon, lat);
  const screen = (lo: number, la: number) => {
    const q = toPlate(lo, la);
    return { x: (q.x - c.x) * scale + width / 2, y: (q.y - c.y) * scale + height / 2 };
  };

  return (
    <AbsoluteFill style={{ backgroundColor: palette.night, overflow: "hidden" }}>
      <Img
        src={asset(plate)}
        style={{
          position: "absolute",
          width: plateSize.width,
          height: plateSize.height,
          maxWidth: "none",
          transformOrigin: "0 0",
          transform: `translate(${width / 2 - c.x * scale}px, ${height / 2 - c.y * scale}px) scale(${scale})`,
        }}
      />
      <svg width={width} height={height} style={{ position: "absolute", inset: 0 }}>
        {routes.map((r, i) => {
          const pts = r.coords.map(([lo, la]) => screen(lo, la));
          const d = pts.map((q, j) => `${j ? "L" : "M"}${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(" ");
          const drawn = interpolate(frame, [r.at, r.at + (r.style === "main" ? 3.2 : 2.2) * fps], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
            easing: Easing.inOut(Easing.cubic),
          });
          if (drawn <= 0) return null;
          const main = r.style === "main";
          return (
            <g key={i}>
              {main ? (
                <path d={d} pathLength={1} fill="none" stroke={palette.paper} strokeOpacity={0.5} strokeWidth={13} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={`${drawn} 1`} />
              ) : null}
              <path
                d={d}
                pathLength={1}
                fill="none"
                stroke={main ? palette.annotation : palette.ink}
                strokeOpacity={main ? 0.95 : 0.6}
                strokeWidth={main ? 6 : 3.2}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray={`${drawn} 1`}
              />
            </g>
          );
        })}
        {places.map((pl, i) => {
          const q = screen(pl.lon, pl.lat);
          const a = interpolate(frame, [pl.at, pl.at + 0.8 * fps], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
          if (a <= 0) return null;
          return (
            <g key={i} opacity={a}>
              <circle cx={q.x} cy={q.y} r={pl.emphasis ? 11 : 8} fill={pl.emphasis ? palette.annotation : palette.ink} stroke={palette.paper} strokeWidth={2.5} />
            </g>
          );
        })}
      </svg>
      {places.map((pl, i) => {
        const q = screen(pl.lon, pl.lat);
        const a = interpolate(frame, [pl.at, pl.at + 0.8 * fps], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
        if (a <= 0) return null;
        return (
          <div
            key={i}
            dir="rtl"
            lang="ar"
            style={{
              position: "absolute",
              left: q.x,
              top: q.y,
              transform: "translate(-100%, -50%)",
              paddingRight: pl.emphasis ? 24 : 18,
              opacity: a,
              translate: `${(1 - a) * 10}px 0`,
              fontFamily: pl.emphasis ? fonts.display : fonts.text,
              fontWeight: pl.emphasis ? 700 : 600,
              fontSize: pl.emphasis ? 64 : 48,
              color: palette.ink,
              whiteSpace: "nowrap",
              textShadow: `0 0 10px ${palette.paper}, 0 0 4px ${palette.paper}`,
            }}
          >
            {pl.name}
          </div>
        );
      })}
      {caption ? (
        <div
          dir="rtl"
          lang="ar"
          style={{
            position: "absolute",
            right: 110,
            top: 80,
            paddingBottom: 10,
            borderBottom: `2px solid ${palette.ink}`,
            fontFamily: fonts.text,
            fontSize: 32,
            color: palette.ink,
            opacity: interpolate(frame, [0.5 * fps, 1.5 * fps], [0, 0.85], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
            textShadow: `0 0 8px ${palette.paper}`,
          }}
        >
          {caption}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};
