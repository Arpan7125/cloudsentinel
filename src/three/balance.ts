// A counter balance. The left pan carries a session's four parts of trust as enamelled weights,
// the right pan an iron weight for the high-risk line. Volume stands for points, so the picture is to scale.
import {
  AmbientLight, BoxGeometry, CanvasTexture, CircleGeometry, CylinderGeometry, DirectionalLight, Group, LatheGeometry, Mesh,
  MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, ShadowMaterial, SphereGeometry,
  SRGBColorSpace, Vector2, Vector3, WebGLRenderer, type Texture, type WebGLRenderTarget,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PARTS, type Points } from '@/lib/trust';

export interface BalanceOptions {
  /** Points at which the right pan is level with the left one. */
  line: number;
  onLost: (lost: boolean) => void;
  /** Where the two captions belong, in pixels inside the holder. */
  onPlace: (places: [[number, number], [number, number]]) => void;
}

export interface Balance {
  show: (points: Points, score: number) => void;
  dispose: () => void;
  frames: () => number;
}

const ARM = 1.72;
const PAN = 1.3;
const PAN_Y = 0.56; // pan above the end of the beam
const PIVOT = 1.34;
const SWING = 0.2; // largest tilt, in radians
const R = 0.44;
const RISE = 0.031; // height of one point on a weight of radius R
const IRON = 0.68;
// Identity and network stand in front: they are often the short ones.
const SPOTS: Array<[number, number]> = [[-0.5, 0.52], [0.5, -0.5], [-0.48, -0.52], [0.48, 0.52]];
const INK = '#12203a';

const clamp = (t: number) => Math.min(1, Math.max(0, t));
const smooth = (t: number) => t * t * (3 - 2 * t);

/** A number on the front of a weight, painted onto its enamel. */
function face(colour: string, ink: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  const write = (text: string, height: number, radius: number) => {
    const pen = canvas.getContext('2d')!;
    pen.fillStyle = colour;
    pen.fillRect(0, 0, 1024, 256);
    pen.fillStyle = ink;
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    // The picture is wrapped round the weight, so undo the stretching.
    const wide = 1024 / (2 * Math.PI * radius);
    const high = 256 / height;
    const size = Math.min(height * 0.9, radius * (text.length > 2 ? 0.66 : 0.95));
    pen.save();
    pen.translate(512, 128);
    pen.scale(wide / 100, high / 100);
    pen.font = `600 ${size * 100}px "Atkinson Hyperlegible Next Variable", sans-serif`;
    pen.fillText(text, 0, size * 6);
    pen.restore();
    map.needsUpdate = true;
  };
  return { map, write };
}

export async function createBalance(holder: HTMLElement, { line, onLost, onPlace }: BalanceOptions): Promise<Balance> {
  await document.fonts.load('600 40px "Atkinson Hyperlegible Next Variable"').catch(() => []);
  const renderer = new WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const canvas = renderer.domElement;
  const scene = new Scene();
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const waste: Array<{ dispose: () => void }> = [];
  const keep = <T extends { dispose: () => void }>(one: T) => { waste.push(one); return one; };

  let surroundings: WebGLRenderTarget | undefined;
  /** What the metal reflects. Drawn by the graphics card, so drawn again after the card was lost. */
  const reflect = () => {
    surroundings?.dispose();
    const light = new PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    surroundings = light.fromScene(room, 0.03);
    scene.environment = surroundings.texture;
    room.dispose();
    light.dispose();
  };
  scene.environmentIntensity = 0.55;
  reflect();

  scene.add(new AmbientLight('#eaf4ff', 0.45));
  const sun = new DirectionalLight('#fff6e6', 2.1);
  sun.position.set(-1.2, 9, 4.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 5;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -4, near: 1, far: 20 });
  scene.add(sun);

  const add = (to: Group | Scene, geometry: ConstructorParameters<typeof Mesh>[0], material: MeshStandardMaterial | MeshStandardMaterial[], x = 0, y = 0, z = 0) => {
    const mesh = new Mesh(keep(geometry!), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    to.add(mesh);
    return mesh;
  };

  const ground = new Mesh(keep(new PlaneGeometry(40, 40)), keep(new ShadowMaterial({ color: INK, opacity: 0.2 })));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const enamel = keep(new MeshStandardMaterial({ color: '#1d3f9e', roughness: 0.28, metalness: 0.05 }));
  const brass = keep(new MeshStandardMaterial({ color: '#d8a63c', roughness: 0.22, metalness: 0.95, envMapIntensity: 1.5 }));
  const iron = keep(new MeshStandardMaterial({ color: '#27303f', roughness: 0.55, metalness: 0.55 }));
  const white = keep(new MeshStandardMaterial({ color: '#fbfaf5', roughness: 0.5 }));
  const red = keep(new MeshStandardMaterial({ color: '#c2402a', roughness: 0.4 }));

  // Body, with a dial on its front.
  add(scene, new RoundedBoxGeometry(3.5, 0.24, 1.5, 4, 0.1), enamel, 0, 0.14, 0);
  add(scene, new CylinderGeometry(0.62, 0.86, 0.95, 48), enamel, 0, 0.72, 0);
  for (const x of [-1.5, 1.5]) for (const z of [-0.55, 0.55]) add(scene, new CylinderGeometry(0.1, 0.12, 0.08, 20), brass, x, 0.03, z);
  const dial = new Group();
  dial.position.set(0, 0.86, 0.8);
  dial.rotation.x = -0.14;
  scene.add(dial);
  const rim = add(dial, new CylinderGeometry(0.58, 0.58, 0.1, 56), brass);
  rim.rotation.x = Math.PI / 2;
  const plate = add(dial, new CircleGeometry(0.51, 56), white, 0, 0, 0.056);
  plate.castShadow = false;
  for (let i = -4; i <= 4; i++) {
    const a = i * 0.24;
    const mark = add(dial, new BoxGeometry(i === 0 ? 0.03 : 0.016, i % 2 === 0 ? 0.11 : 0.07, 0.006), iron, Math.sin(a) * 0.42, Math.cos(a) * 0.42, 0.06);
    mark.rotation.z = -a;
    mark.castShadow = false;
  }
  const needle = new Group();
  needle.position.z = 0.075;
  dial.add(needle);
  add(needle, new BoxGeometry(0.026, 0.52, 0.012), red, 0, 0.17, 0);
  const hub = add(needle, new CylinderGeometry(0.055, 0.055, 0.03, 24), brass);
  hub.rotation.x = Math.PI / 2;

  // The beam, and two pans that stay level while it swings.
  const beam = new Group();
  beam.position.y = PIVOT;
  scene.add(beam);
  add(beam, new RoundedBoxGeometry(ARM * 2 + 0.3, 0.17, 0.34, 4, 0.07), brass);
  const profile = [[0, 0], [1.06, 0], [1.2, 0.05], [PAN, 0.17], [PAN - 0.03, 0.18], [1.16, 0.085], [1.04, 0.05], [0, 0.05]].map(([x, y]) => new Vector2(x, y));
  const pans = [-1, 1].map((side) => {
    const pan = new Group();
    pan.position.x = side * ARM;
    add(pan, new LatheGeometry(profile, 72), brass);
    add(pan, new CylinderGeometry(0.1, 0.1, PAN_Y, 24), brass, 0, -PAN_Y / 2, 0);
    add(pan, new CylinderGeometry(0.34, 0.16, 0.14, 32), brass, 0, -0.07, 0);
    scene.add(pan);
    return pan;
  });

  /** One weight: a body whose height is its points, and a knob to lift it by. */
  const weight = (colour: string, ink: string, radius: number, metal: boolean) => {
    const group = new Group();
    const painted = face(colour, ink);
    keep(painted.map as Texture);
    const side = keep(new MeshStandardMaterial({ map: painted.map, roughness: 0.3, metalness: metal ? 0.4 : 0.05 }));
    const top = keep(new MeshStandardMaterial({ color: colour, roughness: 0.3, metalness: metal ? 0.4 : 0.05 }));
    const body = add(group, new CylinderGeometry(radius, radius, 1, 56), [side, top, top]);
    body.rotation.y = Math.PI; // the middle of the painting faces the camera
    const neck = add(group, new CylinderGeometry(radius * 0.2, radius * 0.3, 0.08, 24), top);
    const knob = add(group, new SphereGeometry(radius * 0.32, 28, 20), top);
    knob.scale.y = 0.72;
    const grow = (height: number) => {
      body.scale.y = height;
      body.position.y = height / 2;
      neck.position.y = height + 0.03;
      knob.position.y = height + 0.06 + radius * 0.2;
    };
    return { group, grow, write: painted.write };
  };

  const weights = PARTS.map((part, i) => {
    const one = weight(part.colour, part.ink, R, false);
    one.group.position.set(SPOTS[i][0], 0.05, SPOTS[i][1]);
    one.group.visible = false;
    pans[0].add(one.group);
    return { ...one, key: part.key, now: 0, goal: 0, t: 1, up: 0, from: 0, swapped: true };
  });
  const ironHeight = (line * RISE * R * R) / (IRON * IRON);
  const against = weight('#27303f', '#f4f6fa', IRON, true);
  against.grow(ironHeight);
  against.write(String(line), ironHeight, IRON);
  against.group.position.y = 0.05;
  pans[1].add(against.group);
  holder.prepend(canvas);

  let angle = 0;
  let speed = 0;
  let total = 0;
  /** What presses on the left pan. At rest that is the rounded score, so the tilt agrees with the words. */
  const load = () => weights.every((one) => one.t >= 1) ? total : weights.reduce((sum, one) => sum + (one.swapped && one.t > 0.97 ? one.now : one.t < 0.03 && !one.swapped ? one.now : 0), 0);
  const settle = () => {
    beam.rotation.z = angle;
    needle.rotation.z = angle * 3.6;
    pans.forEach((pan, i) => {
      const side = i ? 1 : -1;
      pan.position.set(Math.cos(angle) * ARM * side, PIVOT + Math.sin(angle) * ARM * side + PAN_Y, 0);
    });
  };
  const put = (one: (typeof weights)[number], points: number) => {
    one.now = points;
    one.group.visible = points > 0;
    if (points > 0) {
      one.grow(points * RISE);
      one.write(String(points), points * RISE, R);
    }
  };

  /** Moves everything on by `passed` ms. Returns whether something still moves. */
  const step = (passed: number) => {
    let busy = false;
    for (const one of weights) {
      if (one.t >= 1) continue;
      busy = true;
      one.t = Math.min(1, one.t + passed / 620);
      if (one.t >= 0.45 && !one.swapped) {
        one.swapped = true;
        put(one, one.goal);
      }
      // Lifted off, changed in the air, and put down again.
      one.up = one.t < 0.45 ? one.from + (1 - one.from) * smooth(one.t / 0.45) : 1 - clamp((one.t - 0.45) / 0.55) ** 2;
      one.group.position.y = 0.05 + one.up * 0.62;
    }
    const goal = Math.tanh((load() - line) / 26) * SWING;
    for (let left = passed; left > 0; left -= 8) {
      const dt = Math.min(8, left) / 1000;
      speed += ((goal - angle) * 46 - speed * 4.6) * dt;
      angle += speed * dt;
    }
    if (Math.abs(goal - angle) > 0.0006 || Math.abs(speed) > 0.002) busy = true;
    else { angle = goal; speed = 0; }
    settle();
    return busy;
  };

  const camera = new PerspectiveCamera(24, 1, 1, 60);
  const aim = new Vector3();
  const seat = new Vector3(-0.06, 0.72, 1).normalize();
  const spot = new Vector3();
  const corners: Vector3[] = [];
  for (const x of [-ARM - PAN, ARM + PAN]) for (const y of [0.9, 3.3]) for (const z of [-0.5, 0.5]) corners.push(new Vector3(x, y, z));
  for (const x of [-1.8, 1.8]) for (const z of [-0.8, 0.8]) corners.push(new Vector3(x, 0, z));
  /** Moves the camera so that the whole balance just fits above its captions. */
  const fit = () => {
    const { clientWidth: w, clientHeight: h } = holder;
    if (!w || !h) return false;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    aim.set(0, 1.5, 0);
    let far = 14;
    for (let i = 0; i < 24; i++) {
      camera.position.copy(seat).multiplyScalar(far).add(aim);
      camera.lookAt(aim);
      camera.updateMatrixWorld();
      let [left, right, low, high] = [1e9, -1e9, 1e9, -1e9];
      for (const corner of corners) {
        spot.copy(corner).project(camera);
        left = Math.min(left, spot.x); right = Math.max(right, spot.x); low = Math.min(low, spot.y); high = Math.max(high, spot.y);
      }
      low -= 72 / h; // room for the captions
      aim.y += ((low + high) / 2) * far * 0.2;
      aim.x += ((left + right) / 2) * far * 0.2 * camera.aspect;
      far *= 1 + (Math.max((right - left) / 2 / 0.97, (high - low) / 2 / 0.97) - 1) * 0.8;
    }
    // Turn every number towards the camera.
    for (const [i, one] of [...weights, against].entries()) {
      const x = pans[i < weights.length ? 0 : 1].position.x + one.group.position.x;
      one.group.rotation.y = Math.atan2(camera.position.x - x, camera.position.z - one.group.position.z);
    }
    const places = [-1.72, 1.72].map((x) => {
      spot.set(x, 0, 0.9).project(camera);
      return [((spot.x + 1) / 2) * w, ((1 - spot.y) / 2) * h];
    });
    const level = Math.max(places[0][1], places[1][1]);
    onPlace([[places[0][0], level], [places[1][0], level]]);
    return true;
  };

  let frame = 0;
  let seen = true;
  let lost = false;
  let before = 0;
  const draw = (time: number) => {
    frame = 0;
    if (lost) return;
    const passed = before ? Math.min(60, time - before) : 16;
    before = time;
    const busy = step(passed);
    renderer.render(scene, camera);
    if (busy && seen && !document.hidden) frame = requestAnimationFrame(draw);
    else before = 0;
  };
  const wake = () => { if (!frame && !lost && seen) frame = requestAnimationFrame(draw); };
  const resize = new ResizeObserver(() => { if (fit() && !lost) renderer.render(scene, camera); });
  const watch = new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; if (seen) wake(); });
  const visible = () => { if (!document.hidden) wake(); };
  const gone = (event: Event) => { event.preventDefault(); lost = true; cancelAnimationFrame(frame); frame = 0; onLost(true); };
  const back = () => { lost = false; reflect(); fit(); onLost(false); wake(); };
  canvas.addEventListener('webglcontextlost', gone);
  canvas.addEventListener('webglcontextrestored', back);
  document.addEventListener('visibilitychange', visible);
  settle();
  resize.observe(holder);
  watch.observe(holder);

  return {
    /** Puts these weights on the pan. Only the ones that changed are lifted. */
    show(points, score) {
      total = score;
      const quick = still.matches || !seen || document.hidden;
      let wait = 0;
      for (const one of weights) {
        const goal = points[one.key];
        if (goal === one.goal) continue;
        one.goal = goal;
        if (quick) {
          one.t = 1;
          one.up = 0;
          one.swapped = true;
          one.group.position.y = 0.05;
          put(one, goal);
          continue;
        }
        one.swapped = false;
        one.from = one.now > 0 ? one.up : 0; // one that is already in the air goes on from there
        // A weight that is not on the pan yet starts in the air, one after the other.
        one.t = one.now > 0 ? 0 : 0.44 - wait;
        if (one.now === 0) wait += 0.16;
      }
      if (quick) {
        angle = Math.tanh((load() - line) / 26) * SWING;
        speed = 0;
        settle();
      }
      wake();
    },
    frames: () => renderer.info.render.frame,
    dispose() {
      cancelAnimationFrame(frame);
      resize.disconnect();
      watch.disconnect();
      document.removeEventListener('visibilitychange', visible);
      canvas.removeEventListener('webglcontextlost', gone);
      canvas.removeEventListener('webglcontextrestored', back);
      waste.forEach((one) => one.dispose());
      surroundings?.dispose();
      renderer.dispose();
      renderer.forceContextLoss(); // browsers allow only a few at a time
      canvas.remove();
    },
  };
}
