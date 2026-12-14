import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VehiclePhysics } from './physics';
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
const trackInput=document.querySelector<HTMLInputElement>('#track-file')!;
const carInput=document.querySelector<HTMLInputElement>('#car-file')!;
const uploadPanel=document.querySelector<HTMLDivElement>('#uploads')!;
const uploadToggle=document.querySelector<HTMLButtonElement>('#upload-toggle')!;
const trackName=document.querySelector<HTMLElement>('#track-name')!;
const carName=document.querySelector<HTMLElement>('#car-name')!;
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
const physics = new VehiclePhysics();
const raycaster = new THREE.Raycaster();
const down = new THREE.Vector3(0, -1, 0);
const worldUp = new THREE.Vector3(0, 1, 0);
const keys = new Set<string>();
let track: THREE.Group | null = null;
let car: THREE.Group | null = null;
let carVisual: THREE.Object3D | null = null;
let groundMeshes: THREE.Mesh[] = [];
let heading = CONFIG.spawnHeading;
let grounded = false;
let offTrack = false;
let elapsed = 0;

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
  physics.reset(CONFIG.spawn.x,CONFIG.spawn.z,heading);
}

function updatePhysics(dt:number){
 if(!car)return;
 const input={throttle:Number(keys.has('KeyW')||keys.has('ArrowUp')),brake:Number(keys.has('KeyS')||keys.has('ArrowDown')),steer:Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft')),handbrake:keys.has('Space')};
 physics.step(input,dt);const s=physics.state;
 car.position.x=s.x;car.position.z=s.z;car.rotation.y=s.yaw;heading=s.yaw;
 const b=CONFIG.safetyBounds;
 if(Math.abs(s.x)>b||Math.abs(s.z)>b){s.x=THREE.MathUtils.clamp(s.x,-b,b);s.z=THREE.MathUtils.clamp(s.z,-b,b);s.speed*=-.15;setStatus('WORLD LIMIT');}
 else setStatus(grounded?'READY':'AIRBORNE');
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
  speedReadout.textContent = String(Math.round(Math.abs(physics.state.speed) * 3.6));
  gearReadout.textContent = physics.state.speed < -0.5 ? 'R' : String(physics.state.gear);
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
    trackName.textContent='TRACK: '+(track.userData.fileName||'Monza GLB');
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
    carName.textContent='CAR: '+(car.userData.fileName||'Car GLB');
    resetCar();
    loading.classList.remove('visible');
    setStatus('READY');
  } catch (trackError) {
    console.error(trackError);
    loading.classList.remove('visible');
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

function parseLocalModel(file:File):Promise<THREE.Group>{return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(new Error('Could not read file'));reader.onload=()=>loader.parse(reader.result as ArrayBuffer,'',g=>{g.scene.userData.fileName=file.name;resolve(g.scene);},reject);reader.readAsArrayBuffer(file);});}
async function uploadTrack(file:File){try{const root=await parseLocalModel(file);if(track)scene.remove(track);track=root;root.updateMatrixWorld(true);const bounds=new THREE.Box3().setFromObject(root),centre=bounds.getCenter(new THREE.Vector3()),size=bounds.getSize(new THREE.Vector3());CONFIG.spawn.set(centre.x,bounds.min.y+2,centre.z);CONFIG.safetyBounds=Math.max(size.x,size.z)*.48;groundMeshes=[];root.traverse(o=>{const m=o as THREE.Mesh;if(m.isMesh)groundMeshes.push(m);});scene.add(root);trackName.textContent='TRACK: '+file.name;resetCar();setStatus('TRACK LOADED');}catch(e){showError('Track upload failed: '+String(e));}}
async function uploadCar(file:File){try{const root=await parseLocalModel(file);if(car)scene.remove(car);car=new THREE.Group();carVisual=root;normaliseCar(root);car.add(root);scene.add(car);carName.textContent='CAR: '+file.name;resetCar();setStatus('CAR LOADED');}catch(e){showError('Car upload failed: '+String(e));}}
uploadToggle.addEventListener('click',()=>{uploadPanel.classList.toggle('open');uploadToggle.setAttribute('aria-expanded',String(uploadPanel.classList.contains('open')));});
trackInput.addEventListener('change',()=>{const f=trackInput.files?.[0];if(f)void uploadTrack(f);});
carInput.addEventListener('change',()=>{const f=carInput.files?.[0];if(f)void uploadCar(f);});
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


let gameStarted = false;
const intro = document.querySelector<HTMLElement>('#intro')!;
const home = document.querySelector<HTMLElement>('#home')!;
const raceButton = document.querySelector<HTMLButtonElement>('#race-button')!;
const skipIntro = document.querySelector<HTMLButtonElement>('#skip-intro')!;
const backHome = document.querySelector<HTMLButtonElement>('#back-home')!;
const hud = document.querySelector<HTMLElement>('#hud')!;
const help = document.querySelector<HTMLElement>('#help')!;
const uploadButton = document.querySelector<HTMLButtonElement>('#upload-toggle')!;
const loadingOverlay = document.querySelector<HTMLElement>('#loading')!;
const panelModal = document.querySelector<HTMLElement>('#panel-modal')!;
const panelTitle = document.querySelector<HTMLElement>('#panel-title')!;
const panelDescription = document.querySelector<HTMLElement>('#panel-description')!;

function revealHome() {
  intro.classList.add('exit');
  home.classList.add('visible');
}
const introTimer = window.setTimeout(revealHome, 3100);
skipIntro.addEventListener('click', () => { window.clearTimeout(introTimer); revealHome(); });

const panelCopy: Record<string, [string, string]> = {
  garage: ['THE GARAGE', 'Your cars, liveries, setups and team equipment will live here. The garage is planned for a future update.'],
  circuits: ['CIRCUITS', 'Monza is our first circuit. More tracks will be added as the simulator develops.'],
  'time-trial': ['TIME TRIAL', 'Set a lap, chase a personal best and compare your pace. The timing system is planned for a future update.'],
  settings: ['SETTINGS', 'Graphics, audio, controls and accessibility options will be added here.'],
  weekend: ['RACE WEEKEND', 'Practice, qualifying and race sessions will be built on top of the driving foundation.'],
  about: ['TEAM PINEAPPLE', 'APEX GP is an independent browser-based racing simulator, built step by step by Team Pineapple.']
};
function openPanel(key: string) {
  if (key === 'home') return;
  const copy = panelCopy[key] ?? ['COMING SOON', 'This part of the experience is being built.'];
  panelTitle.textContent = copy[0];
  panelDescription.textContent = copy[1];
  panelModal.classList.add('open');
}
document.querySelectorAll<HTMLButtonElement>('[data-panel]').forEach(button => {
  button.addEventListener('click', () => openPanel(button.dataset.panel ?? ''));
});
document.querySelector<HTMLButtonElement>('#about-button')!.addEventListener('click', () => openPanel('about'));
document.querySelector<HTMLButtonElement>('#panel-close')!.addEventListener('click', () => panelModal.classList.remove('open'));
panelModal.addEventListener('click', event => { if (event.target === panelModal) panelModal.classList.remove('open'); });

async function enterCircuit() {
  if (gameStarted) {
    home.classList.remove('visible');
    canvas.classList.add('active');
    hud.style.display = 'flex';
    help.style.display = 'block';
    uploadButton.style.display = 'block';
    backHome.classList.add('visible');
    return;
  }
  gameStarted = true;
  home.classList.remove('visible');
  panelModal.classList.remove('open');
  canvas.classList.add('active');
  hud.style.display = 'flex';
  help.style.display = 'block';
  uploadButton.style.display = 'block';
  backHome.classList.add('visible');
  loadingOverlay.classList.add('visible');
  await loadAssets();
  animate();
}
raceButton.addEventListener('click', () => { void enterCircuit(); });
backHome.addEventListener('click', () => {
  home.classList.add('visible');
  canvas.classList.remove('active');
  hud.style.display = 'none';
  help.style.display = 'none';
  uploadButton.style.display = 'none';
  backHome.classList.remove('visible');
  uploadPanel.classList.remove('open');
});

