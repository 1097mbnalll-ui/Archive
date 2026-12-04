import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AbsoluteFill, cancelRender, continueRender, delayRender, useCurrentFrame, useVideoConfig } from "remotion";
import type { CameraMove } from "../../shared/types";
import { cameraAt, progressOf } from "../camera";

// A still photograph turned into a camera move with depth. Each pixel is
// displaced by its depth (near moves more than far), and a push-in makes the
// foreground grow faster than the background, like a real dolly.

const VERT = `#version 300 es
in vec2 pos; out vec2 v;
void main(){ v = pos*0.5+0.5; gl_Position = vec4(pos,0.,1.); }`;

const FRAG = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
uniform sampler2D img; uniform sampler2D dep;
uniform vec2 imgSize; uniform vec2 viewSize;
uniform float zoom; uniform vec2 focus; uniform vec2 shift; uniform float dolly; uniform float parallax;
uniform vec4 grade; // warmth, contrast, exposure, saturation
uniform vec3 heat; // strength, horizon (0..1 from top), time in seconds
void main(){
  vec2 vu = vec2(v.x, 1.0 - v.y);
  if (heat.x > 0.0) {
    // air boiling over hot ground: strongest in a band around the horizon
    float band = exp(-pow((vu.y - heat.y) / 0.085, 2.0));
    vu.x += heat.x * band * (0.0022 * sin(vu.y * 460.0 + heat.z * 8.0) + 0.0012 * sin(vu.y * 190.0 - heat.z * 5.1 + vu.x * 9.0));
    vu.y += heat.x * band * 0.0009 * sin(vu.x * 300.0 + heat.z * 6.3);
  }
  float ia = imgSize.x/imgSize.y, va = viewSize.x/viewSize.y;
  vec2 sc = va > ia ? vec2(1.0, ia/va) : vec2(va/ia, 1.0);
  sc /= zoom;
  vec2 base = focus + (vu - 0.5) * sc;
  vec2 off = vec2(0.0);
  for (int i = 0; i < 5; i++) {
    float d = texture(dep, clamp(base + off, 0.0, 1.0)).r - 0.45;
    off = -(d * shift + (base - focus) * d * dolly) * parallax;
  }
  vec2 uv = clamp(base + off, 0.001, 0.999);
  vec3 c = texture(img, uv).rgb;
  c *= grade.z;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, grade.w);
  c = (c - 0.5) * grade.y + 0.5;
  // warmth pushes shadows towards umber and highlights towards sand
  c += mix(vec3(0.02, 0.0, -0.03), vec3(0.045, 0.02, -0.05), l) * grade.x;
  o = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const im = new Image();
    im.crossOrigin = "anonymous";
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error(`Could not load ${src}`));
    im.src = src;
  });

const texture = (gl: WebGL2RenderingContext, source: TexImageSource | null) => {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  if (source) {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  } else {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([115, 115, 115, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  }
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
};

type GLState = {
  gl: WebGL2RenderingContext;
  prog: WebGLProgram;
  imgSize: [number, number];
};

export const DepthPlate: React.FC<{
  src: string;
  depth: string | null;
  camera: CameraMove;
  parallax: number;
  durationInFrames: number;
  grade?: { warmth: number; contrast: number; exposure: number; saturation?: number };
  heat?: { strength: number; horizon: number };
}> = ({ src, depth, camera, parallax, durationInFrames, grade, heat }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<GLState | null>(null);
  const [handle] = useState(() => delayRender(`plate ${src}`));
  const released = useRef(false);
  const release = () => {
    if (!released.current) {
      released.current = true;
      continueRender(handle);
    }
  };

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadImage(src), depth ? loadImage(depth) : Promise.resolve(null)])
      .then(([im, dm]) => {
        if (cancelled || !canvas.current) return;
        const gl = canvas.current.getContext("webgl2", { preserveDrawingBuffer: true, antialias: false });
        if (!gl) throw new Error("WebGL2 unavailable");
        const sh = (type: number, code: string) => {
          const s = gl.createShader(type)!;
          gl.shaderSource(s, code);
          gl.compileShader(s);
          if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
          return s;
        };
        const prog = gl.createProgram()!;
        gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
        gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? "link");
        gl.useProgram(prog);
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(prog, "pos");
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        gl.activeTexture(gl.TEXTURE0);
        texture(gl, im);
        gl.activeTexture(gl.TEXTURE1);
        texture(gl, dm);
        gl.uniform1i(gl.getUniformLocation(prog, "img"), 0);
        gl.uniform1i(gl.getUniformLocation(prog, "dep"), 1);
        setState({ gl, prog, imgSize: [im.naturalWidth, im.naturalHeight] });
      })
      .catch((e) => {
        // A plate that cannot be drawn must stop the render, never pass as a black frame.
        cancelRender(e);
      });
    return () => {
      cancelled = true;
    };
  }, [src, depth, handle]);

  useLayoutEffect(() => {
    if (!state) return;
    const { gl, prog, imgSize } = state;
    const p = progressOf(frame, durationInFrames, camera.easing);
    const cam = cameraAt(camera, p);
    const u = (n: string) => gl.getUniformLocation(prog, n);
    gl.viewport(0, 0, width, height);
    gl.uniform2f(u("imgSize"), imgSize[0], imgSize[1]);
    gl.uniform2f(u("viewSize"), width, height);
    gl.uniform1f(u("zoom"), cam.zoom);
    gl.uniform2f(u("focus"), cam.x, cam.y);
    // the lateral parallax follows the pan; the dolly follows the zoom change
    const pan = [camera.to.x - camera.from.x, camera.to.y - camera.from.y];
    const panLen = Math.hypot(pan[0], pan[1]);
    const dir = panLen > 1e-4 ? [pan[0] / panLen, pan[1] / panLen] : [1, 0];
    const amp = 0.018 * (p - 0.5) * 2;
    gl.uniform2f(u("shift"), dir[0] * amp, dir[1] * amp);
    gl.uniform1f(u("dolly"), Math.log(cam.zoom / camera.from.zoom) * 0.9);
    gl.uniform1f(u("parallax"), parallax);
    const g = grade ?? { warmth: 0.6, contrast: 1.05, exposure: 1, saturation: 0.8 };
    gl.uniform4f(u("grade"), g.warmth, g.contrast, g.exposure, g.saturation ?? 0.8);
    gl.uniform3f(u("heat"), heat?.strength ?? 0, heat?.horizon ?? 0.4, frame / fps);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    release();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, frame, width, height, camera, parallax, durationInFrames, grade, heat, fps]);

  return (
    <AbsoluteFill>
      <canvas ref={canvas} width={width} height={height} style={{ width: "100%", height: "100%" }} />
    </AbsoluteFill>
  );
};
