import { DEFAULT_TITLE_LOOK, type TitleLook } from './titleLook';

/**
 * The light in the app's title: WebGL drawn over the real text, in the shape of its letters. The text stays in the page for
 * screen readers and selecting, and keeps its CSS gradient wherever this cannot run.
 */

const VERTEX = 'attribute vec2 at; void main() { gl_Position = vec4(at, 0.0, 1.0); }';

/** How far the shimmer leans: this much to the left for each em down. */
const LEAN = 0.45;

// Lengths are in letter heights (em), so that it looks the same at every size.
const FRAGMENT = `
precision highp float;
uniform sampler2D letters; // red: the letters, green: a little blurred (their relief), blue: very blurred (their glow)
uniform vec2 pixels;       // of the canvas
uniform vec2 area;         // of the canvas, in em
uniform float margin;      // around the text, in em
uniform float time;
uniform vec3 pointer;      // place in em, and how much of its light there is

// What Settings offers. 1 is as designed, 0 is none and 2 is twice as much; for clear 0 is solid and 2 very see-through.
uniform float shimmering;
uniform vec2 sweep;        // where the shimmer is, in em, and how much of it there is
uniform float glowing;
uniform float depth;
uniform float clear;
uniform vec3 colors[4];

const float LEAN = ${LEAN};

float relief(vec2 uv) { return texture2D(letters, uv).g; }

vec3 spectrum(float x) {
  x = clamp(x, 0.0, 1.0) * 3.0;
  return x < 1.0 ? mix(colors[0], colors[1], x) : x < 2.0 ? mix(colors[1], colors[2], x - 1.0) : mix(colors[2], colors[3], x - 2.0);
}

float band(float x, float width) { return exp(-x * x / (width * width)); }

void main() {
  vec2 uv = gl_FragCoord.xy / pixels;
  uv.y = 1.0 - uv.y;
  vec3 shape = texture2D(letters, uv).rgb;
  vec2 p = uv * area;
  float wide = area.x - 2.0 * margin;

  // The slope of the letters' edges, as if they were soft glass.
  vec2 e = 0.018 / area;
  vec2 slope = depth * vec2(relief(uv + vec2(e.x, 0.0)) - relief(uv - vec2(e.x, 0.0)), relief(uv + vec2(0.0, e.y)) - relief(uv - vec2(0.0, e.y)));

  // Light through moving water; the edges bend it.
  vec2 q = p * 1.1 + slope * 0.4;
  for (int i = 1; i < 5; i++) {
    float n = float(i);
    q += 0.42 * vec2(sin(q.y * 1.7 + time * 0.42 + n * 1.3), cos(q.x * 1.5 - time * 0.34 + n * 2.1));
  }
  float drift = 0.5 + 0.5 * sin(q.x * 1.2 + q.y);
  float ripple = pow(1.0 - abs(sin(q.x * 1.5 + q.y * 2.1)), 4.0);

  // Two translucent veils of color drift over each other; where both are, it is brighter.
  float across = (p.x - margin) / wide;
  float fold = 0.5 + 0.5 * sin(q.y * 1.4 - q.x * 0.7 + time * 0.3);
  vec3 color = spectrum(across + (drift - 0.5) * 0.45);
  vec3 veil = spectrum(0.5 + 0.5 * sin(across * 4.0 + fold * 2.2 - time * 0.22));
  color = 1.0 - (1.0 - color) * (1.0 - veil * 0.5 * fold);
  color = max(mix(vec3(dot(color, vec3(0.3, 0.59, 0.11))), color, 1.35), 0.0);

  // A band of light, split into colors like by a prism.
  float at = p.x + p.y * LEAN - sweep.x;
  vec3 shimmer = vec3(band(at + 0.09, 0.2), band(at, 0.2), band(at - 0.09, 0.2)) + 0.22 * band(at, 0.75);
  shimmer *= shimmering * sweep.y;

  float near = pointer.z * band(distance(p, pointer.xy), 0.95);

  // A lamp circles above; the pointer is a second one.
  vec2 lamp = vec2(cos(time * 0.55), -0.65 + 0.5 * sin(time * 0.55));
  vec2 toPointer = (pointer.xy - p) / (0.25 + distance(p, pointer.xy));
  float shine = pow(clamp(dot(-slope, lamp) * 1.5, 0.0, 1.0), 1.5) + near * clamp(dot(-slope, toPointer) * 1.6, 0.0, 1.0);
  float edge = clamp(length(slope) * 1.3, 0.0, 1.0);

  vec3 lit = mix(color, vec3(1.0), 0.02 + 0.1 * drift) + mix(color, vec3(1.0), 0.5) * ripple * 0.35 + shimmer * 0.7 + vec3(shine * 0.4 + near * 0.28);
  float body = clamp(0.74 + 0.16 * drift + 0.22 * edge + 0.25 * ripple + 0.4 * shimmer.g + 0.3 * near, 0.0, 1.0);
  body = clear < 1.0 ? mix(1.0, body, clear) : body * mix(1.0, 0.4, clear - 1.0);
  vec4 glass = vec4(min(lit, 1.0), 1.0) * body * shape.r;

  // What the letters throw on the page around them, gone before the canvas ends.
  vec2 rim = smoothstep(vec2(0.0), vec2(margin * 0.8), p) * smoothstep(vec2(0.0), vec2(margin * 0.8), area - p);
  float spill = shape.b * rim.x * rim.y;
  vec3 glow = color * (0.12 + 0.55 * drift * drift + 0.3 * ripple + 0.45 * near) * spill * glowing;
  // The passing band lights the page by its own strength (already in shimmer), whatever the glow is set to.
  glow += shimmer * color * 0.6 * pow(max(shimmering, 0.001), 0.75) * spill;
  glow = min(glow, 1.0);
  float haze = max(glow.r, max(glow.g, glow.b));

  gl_FragColor = glass + vec4(glow, haze) * (1.0 - glass.a);
}`;

/** The shimmer when it waits for the pointer: where it is and how much of it there is (0 to 1), and whether it is crossing. */
export interface Band {
  at: number;
  light: number;
  crossing: boolean;
}

/**
 * The next moment of it: it follows `target` while there is one, and once that is gone it goes on across to `end` and is put out.
 * `seconds` since the last moment, `speed` in em per second.
 */
export const moveBand = (band: Band, target: number | null, seconds: number, speed: number, end: number): Band => {
  if (target !== null) {
    const step = 1 - Math.exp(-14 * seconds);
    // Out of sight it starts under the pointer instead of flying in from where it went out.
    const from = band.light < 0.01 ? target : band.at;
    return { at: from + (target - from) * step, light: band.light + (1 - band.light) * step, crossing: true };
  }
  if (!band.crossing) return band;
  const at = band.at + speed * seconds;
  return at > end ? { at, light: 0, crossing: false } : { at, light: Math.min(1, band.light + 4 * seconds), crossing: true };
};

/** Three passes of a moving average along rows and columns: near enough to a Gaussian blur, and the same in every browser. */
export const blur = (from: Float32Array, width: number, height: number, radius: number): Float32Array => {
  const r = Math.max(1, Math.round(radius));
  let a = Float32Array.from(from);
  let b = new Float32Array(a.length);
  const run = (lines: number, length: number, line: number, step: number) => {
    for (let l = 0; l < lines; l++) {
      const start = l * line;
      let sum = 0;
      for (let i = 0; i < Math.min(r, length); i++) sum += a[start + i * step];
      for (let i = 0; i < length; i++) {
        if (i + r < length) sum += a[start + (i + r) * step];
        b[start + i * step] = sum / (2 * r + 1);
        if (i - r >= 0) sum -= a[start + (i - r) * step];
      }
    }
    [a, b] = [b, a];
  };
  for (let pass = 0; pass < 3; pass++) {
    run(height, width, width, 1);
    run(width, height, 1, width);
  }
  return a;
};

/** The letters as the page shows them: each one where the browser put it, so kerning and letter spacing are right. */
const drawLetters = (text: Text, box: DOMRect, canvas: HTMLCanvasElement, margin: number, scale: number, em: number) => {
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  const { width, height } = canvas;
  const { fontStyle, fontWeight, fontSize, fontFamily } = getComputedStyle(text.parentElement!);
  context.setTransform(scale, 0, 0, scale, 0, 0);
  context.font = `${fontStyle} ${fontWeight} ${fontSize} ${fontFamily}`;
  context.textBaseline = 'alphabetic';
  context.fillStyle = '#fff';
  const range = document.createRange();
  [...text.data].forEach((letter, i) => {
    range.setStart(text, i);
    range.setEnd(text, i + 1);
    const at = range.getBoundingClientRect();
    context.fillText(letter, at.left - box.left + margin, at.top - box.top + margin + context.measureText(letter).fontBoundingBoxAscent);
  });
  const image = context.getImageData(0, 0, width, height);
  const sharp = new Float32Array(width * height);
  for (let i = 0; i < sharp.length; i++) sharp[i] = image.data[i * 4 + 3];
  const relief = blur(sharp, width, height, em * scale * 0.022);
  const glow = blur(sharp, width, height, em * scale * 0.15);
  for (let i = 0; i < sharp.length; i++) image.data.set([sharp[i], relief[i], glow[i], 255], i * 4);
  return image;
};

const program = (gl: WebGLRenderingContext) => {
  const made = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(made, shader);
  }
  gl.linkProgram(made);
  return gl.getProgramParameter(made, gl.LINK_STATUS) ? made : null;
};

/**
 * Light the text of `element`, which must hold nothing else and be positioned. While it is lit the element has `data-lit`.
 * It stands still for who asks for less movement, and rests while out of sight. Null where
 * there is no WebGL.
 */
export const lightTitle = (element: HTMLElement): { set: (look: TitleLook) => void; measure: () => void; stop: () => void } | null => {
  const text = element.firstChild;
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' });
  const made = gl && program(gl);
  if (!gl || !made || !(text instanceof Text)) return null;

  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;pointer-events:none;max-width:none';
  gl.useProgram(made);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); // one triangle over everything
  gl.enableVertexAttribArray(gl.getAttribLocation(made, 'at'));
  gl.vertexAttribPointer(gl.getAttribLocation(made, 'at'), 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  const uniform = Object.fromEntries(
    ['pixels', 'area', 'margin', 'time', 'pointer', 'sweep', 'shimmering', 'glowing', 'depth', 'clear', 'colors'].map((name) => [
      name,
      gl.getUniformLocation(made, name),
    ]),
  );

  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const stop = new AbortController();
  const { signal } = stop;
  let em = 0;
  let margin = 0;
  let frame = 0;
  let seen = true;
  let shape = '';
  let wide = 0; // the text, in em
  let over = false; // the mouse is on the title itself
  let band: Band = { at: 0, light: 0, crossing: true }; // once across when the page opens
  const pointer = { x: 0, y: 0, light: 0, wanted: 0 };

  let look = DEFAULT_TITLE_LOOK;
  // A clock of its own: at another speed it goes on from where it is.
  let time = 2.6; // a moment that has light in it, for the picture that stands still
  let last = 0;

  const draw = (now: number) => {
    const seconds = still.matches ? 0 : Math.min(Math.max(now - last, 0), 100) / 1000;
    const speed = look.speed / 50;
    time += seconds * speed;
    last = now;
    if (look.shimmerOnHover) {
      // Never slower than half, so that it also gets across when the movement is set to still.
      band = moveBand(band, over ? pointer.x + pointer.y * LEAN : null, seconds, 1.5 * Math.max(speed, 0.5), wide + 3);
      gl.uniform2f(uniform.sweep, band.at, still.matches ? 0 : band.light);
    } else gl.uniform2f(uniform.sweep, ((time * 1.5) % (wide + 7)) - 1, 1);
    pointer.light += (pointer.wanted - pointer.light) * 0.08;
    gl.uniform1f(uniform.time, time);
    gl.uniform3f(uniform.pointer, pointer.x, pointer.y, still.matches || !look.pointer ? 0 : pointer.light);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const loop = (now: number) => {
    draw(now);
    frame = requestAnimationFrame(loop);
  };
  const run = () => {
    cancelAnimationFrame(frame);
    if (!em) return;
    if (still.matches) draw(0);
    else if (seen && !document.hidden) frame = requestAnimationFrame(loop);
  };

  const set = (next: TitleLook) => {
    look = next;
    gl.uniform1f(uniform.shimmering, look.shimmer / 50);
    gl.uniform1f(uniform.glowing, look.glow / 50);
    gl.uniform1f(uniform.depth, look.depth / 50);
    gl.uniform1f(uniform.clear, look.clear / 50);
    const parts = look.colors.flatMap((color) => [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16) / 255));
    gl.uniform3fv(uniform.colors, parts);
    if (still.matches) run();
  };
  set(look);

  const measure = () => {
    const box = element.getBoundingClientRect();
    const scale = Math.min(devicePixelRatio || 1, 2);
    const { fontFamily, fontWeight, fontSize } = getComputedStyle(element);
    // Until its font is there the letters would be drawn in another. `loadingdone` comes back to it.
    if (!document.fonts.check(`${fontWeight} ${fontSize} ${fontFamily}`, text.data)) return;
    const next = `${box.width} ${box.height} ${scale} ${fontWeight} ${fontFamily}`;
    if (!box.width || next === shape) return;
    shape = next;
    em = parseFloat(getComputedStyle(element).fontSize);
    margin = em * 0.8;
    const width = box.width + 2 * margin;
    const height = box.height + 2 * margin;
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    Object.assign(canvas.style, { left: `${-margin}px`, top: `${-margin}px`, width: `${width}px`, height: `${height}px` });
    const letters = document.createElement('canvas');
    letters.width = canvas.width;
    letters.height = canvas.height;
    const image = drawLetters(text, box, letters, margin, scale, em);
    if (!image) return;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(uniform.pixels, canvas.width, canvas.height);
    gl.uniform2f(uniform.area, width / em, height / em);
    gl.uniform1f(uniform.margin, margin / em);
    wide = box.width / em;
    draw(performance.now());
    element.append(canvas);
    element.setAttribute('data-lit', '');
    run();
  };

  const sizes = new ResizeObserver(measure);
  sizes.observe(element);
  const sight = new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting;
    run();
  });
  sight.observe(element);
  addEventListener('resize', measure, { signal }); // also when the window moves to a screen of another density
  document.fonts.addEventListener('loadingdone', measure, { signal });
  document.addEventListener('visibilitychange', run, { signal });
  still.addEventListener('change', run, { signal });
  // A finger does not hover: a tap on the title sends the shimmer across once.
  addEventListener(
    'pointerdown',
    (event) => {
      const box = element.getBoundingClientRect();
      const { clientX: x, clientY: y } = event;
      if (event.pointerType === 'mouse' || x < box.left || x > box.right || y < box.top || y > box.bottom) return;
      band = { at: 0.4, light: 0, crossing: true };
    },
    { signal, passive: true },
  );
  document.documentElement.addEventListener(
    'pointerleave',
    () => {
      over = false;
      pointer.wanted = 0;
    },
    { signal },
  );
  addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType === 'touch' || !em) return;
      const box = element.getBoundingClientRect();
      pointer.x = (event.clientX - box.left + margin) / em;
      pointer.y = (event.clientY - box.top + margin) / em;
      const away = Math.max(box.left - event.clientX, event.clientX - box.right, box.top - event.clientY, event.clientY - box.bottom);
      over = away <= 0;
      pointer.wanted = away < em * 1.5 ? 1 : 0;
    },
    { signal, passive: true },
  );

  const end = () => {
    stop.abort();
    cancelAnimationFrame(frame);
    sizes.disconnect();
    sight.disconnect();
    canvas.remove();
    element.removeAttribute('data-lit');
  };
  canvas.addEventListener('webglcontextlost', end, { signal }); // back to the gradient until the page is opened again
  return {
    set,
    /** Draws the letters again if their size, place or font is another. */
    measure: () => {
      if (!signal.aborted) measure();
    },
    stop: () => {
      end();
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
};
