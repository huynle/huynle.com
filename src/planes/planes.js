// Home page background: a few paper airplanes drifting behind the header and intro.
// Decorative only. Without WebGL (or if anything throws) the page looks as it does without this file.
// Built into public/js/planes.js by `npm run build:planes`; colours come from --plane* in global.css.
import {
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  EdgesGeometry,
  Fog,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';

const root = document.documentElement;
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const SPAN_Y = 9; // world units visible vertically at z = 0
const CAMERA_Z = 14;

// A folded dart, nose at +z: two wings and a keel.
function planeGeometry() {
  const nose = [0, 0, 1.3];
  const left = [-0.85, 0.16, -1];
  const right = [0.85, 0.16, -1];
  const foldL = [-0.09, 0.02, -0.9];
  const foldR = [0.09, 0.02, -0.9];
  const keel = [0, -0.42, -0.82];
  const triangles = [nose, foldL, left, nose, right, foldR, nose, keel, foldL, nose, foldR, keel];
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(triangles.flat()), 3));
  geometry.computeVertexNormals();
  return geometry;
}

// Fixed seed: the same calm arrangement on every visit, and a stable still frame for reduced motion.
function random(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

function start() {
  const canvas = document.createElement('canvas');
  canvas.className = 'planes';
  canvas.setAttribute('aria-hidden', 'true');

  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  const scene = new Scene();
  const camera = new PerspectiveCamera((2 * Math.atan(SPAN_Y / 2 / CAMERA_Z) * 180) / Math.PI, 1, 0.1, 60);
  const sun = new DirectionalLight(0xffffff, 1.3);
  sun.position.set(-3, 6, 5);
  scene.add(new AmbientLight(0xffffff, 2.2), sun);
  scene.fog = new Fog(0xffffff, CAMERA_Z - 3, CAMERA_Z + 11);

  const geometry = planeGeometry();
  const edges = new EdgesGeometry(geometry, 1);
  const paper = new MeshLambertMaterial({
    flatShading: true,
    side: DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  const line = new LineBasicMaterial();

  const rand = random(20170);
  const planes = Array.from({ length: 11 }, (_, i) => {
    const body = new Group();
    body.add(new Mesh(geometry, paper), new LineSegments(edges, line));
    const pivot = new Group();
    pivot.add(body);
    scene.add(pivot);
    return {
      pivot,
      body,
      offset: (i + rand() * 0.7) / 11,
      y: ((i * 0.618) % 1) * 7 - 3,
      z: 1.5 - rand() * 9,
      speed: 0.009 + rand() * 0.007, // crossings per second: 60 to 110 s each
      wave: 0.5 + rand() * 0.7,
      phase: rand() * Math.PI * 2,
      scale: 0.42 + rand() * 0.26,
    };
  });

  const pointer = { x: 0, y: 0 };
  const lean = { x: 0, y: 0 };
  const here = new Vector3();
  const ahead = new Vector3();
  let halfWidth = 8;
  let time = 0;
  let last = 0;
  let frame = 0;
  let onScreen = true;
  let lost = false;

  // Left to right with a slow climb and a lazy wave, wrapping outside the view.
  function locate(p, t, out) {
    const edge = halfWidth * ((CAMERA_Z - p.z) / CAMERA_Z) + 2;
    const u = (((p.offset + t * p.speed) % 1) + 1) % 1;
    return out.set((u * 2 - 1) * edge, p.y + (u - 0.5) * 2.4 + Math.sin(u * 9 + p.phase) * p.wave, p.z);
  }

  function draw() {
    camera.position.set(lean.x * 0.5, lean.y * 0.3, CAMERA_Z);
    for (const p of planes) {
      if (!p.pivot.visible) continue;
      locate(p, time, here);
      locate(p, time + 0.5, ahead);
      p.pivot.position.copy(here);
      if (ahead.x > here.x) p.pivot.lookAt(ahead); // keep the heading on the frame that wraps
      const turn = Math.cos(time * 0.35 + p.phase);
      p.body.rotation.set(lean.y * -0.18, lean.x * -0.22, 0.75 + turn * 0.22 + lean.x * 0.25);
      p.body.scale.setScalar(p.scale);
    }
    renderer.render(scene, camera);
  }

  function tick(now) {
    frame = requestAnimationFrame(tick);
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    time += dt;
    const ease = 1 - Math.exp(-dt * 2.5);
    lean.x += (pointer.x - lean.x) * ease;
    lean.y += (pointer.y - lean.y) * ease;
    draw();
  }

  // Runs only while visible and allowed to move; otherwise leaves one still frame.
  function update() {
    cancelAnimationFrame(frame);
    frame = 0;
    if (lost) return;
    if (reduced.matches) {
      lean.x = lean.y = 0;
      draw();
    } else if (onScreen && !document.hidden) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }

  function recolor() {
    const css = getComputedStyle(root);
    const read = (name) => new Color(css.getPropertyValue(name).trim());
    paper.color.copy(read('--plane'));
    line.color.copy(read('--plane-line'));
    scene.fog.color.copy(read('--paper'));
    if (!frame && !lost) draw();
  }

  function resize() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const small = width < 720;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.25 : 1.5));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    halfWidth = (SPAN_Y / 2) * camera.aspect;
    planes.forEach((p, i) => {
      p.pivot.visible = !small || i % 2 === 0;
    });
    if (!lost) draw();
  }

  document.body.prepend(canvas);
  recolor();
  resize();
  update();
  requestAnimationFrame(() => canvas.classList.add('is-ready'));

  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    update();
  }).observe(canvas);
  new MutationObserver(recolor).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  document.addEventListener('visibilitychange', update);
  reduced.addEventListener('change', update);
  window.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType !== 'mouse') return;
      pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.y = 1 - (e.clientY / window.innerHeight) * 2;
    },
    { passive: true },
  );
  canvas.addEventListener('webglcontextlost', () => {
    lost = true;
    update();
    canvas.remove();
  });
}

function boot() {
  try {
    start();
  } catch {
    document.querySelector('canvas.planes')?.remove();
  }
}

// After load, so it never competes with the page itself.
const later = window.requestIdleCallback ?? ((fn) => setTimeout(fn, 200));
if (document.readyState === 'complete') later(boot);
else window.addEventListener('load', () => later(boot), { once: true });
