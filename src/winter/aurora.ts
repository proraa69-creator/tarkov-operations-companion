/**
 * The northern lights (owner, 26.11.2026: «Ты должен сделать в точности реалистичное северное сияние. Оно должно
 * переливаться, играть зелеными цветами… смоделировать прям северное сияние»), drawn on the graphics card behind the page.
 *
 * What real aurora is, and what is drawn:
 * - curtains hanging down from the sky with a sharp, bright lower border and light fading upwards; three at different
 *   distances, the far one lower and dimmer;
 * - the green of atomic oxygen (557.7 nm) at their main height, a dim crimson of oxygen (630 nm) high above it, and in strong
 *   moments a pink-violet fringe of nitrogen along the lower border;
 * - fine vertical rays along the field lines that flicker and drift along the curtain; folds where the curtain turns
 *   towards us, brighter because we look along it;
 * - a cycle as in a substorm: quiet arcs that hardly move → a breakup with a wave running along the curtain, bright rays
 *   and the pink edge → a diffuse, slowly pulsating glow → quiet again.
 * The canvas is a third of the window's resolution, its light laid over the sky as light (premultiplied), 24 frames a second
 * at most (AuroraSky.tsx), and sleeps when the window is not in use. Light on the graphics card (owner, 26.11.2026: «нужна
 * оптимизация»): nothing is worked out below the band the lights can reach, the noise has three octaves (two for where a
 * curtain is lit), and a fold's slope comes from the neighbouring pixel where the card can tell it.
 */
const VERTEX = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`

const fragment = (derivatives: boolean) => `${derivatives ? '#extension GL_OES_standard_derivatives : enable\n#define DERIVATIVES 1\n' : ''}
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform float uActivity;
uniform float uSurge;
uniform float uSurgeAmp;
uniform float uPulse;
uniform float uBase;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.5 * noise(p);
  p = p * 2.07 + 13.7;
  v += 0.25 * noise(p);
  p = p * 2.07 + 13.7;
  return v + 0.125 * noise(p) + 0.0625;
}
float fbm2(vec2 p) {
  return 0.5 * noise(p) + 0.25 * noise(p * 2.07 + 13.7) + 0.125;
}

// the lower border of a curtain at x: wide S-shaped arcs across the sky that slowly change, a flow along the arc, the surge
float border(float x, float seed, float base, float amp, float t) {
  float arc = 0.55 * sin(x * 0.95 + seed * 2.1 + t * 0.021) + 0.28 * sin(x * 2.35 + seed * 5.3 - t * 0.034);
  float w = fbm(vec2(x * 0.75 + seed, t * 0.016 + seed * 1.7)) - 0.5;
  float flow = noise(vec2(x * 2.6 - t * 0.05 + seed * 3.0, seed)) - 0.5;
  float d = (x - uSurge) / 0.16;
  float surge = uSurgeAmp * exp(-d * d) * sin(d * 2.4 - t * 0.9);
  return base + amp * (arc + w * 1.1 + flow * 0.35) + surge;
}

// rays: thin streaks along the field lines, flickering and drifting along the curtain
float rays(float s, float t) {
  float r = noise(vec2(s * 21.0, t * 0.55)) * 0.5;
  r += noise(vec2(s * 47.0 + 3.1, t * 1.1)) * 0.32;
  r += noise(vec2(s * 103.0 + 7.3, t * 2.3)) * 0.18 * (0.4 + uActivity);
  return pow(r, 1.7 - 0.6 * uActivity);
}

vec3 curtain(vec2 p, float seed, float base, float height, float amp, float bright, float t) {
  float x = p.x;
  float b = border(x, seed, base, amp, t);
  // folds: where the border runs steeply the curtain turns towards us, and we see more of it (the slope from the
  // neighbouring pixel where the card can tell it, else from a second look at the border)
#ifdef DERIVATIVES
  float slope = abs(dFdx(b)) * uRes.y;
#else
  float slope = abs(border(x + 0.004, seed, base, amp, t) - b) / 0.004;
#endif
  float h = p.y - b;
  if (h < -0.04) return vec3(0.0);
  // a curtain is not lit along its whole length: bright stretches, faint ones, gaps
  float along = smoothstep(0.28, 0.72, fbm2(vec2(x * 0.85 + seed * 4.0, t * 0.012 + seed)));
  if (along < 0.01) return vec3(0.0);
  float fold = 1.0 + 1.3 * smoothstep(0.25, 1.6, slope);
  // the rays follow the curtain, drifting along it faster in a breakup
  float s = x + (b - base) * 0.9 + t * 0.012 * (0.3 + uActivity);
  float r = rays(s + seed * 5.0, t);
  float lower = smoothstep(-0.014, 0.004, h);
  // taller where a ray is bright
  float hh = max(h, 0.0) / (height * (0.55 + 0.95 * r));
  float green = lower * exp(-hh * 2.9) * (0.18 + 1.15 * r);
  // the lower border itself is the brightest line of a curtain
  green += lower * exp(-max(h, 0.0) / 0.011) * 0.55 * (0.5 + r);
  // a dim crimson high above, stronger in a breakup
  float red = lower * smoothstep(0.35, 1.1, hh) * exp(-hh * 0.75) * (0.25 + 0.6 * r) * (0.35 + 0.65 * uActivity);
  // nitrogen's pink-violet along the lower border, in strong moments only
  float pink = lower * exp(-max(h, 0.0) / 0.007) * smoothstep(0.35, 0.9, uActivity) * (0.5 + r);
  // a glow just under the border: the light scatters a little in the air
  float under = exp(-max(-h, 0.0) / 0.012) * (1.0 - lower) * 0.25;
  vec3 col = green * vec3(0.24, 1.0, 0.5)
    + red * vec3(0.78, 0.12, 0.3)
    + pink * vec3(0.95, 0.32, 0.72) * 0.85
    + under * vec3(0.2, 0.8, 0.45);
  // in the calm after a breakup the light comes and goes in patches
  float patch = noise(vec2(x * 3.2 + seed, t * 0.09 + seed)) ;
  float pulse = mix(1.0, 0.35 + 1.1 * smoothstep(0.35, 0.75, patch) * (0.6 + 0.4 * sin(t * 1.7 + patch * 12.0)), uPulse);
  return col * bright * fold * pulse * along;
}

void main() {
  vec2 p = gl_FragCoord.xy / uRes.y;
  // below the lowest a curtain's border and its glow can reach: dark sky, nothing to work out
  if (p.y < uBase - 0.36) { gl_FragColor = vec4(0.0); return; }
  float t = uTime;
  vec3 col = vec3(0.0);
  col += curtain(p, 1.31, uBase - 0.08, 0.16, 0.07, 0.42, t * 0.8);
  col += curtain(p, 7.93, uBase + 0.02, 0.24, 0.1, 0.7, t);
  col += curtain(p, 4.17, uBase + 0.11, 0.32, 0.13, 0.85, t * 1.07);
  // the diffuse glow of the oval behind the curtains, low in the sky
  float diffuse = smoothstep(uBase - 0.35, uBase + 0.1, p.y) * exp(-max(p.y - uBase, 0.0) * 2.2);
  col += vec3(0.03, 0.12, 0.07) * diffuse * (0.5 + 0.5 * noise(vec2(p.x * 1.3, t * 0.03)));
  // light is light: soft roll-off instead of clipping
  col = 1.0 - exp(-col * 1.25);
  // light over the page: premultiplied, as opaque as it is bright, so it adds to the sky like light does
  gl_FragColor = vec4(col, max(col.r, max(col.g, col.b)));
}
`

export interface AuroraState { activity: number; surge: number; surgeAmp: number; pulse: number; speed: number }

/** The substorm cycle: quiet → breakup → diffuse pulsing → quiet, each phase of a random length. Pure function of time. */
export function auroraCycle(seconds: number, seed = 1): AuroraState {
  const hash = (n: number) => { const v = Math.sin(n * 91.7 + seed * 13.1) * 43758.5453; return v - Math.floor(v) }
  // a cycle of 4–8 minutes; which one we are in, and where in it
  let start = 0
  let index = 0
  let length = 240 + 240 * hash(0)
  while (seconds >= start + length) {
    start += length
    index += 1
    length = 240 + 240 * hash(index)
  }
  const into = (seconds - start) / length
  const quietEnd = 0.38 + 0.12 * hash(index + 0.5)
  const breakEnd = quietEnd + 0.2 + 0.08 * hash(index + 0.7)
  const smooth = (v: number) => { const x = Math.min(1, Math.max(0, v)); return x * x * (3 - 2 * x) }
  let activity: number
  let pulse = 0
  if (into < quietEnd) activity = 0.12 + 0.12 * smooth((into - quietEnd + 0.08) / 0.08)
  else if (into < breakEnd) {
    const k = (into - quietEnd) / (breakEnd - quietEnd)
    activity = 0.24 + 0.76 * smooth(k / 0.15) * (1 - 0.35 * smooth((k - 0.7) / 0.3))
  } else {
    const k = (into - breakEnd) / (1 - breakEnd)
    activity = 0.5 * (1 - smooth(k / 0.6)) + 0.12
    pulse = smooth(k / 0.2) * (1 - smooth((k - 0.75) / 0.25))
  }
  // the surge runs along the curtain from the right in the breakup
  const breakK = (into - quietEnd) / (breakEnd - quietEnd)
  const surge = 1.9 - 2.4 * Math.min(1, Math.max(0, breakK))
  const surgeAmp = breakK > 0 && breakK < 1 ? 0.07 * Math.sin(Math.PI * breakK) : 0
  return { activity, surge, surgeAmp, pulse, speed: 0.55 + 1.6 * activity }
}

/** A breakup on demand (the test build's «Вспышка сияния»): `seconds` since it was asked for, 70 s in all. */
export function auroraBurst(seconds: number): AuroraState {
  const smooth = (v: number) => { const x = Math.min(1, Math.max(0, v)); return x * x * (3 - 2 * x) }
  const rise = smooth(seconds / 5)
  const fall = smooth((seconds - 32) / 22)
  const activity = 0.2 + 0.8 * rise * (1 - 0.8 * fall)
  const progress = Math.min(1, Math.max(0, (seconds - 4) / 34))
  const surge = 1.9 - 2.4 * progress
  const surgeAmp = progress > 0 && progress < 1 ? 0.085 * Math.sin(Math.PI * progress) : 0
  const pulse = smooth((seconds - 44) / 6) * (1 - smooth((seconds - 64) / 6))
  return { activity, surge, surgeAmp, pulse, speed: 0.55 + 1.6 * activity }
}

export class AuroraRenderer {
  private readonly canvas: HTMLCanvasElement
  private gl: WebGLRenderingContext | null
  private program: WebGLProgram | null = null
  private uniforms: Record<string, WebGLUniformLocation | null> = {}
  private time = 37
  private wall = 0
  private readonly started = performance.now()

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'low-power', preserveDrawingBuffer: false })
    if (this.gl) this.setup(this.gl)
  }

  get ok() { return Boolean(this.gl && this.program) }

  private setup(gl: WebGLRenderingContext) {
    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type)!
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) { console.warn('aurora shader', gl.getShaderInfoLog(shader)); return null }
      return shader
    }
    const vs = compile(gl.VERTEX_SHADER, VERTEX)
    const fs = compile(gl.FRAGMENT_SHADER, fragment(Boolean(gl.getExtension('OES_standard_derivatives'))))
    if (!vs || !fs) return
    const program = gl.createProgram()!
    gl.attachShader(program, vs)
    gl.attachShader(program, fs)
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.warn('aurora program', gl.getProgramInfoLog(program)); return }
    this.program = program
    gl.useProgram(program)
    const buffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const at = gl.getAttribLocation(program, 'aPos')
    gl.enableVertexAttribArray(at)
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0)
    for (const name of ['uRes', 'uTime', 'uActivity', 'uSurge', 'uSurgeAmp', 'uPulse', 'uBase']) this.uniforms[name] = gl.getUniformLocation(program, name)
  }

  /** Sizes the drawing buffer: `scale` of the CSS pixels. */
  resize(width: number, height: number, scale: number) {
    const w = Math.max(1, Math.round(width * scale))
    const h = Math.max(1, Math.round(height * scale))
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w
      this.canvas.height = h
    }
  }

  /**
   * One frame. `dt`: seconds since the last one; `base`: where the near curtain's border hangs, in canvas heights from its
   * bottom. `forced`: an activity to show instead of the cycle's (tests and previews).
   */
  render(dt: number, base: number, forced?: number) {
    const gl = this.gl
    if (!gl || !this.program) return
    this.wall = (performance.now() - this.started) / 1000
    let state = auroraCycle(this.wall + 95)
    const burstAt = (window as Window & { __raidosAuroraBurst?: number }).__raidosAuroraBurst
    if (typeof burstAt === 'number') {
      const since = (performance.now() - burstAt) / 1000
      if (since >= 0 && since < 70) state = auroraBurst(since)
    }
    const activity = forced ?? state.activity
    this.time += dt * (forced === undefined ? state.speed : 0.55 + 1.6 * forced)
    gl.viewport(0, 0, this.canvas.width, this.canvas.height)
    gl.uniform2f(this.uniforms.uRes!, this.canvas.width, this.canvas.height)
    gl.uniform1f(this.uniforms.uTime!, this.time)
    gl.uniform1f(this.uniforms.uActivity!, activity)
    gl.uniform1f(this.uniforms.uSurge!, state.surge * (this.canvas.width / this.canvas.height) / 1.8)
    gl.uniform1f(this.uniforms.uSurgeAmp!, forced === undefined ? state.surgeAmp : 0)
    gl.uniform1f(this.uniforms.uPulse!, forced === undefined ? state.pulse : 0)
    gl.uniform1f(this.uniforms.uBase!, base)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  dispose() {
    const lose = this.gl?.getExtension('WEBGL_lose_context')
    lose?.loseContext()
    this.gl = null
  }
}
