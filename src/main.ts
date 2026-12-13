import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import './style.css';

const ASSETS = { track: '/models/monza.glb', car: '/models/apex-car.glb' };
const CONFIG = {
  // Tune these after seeing the imported model in the browser.
  carLengthMetres: 4.8,
  spawn: new THREE.Vector3(0, 0, 0),
  spawnHeading: 0,
  gravity: 9.81,
  maxForwardSpeed: 95,
  maxReverseSpeed: 12,
  acceleration: 17,
  braking: 34,
  rollingResistance: 0.7,
  drag: 0.012,
  steeringRate: 1.65,
  grip: 8.5,
  collisionRadius: 1.35,
  // Temporary safety bounds, replaced by measured Monza road-edge data.
  safetyBounds: 2900
};

const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
const loading = document.querySelector<HTMLDivElement>('#loading')!;
const errorBox = document.querySelector<HTMLDivElement>('#error')!;
const speedReadout = document.querySelector<HTMLElement>('#speed')!;
const gearReadout = document.querySelector<HTMLElement>('#gear')!;
const statusReadout = document.querySelector<HTMLElement>('#status')!;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9eb4c5);
scene.fog = new THREE.Fog(0x9eb4c5, 900, 6500);
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 12000);
camera.position.set(0, 7, -15);

scene.add(new THREE.HemisphereLight(0xe6f2ff, 0x526044, 2.0));
const sun = new THREE.DirectionalLight(0xffffff, 3.0);
sun.position.set(-400, 900, 300);
sun.castShadow = false;
scene.add(sun);

const loader = new GLTFLoader();
const clock = new THREE.Clock();
const raycaster = new THREE.Raycaster();
const down = new THREE.Vector3(0, -1, 0);
const worldUp = new THREE.Vector3(0, 1, 0);
const keys = new Set<string>();
let track: THREE.Group | null = null;
let car: THREE.Group | null = null;
let carVisual: THREE.Object3D | null = null;
let groundMeshes: THREE.Mesh[] = [];
let speed = 0;
let steering = 0;
let heading = CONFIG.spawnHeading;
let grounded = false;
let offTrack = false;
let elapsed = 0;

const velocity = new THREE.Vector3();
const cameraTarget = new THREE.Vector3();
const desiredCamera = new THREE.Vector3();
const carForward = new THREE.Vector3();

function showError(message: string) {
  errorBox.textContent = message;
  errorBox.classList.add('show');
}
function setStatus(value: string) { statusReadout.textContent = value; }

function normaliseCar(root: THREE.Group) {
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const horizontalLength = Math.max(size.x, size.z);
  if (horizontalLength > 0) root.scale.setScalar(CONFIG.carLengthMetres / horizontalLength);
  root.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(root);
  // Put the bottom of the car at local y=0.
  root.position.y -= scaledBox.min.y;
  // Most vehicle assets face either +Z or -Z; this is a temporary default.
  root.rotation.y = Math.PI;
  root.updateMatrixWorld(true);
}

function addFallbackCar(parent: THREE.Group) {
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.65, 4.7), new THREE.MeshStandardMaterial({ color: 0xff4b1f, metalness: 0.45, roughness: 0.25 }));
  body.position.y = 0.55;
  parent.add(body);
  const cockpit = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.45, 1.15), new THREE.MeshStandardMaterial({ color: 0x111318, metalness: 0.3, roughness: 0.2 }));
  cockpit.position.set(0, 0.98, 0.25);
  parent.add(cockpit);
  for (const x of [-1, 1]) for (const z of [-1.45, 1.45]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.28, 20), new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.85 }));
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(x, 0.38, z);
    parent.add(wheel);
  }
}

function updateGround(dt: number) {
  if (!car || groundMeshes.length === 0) return;
  const origin = car.position.clone().add(new THREE.Vector3(0, 80, 0));
  raycaster.set(origin, down);
  raycaster.far = 250;
  const hit = raycaster.intersectObjects(groundMeshes, true)[0];
  if (hit) {
    const targetY = hit.point.y + 0.08;
    car.position.y = THREE.MathUtils.damp(car.position.y, targetY, 18, dt);
    grounded = true;
  } else {
    grounded = false;
  }
}

function resetCar() {
  if (!car) return;
  car.position.copy(CONFIG.spawn);
  car.position.y += 1;
  heading = CONFIG.spawnHeading;
  car.rotation.set(0, heading, 0);
  speed = 0;
  steering = 0;
  velocity.set(0, 0, 0);
}

function updatePhysics(dt: number) {
  if (!car) return;
  const throttle = Number(keys.has('KeyW') || keys.has('ArrowUp'));
  const brake = Number(keys.has('KeyS') || keys.has('ArrowDown'));
  const steerInput = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'));
  const handbrake = keys.has('Space');

  const accel = throttle * CONFIG.acceleration;
  if (brake) speed = THREE.MathUtils.damp(speed, speed > 0 ? 0 : -CONFIG.maxReverseSpeed, CONFIG.braking / 10, dt);
  else if (accel) speed += accel * dt;
  else speed = THREE.MathUtils.damp(speed, 0, CONFIG.rollingResistance + Math.abs(speed) * CONFIG.drag, dt);

  speed = THREE.MathUtils.clamp(speed, -CONFIG.maxReverseSpeed, CONFIG.maxForwardSpeed);
  const speedFactor = THREE.MathUtils.clamp(Math.abs(speed) / 8, 0, 1);
  const targetSteer = steerInput * CONFIG.steeringRate * THREE.MathUtils.lerp(0.35, 1, speedFactor);
  steering = THREE.MathUtils.damp(steering, targetSteer, 7, dt);
  const gripFactor = handbrake ? 0.28 : 1;
  heading += steering * (speed / 18) * dt * gripFactor;

  carForward.set(Math.sin(heading), 0, Math.cos(heading));
  velocity.copy(carForward).multiplyScalar(speed);
  car.position.addScaledVector(velocity, dt);
  car.rotation.y = heading;

  // Basic world-edge safety collision until real Monza road-edge colliders are authored.
  const radius = CONFIG.safetyBounds;
  if (Math.abs(car.position.x) > radius || Math.abs(car.position.z) > radius) {
    car.position.x = THREE.MathUtils.clamp(car.position.x, -radius, radius);
    car.position.z = THREE.MathUtils.clamp(car.position.z, -radius, radius);
    speed *= -0.18;
    setStatus('BOUNDARY');
  } else {
    setStatus(offTrack ? 'OFF TRACK' : 'READY');
  }
  if (handbrake) speed *= Math.max(0, 1 - 1.8 * dt);
}

function updateCamera(dt: number) {
  if (!car) return;
  carForward.set(Math.sin(heading), 0, Math.cos(heading));
  desiredCamera.copy(car.position).addScaledVector(carForward, -11).add(new THREE.Vector3(0, 5.5, 0));
  camera.position.lerp(desiredCamera, 1 - Math.exp(-4.5 * dt));
  cameraTarget.copy(car.position).add(new THREE.Vector3(0, 1.1, 0));
  camera.lookAt(cameraTarget);
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.04);
  elapsed += dt;
  updatePhysics(dt);
  updateGround(dt);
  updateCamera(dt);
  renderer.render(scene, camera);
  speedReadout.textContent = String(Math.round(Math.abs(speed) * 3.6));
  gearReadout.textContent = speed < -0.5 ? 'R' : speed < 0.5 ? 'N' : String(Math.min(8, Math.max(1, Math.floor(Math.abs(speed) / 12) + 1)));
}

async function loadAssets() {
  try {
    const gltf = await loader.loadAsync(ASSETS.track);
    track = gltf.scene;
    track.updateMatrixWorld(true);
    scene.add(track);
    track.traverse(object => {
      if ((object as THREE.Mesh).isMesh) {
        const mesh = object as THREE.Mesh;
        mesh.frustumCulled = true;
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        if (mesh.material) {
          const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const material of materials) {
            if ('roughness' in material) (material as THREE.MeshStandardMaterial).roughness = Math.max(0.65, (material as THREE.MeshStandardMaterial).roughness);
          }
        }
        groundMeshes.push(mesh);
      }
    });
    const bounds = new THREE.Box3().setFromObject(track);
    const centre = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    CONFIG.spawn.set(centre.x, bounds.min.y + 2, centre.z);
    CONFIG.safetyBounds = Math.max(size.x, size.z) * 0.48;
    scene.add(new THREE.GridHelper(Math.max(size.x, size.z), 40, 0x4c555d, 0x303840));
    setStatus('TRACK LOADED');

    try {
      const carGltf = await loader.loadAsync(ASSETS.car);
      car = new THREE.Group();
      carVisual = carGltf.scene;
      normaliseCar(carVisual as THREE.Group);
      car.add(carVisual);
    } catch (carError) {
      console.warn('Car GLB unavailable; using a temporary placeholder.', carError);
      car = new THREE.Group();
      addFallbackCar(car);
      showError('Car model not found at /models/apex-car.glb. Showing a temporary placeholder until you add the GLB.');
    }
    scene.add(car);
    resetCar();
    loading.classList.add('hidden');
    setStatus('READY');
  } catch (trackError) {
    console.error(trackError);
    loading.classList.add('hidden');
    showError('Could not load /models/monza.glb. Put the Monza GLB in public/models/monza.glb, then refresh. A local placeholder scene is shown only if you add the track file.');
    setStatus('NO TRACK');
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(500, 500), new THREE.MeshStandardMaterial({ color: 0x35433a }));
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);
    car = new THREE.Group();
    addFallbackCar(car);
    scene.add(car);
    resetCar();
  }
}

window.addEventListener('keydown', event => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
  keys.add(event.code);
  if (event.code === 'KeyR') resetCar();
});
window.addEventListener('keyup', event => keys.delete(event.code));
window.addEventListener('blur', () => keys.clear());
window.addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
});

loadAssets();
animate();
