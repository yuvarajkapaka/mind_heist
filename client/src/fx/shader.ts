import { useFx, type Tier } from '../state/fx';

/**
 * Full-screen liquid-neon aurora + drifting grid. Raw WebGL1, one program, one triangle,
 * one draw call per frame. Reads game mood from the fx store (no React involvement).
 */

const VERT = `attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;

const frag = (octaves: number, warp: boolean) => `
precision mediump float;
uniform vec2 uRes;
uniform float uTime;
uniform float uHeat;
uniform float uRed;
uniform float uGold;
uniform vec2 uPar;
#define OCT ${octaves}
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),u.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),u.x),u.y);}
float fbm(vec2 p){float v=0.,a=.5;mat2 m=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<OCT;i++){v+=a*noise(p);p=m*p;a*=.5;}return v;}
void main(){
  vec2 uv=gl_FragCoord.xy/uRes;
  vec2 p=(gl_FragCoord.xy-.5*uRes)/uRes.y;
  vec2 pp=p+uPar*.05;
  float t=uTime;
  vec2 q=vec2(fbm(pp*1.3+vec2(0.,t*.05)),fbm(pp*1.3+vec2(5.2,-t*.04)));
  ${
    warp
      ? `vec2 r=vec2(fbm(pp*1.1+2.*q+vec2(1.7,9.2)+t*.07),fbm(pp*1.1+2.*q+vec2(8.3,2.8)-t*.06));
  float f=fbm(pp*1.25+2.2*r);`
      : `float f=fbm(pp*1.25+2.*q);`
  }
  float band=smoothstep(.32,.95,f);
  vec3 col=vec3(.027,.027,.047);
  col+=vec3(0.,.94,1.)*pow(band,2.2)*(.30+.28*uHeat);
  col+=vec3(1.,.17,.84)*pow(smoothstep(.42,1.,q.y*f*1.7),2.)*(.24+.34*uHeat);
  // drifting grid (parallax moves it twice as much as the aurora => depth)
  vec2 gp=(p+uPar*.1)*7.+vec2(0.,t*.12);
  vec2 g=abs(fract(gp)-.5);
  float line=smoothstep(.465,.5,max(g.x,g.y));
  col+=vec3(.3,.42,1.)*line*.075*(1.-smoothstep(.2,1.,length(p)));
  // urgency + feedback
  col=mix(col,vec3(.85,.04,.14)*(.35+band*.9),uRed*.5);
  col+=vec3(1.,.79,.29)*uGold*(smoothstep(1.3,0.,length(p))*.55+band*.45);
  col*=1.-.6*smoothstep(.35,1.2,length(uv-.5)*1.35);
  gl_FragColor=vec4(col,1.);
}`;

const TIERS: Record<Exclude<Tier, 'static'>, { octaves: number; warp: boolean; scaleMobile: number; scaleDesktop: number }> = {
  high: { octaves: 5, warp: true, scaleMobile: 0.55, scaleDesktop: 0.7 },
  low: { octaves: 3, warp: false, scaleMobile: 0.4, scaleDesktop: 0.5 },
};

const TIER_KEY = 'mh.tier';

export function startShader(canvas: HTMLCanvasElement): () => void {
  const fx = useFx.getState;
  const gl = canvas.getContext('webgl', { antialias: false, depth: false, stencil: false, alpha: false, powerPreference: 'low-power', preserveDrawingBuffer: false });
  if (!gl) {
    fx().setTier('static');
    return () => {};
  }
  const coarse = matchMedia('(pointer: coarse)').matches;
  const remembered = sessionStorage.getItem(TIER_KEY) as Tier | null;
  let tier: Tier = remembered ?? 'high';
  if (tier === 'static') {
    fx().setTier('static');
    return () => {};
  }

  // ---- GL setup ----
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

  let prog: WebGLProgram | null = null;
  let U: Record<string, WebGLUniformLocation | null> = {};

  function compile(t: Exclude<Tier, 'static'>) {
    const cfg = TIERS[t];
    const mk = (type: number, src: string) => {
      const s = gl!.createShader(type)!;
      gl!.shaderSource(s, src);
      gl!.compileShader(s);
      return s;
    };
    const p = gl!.createProgram()!;
    const vs = mk(gl!.VERTEX_SHADER, VERT);
    const fs = mk(gl!.FRAGMENT_SHADER, frag(cfg.octaves, cfg.warp));
    gl!.attachShader(p, vs);
    gl!.attachShader(p, fs);
    gl!.bindAttribLocation(p, 0, 'a');
    gl!.linkProgram(p);
    if (!gl!.getProgramParameter(p, gl!.LINK_STATUS)) return false;
    if (prog) gl!.deleteProgram(prog);
    gl!.deleteShader(vs);
    gl!.deleteShader(fs);
    prog = p;
    gl!.useProgram(p);
    gl!.enableVertexAttribArray(0);
    gl!.vertexAttribPointer(0, 2, gl!.FLOAT, false, 0, 0);
    U = Object.fromEntries(['uRes', 'uTime', 'uHeat', 'uRed', 'uGold', 'uPar'].map((n) => [n, gl!.getUniformLocation(p, n)]));
    resize();
    return true;
  }

  function resize() {
    if (tier === 'static') return;
    const cfg = TIERS[tier];
    const dpr = Math.min(window.devicePixelRatio || 1, coarse ? 1 : 1.5);
    const scale = coarse ? cfg.scaleMobile : cfg.scaleDesktop;
    const w = Math.max(1, Math.round(window.innerWidth * dpr * scale));
    const h = Math.max(1, Math.round(window.innerHeight * dpr * scale));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl!.viewport(0, 0, w, h);
    }
    gl!.uniform2f(U.uRes, w, h);
  }

  // ---- parallax input ----
  const par = { x: 0, y: 0, tx: 0, ty: 0 };
  const onPointer = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    par.tx = (e.clientX / window.innerWidth) * 2 - 1;
    par.ty = (e.clientY / window.innerHeight) * 2 - 1;
  };
  const onTilt = (e: DeviceOrientationEvent) => {
    if (e.gamma == null || e.beta == null) return;
    par.tx = Math.max(-1, Math.min(1, e.gamma / 30));
    par.ty = Math.max(-1, Math.min(1, (e.beta - 45) / 30));
  };
  window.addEventListener('pointermove', onPointer, { passive: true });
  window.addEventListener('deviceorientation', onTilt, { passive: true });

  // ---- loop ----
  let raf = 0;
  let last = performance.now();
  let shaderTime = Math.random() * 100;
  let heat = 0.1;
  let running = false;
  // FPS probe
  let probeStart = 0;
  let probeFrames = 0;
  let probing = !remembered;

  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const s = fx();
    const reduced = s.reduced;

    // mood -> heat / urgency
    let targetHeat = s.mood === 'round' ? 0.3 : s.mood === 'result' ? 0.22 : 0.1;
    let red = 0;
    if (s.mood === 'round' && s.roundEnd > s.roundStart) {
      const wall = Date.now();
      const ratio = Math.min(1, Math.max(0, (wall - s.roundStart) / (s.roundEnd - s.roundStart)));
      targetHeat = 0.3 + 0.7 * Math.pow(ratio, 1.6);
      const left = s.roundEnd - wall;
      if (left > 0 && left <= 10_000) red = reduced ? 0.35 : 0.55 + 0.45 * Math.sin((wall / 1000) * Math.PI * 2);
    }
    const sinceRed = now - s.redAt;
    if (sinceRed < 700) red = Math.max(red, 1 - sinceRed / 700);
    const sinceGold = now - s.goldAt;
    const gold = sinceGold < 1800 ? Math.pow(1 - sinceGold / 1800, 1.5) * (reduced ? 0.4 : 1) : 0;

    heat += (targetHeat - heat) * Math.min(1, dt * 2);
    shaderTime += dt * (reduced ? 0.12 : 0.55 + 2.2 * heat);
    if (!reduced) {
      par.x += (par.tx - par.x) * Math.min(1, dt * 3);
      par.y += (par.ty - par.y) * Math.min(1, dt * 3);
    }

    gl!.uniform1f(U.uTime, shaderTime);
    gl!.uniform1f(U.uHeat, heat);
    gl!.uniform1f(U.uRed, Math.max(0, red));
    gl!.uniform1f(U.uGold, gold);
    gl!.uniform2f(U.uPar, par.x, -par.y);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);

    if (probing) probe(now);
  }

  function probe(now: number) {
    if (!probeStart) {
      probeStart = now + 400; // skip warm-up frames
      probeFrames = 0;
      return;
    }
    if (now < probeStart) return;
    probeFrames++;
    const elapsed = now - probeStart;
    if (elapsed < 2000) return;
    const fps = (probeFrames * 1000) / elapsed;
    probeStart = 0;
    if (fps >= 50) {
      probing = false;
      sessionStorage.setItem(TIER_KEY, tier);
      return;
    }
    if (tier === 'high') {
      tier = 'low';
      fx().setTier('low');
      compile('low');
    } else {
      tier = 'static';
      probing = false;
      sessionStorage.setItem(TIER_KEY, 'static');
      fx().setTier('static');
      stop();
      canvas.style.opacity = '0';
    }
  }

  function start() {
    if (running || tier === 'static') return;
    running = true;
    last = performance.now();
    probeStart = 0; // restart the probe window after a pause
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    running = false;
    cancelAnimationFrame(raf);
  }
  const sync = () => (document.hidden || fx().paused ? stop() : start());

  const onResize = () => resize();
  window.addEventListener('resize', onResize, { passive: true });
  document.addEventListener('visibilitychange', sync);
  const unsub = useFx.subscribe((s, prev) => {
    if (s.paused !== prev.paused) sync();
  });
  const onLost = (e: Event) => {
    e.preventDefault();
    stop();
    tier = 'static';
    fx().setTier('static');
    canvas.style.opacity = '0';
  };
  canvas.addEventListener('webglcontextlost', onLost);

  if (!compile(tier as Exclude<Tier, 'static'>)) {
    fx().setTier('static');
    return () => {};
  }
  fx().setTier(tier);
  sync();
  requestAnimationFrame(() => (canvas.style.opacity = '1'));

  return () => {
    stop();
    unsub();
    window.removeEventListener('resize', onResize);
    canvas.removeEventListener('webglcontextlost', onLost);
    window.removeEventListener('pointermove', onPointer);
    window.removeEventListener('deviceorientation', onTilt);
    document.removeEventListener('visibilitychange', sync);
    // Free GPU objects but keep the context alive: the same canvas may be re-used (StrictMode remount).
    if (prog) gl.deleteProgram(prog);
    gl.deleteBuffer(buf);
  };
}

/** iOS needs a user gesture before tilt events flow. Call from a tap handler. */
export function requestTiltPermission() {
  const D = window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };
  if (typeof D?.requestPermission === 'function') D.requestPermission().catch(() => {});
}
