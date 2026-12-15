import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VehiclePhysics } from './physics';
import './style.css';

const ASSETS = { track: `${import.meta.env.BASE_URL}models/monza.glb`, car: `${import.meta.env.BASE_URL}models/apex-car.glb` };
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

const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25));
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
const barrierColliders: THREE.Box3[] = [];
let heading = CONFIG.spawnHeading;
let grounded = false;
let offTrack = false;
let elapsed = 0;
let groundCheckFrame = 0;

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
  // Keep the imported car aligned with the simulator's +Z forward axis.
  // A 180-degree visual-only rotation made W drive opposite the visible nose.
  root.rotation.y = 0;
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

function addGrassDetail(mesh: THREE.Mesh) {
  const geometry = mesh.geometry;
  const position = geometry.getAttribute('position');
  if (!position || position.count < 3) return;
  const index = geometry.getIndex();
  const triangleCount = Math.floor((index ? index.count : position.count) / 3);
  if (!triangleCount) return;

  // Build an area-weighted triangle sampler. This distributes blades over the
  // actual surface instead of clustering them at existing vertices.
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const ab = new THREE.Vector3(), ac = new THREE.Vector3(), normal = new THREE.Vector3();
  const triangles: Array<{ ia:number; ib:number; ic:number; cumulative:number }> = [];
  let totalArea = 0;
  for (let t=0; t<triangleCount; t++) {
    const ia=index ? index.getX(t*3) : t*3;
    const ib=index ? index.getX(t*3+1) : t*3+1;
    const ic=index ? index.getX(t*3+2) : t*3+2;
    a.fromBufferAttribute(position,ia); b.fromBufferAttribute(position,ib); c.fromBufferAttribute(position,ic);
    ab.subVectors(b,a); ac.subVectors(c,a);
    const area=ab.cross(ac).length()*.5;
    if (area < .015) continue;
    totalArea += area;
    triangles.push({ia,ib,ic,cumulative:totalArea});
  }
  if (!triangles.length || totalArea < 2) return;

  const bladeVertices = new Float32Array([
    0,0,0,  -0.035,0.18,0.012,  0.008,0.52,0,
    0,0,0,   0.008,0.52,0,      0.035,0.16,-0.01,
    0,0,0,   0.035,0.16,-0.01,  0.018,0.34,0.025
  ]);
  const bladeGeometry = new THREE.BufferGeometry();
  bladeGeometry.setAttribute('position',new THREE.BufferAttribute(bladeVertices,3));
  bladeGeometry.computeVertexNormals();
  const bladeMaterial = new THREE.MeshStandardMaterial({
    color:0xffffff, roughness:1, side:THREE.DoubleSide, vertexColors:true
  });
  const density = Math.min(30000, Math.max(4000, Math.floor(totalArea*3.5)));
  const blades = new THREE.InstancedMesh(bladeGeometry,bladeMaterial,density);
  blades.name = 'APEX_PROCEDURAL_GRASS';
  blades.frustumCulled = true;
  const up=new THREE.Vector3(0,1,0), p=new THREE.Vector3(), n=new THREE.Vector3();
  const normalMatrix=new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  const q=new THREE.Quaternion(), twist=new THREE.Quaternion();
  const scale=new THREE.Vector3(), matrix=new THREE.Matrix4(), color=new THREE.Color();
  const normalAttr=geometry.getAttribute('normal');
  let placed=0, attempts=0;
  while(placed<density && attempts<density*5) {
    attempts++;
    const pick=Math.random()*totalArea;
    let lo=0,hi=triangles.length-1;
    while(lo<hi){const mid=(lo+hi)>>1;if(triangles[mid].cumulative<pick)lo=mid+1;else hi=mid;}
    const tri=triangles[lo];
    const r1=Math.sqrt(Math.random()),r2=Math.random();
    const wa=1-r1,wb=r1*(1-r2),wc=r1*r2;
    a.fromBufferAttribute(position,tri.ia); b.fromBufferAttribute(position,tri.ib); c.fromBufferAttribute(position,tri.ic);
    p.copy(a).multiplyScalar(wa).addScaledVector(b,wb).addScaledVector(c,wc);
    if(normalAttr) {
      n.fromBufferAttribute(normalAttr,tri.ia).multiplyScalar(wa)
        .addScaledVector(b.fromBufferAttribute(normalAttr,tri.ib),wb)
        .addScaledVector(c.fromBufferAttribute(normalAttr,tri.ic),wc).normalize();
    } else {
      ab.subVectors(b,a); ac.subVectors(c,a); n.crossVectors(ab,ac).normalize();
    }
    n.applyMatrix3(normalMatrix).normalize();
    if(n.y<0.76) continue;
    p.applyMatrix4(mesh.matrixWorld).addScaledVector(n,0.025);
    q.setFromUnitVectors(up,n);
    twist.setFromAxisAngle(up,Math.random()*Math.PI*2);
    q.multiply(twist);
    const height=.62+Math.random()*.9;
    const width=.65+Math.random()*.9;
    scale.set(width,height,width);
    matrix.compose(p,q,scale);
    blades.setMatrixAt(placed,matrix);
    const hue=.205+Math.random()*.075;
    const sat=.42+Math.random()*.35;
    const light=.19+Math.random()*.22;
    color.setHSL(hue,sat,light);
    if(Math.random()<.12) color.offsetHSL(-.025,.05,-.035);
    blades.setColorAt(placed,color);
    placed++;
  }
  blades.count=placed;
  blades.instanceMatrix.needsUpdate=true;
  if(blades.instanceColor) blades.instanceColor.needsUpdate=true;
  if(placed) scene.add(blades);
}

function isGrassSurface(mesh: THREE.Mesh, materials: THREE.Material[]) {
  const names=(mesh.name+' '+materials.map(m=>m.name+' '+((m as THREE.MeshStandardMaterial).map?.name ?? '')).join(' ')).toLowerCase();
  if(/grass|turf|meadow|field|lawn|vegetation|landscape|terrain|verge|greenbelt|groundcover/.test(names)) return true;
  if(/road|asphalt|tarmac|track|kerb|curb|building|grandstand|pit.?lane|concrete|barrier|wall/.test(names)) return false;
  // Sketchfab exports often give the grass/terrain mesh a generic object name.
  // Detect broad, shallow terrain meshes even when their material is textured.
  mesh.geometry.computeBoundingBox();
  const bounds=mesh.geometry.boundingBox;
  if(bounds) {
    const size=bounds.getSize(new THREE.Vector3());
    if(size.x>80 && size.z>80 && size.y<18) return true;
  }
  return materials.some(m=>{
    const mat=m as THREE.MeshStandardMaterial;
    if(!mat.color) return false;
    const hsl={h:0,s:0,l:0}; mat.color.getHSL(hsl);
    return hsl.h>.19 && hsl.h<.43 && hsl.s>.16 && hsl.l>.08 && hsl.l<.72;
  });
}

function addBarrierCollider(mesh: THREE.Mesh) {
  const label=(mesh.name+' '+(Array.isArray(mesh.material)?mesh.material:[mesh.material]).map(m=>m.name).join(' ')).toLowerCase();
  mesh.geometry.computeBoundingBox();
  if(!mesh.geometry.boundingBox) return;
  const bounds=mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
  const size=bounds.getSize(new THREE.Vector3());
  if(size.x>180 || size.z>180 || size.y>35 || (size.x<.08 && size.z<.08)) return;

  const namedObstacle=/barrier|armco|guard.?rail|fence|wall|tyre.?barrier|tire.?barrier|obstacle|curb|kerb/.test(label);
  // Exported GLBs often contain unnamed guardrails and trackside objects.
  // Include compact, upright meshes as collision proxies while excluding
  // broad, nearly-flat road/terrain surfaces.
  const uprightObstacle=size.y>.3 && size.y<18 &&
    Math.min(size.x,size.z)<2.8 && Math.max(size.x,size.z)<180;
  if(!namedObstacle && !uprightObstacle) return;
  barrierColliders.push(bounds);
}

function resolveTrackCollisions(state: {x:number;z:number;speed:number;lateralSpeed:number;yawRate:number}) {
  const radius=1.45;
  for(const bounds of barrierColliders) {
    if(car && (car.position.y+1.2<bounds.min.y || car.position.y-0.5>bounds.max.y)) continue;
    const minX=bounds.min.x-radius, maxX=bounds.max.x+radius;
    const minZ=bounds.min.z-radius, maxZ=bounds.max.z+radius;
    if(state.x<minX || state.x>maxX || state.z<minZ || state.z>maxZ) continue;
    const distances=[
      {d:Math.abs(state.x-minX),axis:'x',v:minX-.03},
      {d:Math.abs(maxX-state.x),axis:'x',v:maxX+.03},
      {d:Math.abs(state.z-minZ),axis:'z',v:minZ-.03},
      {d:Math.abs(maxZ-state.z),axis:'z',v:maxZ+.03}
    ].sort((u,v)=>u.d-v.d);
    const edge=distances[0];
    if(edge.axis==='x') state.x=edge.v; else state.z=edge.v;
    state.speed*=-.16;
    state.lateralSpeed*=.18;
    state.yawRate*=.25;
    setStatus('BARRIER CONTACT');
  }
}
function updateGround(dt: number) {
  // Ground raycasts are expensive on this detailed circuit; update at 1/4 render rate.
  if (++groundCheckFrame % 4 !== 0) return;
  if (!car || groundMeshes.length === 0) {
    grounded = false;
    return;
  }

  // Cast from well above the car and accept the nearest surface below it.
  // Some imported Blender meshes have flipped normals; requiring an upward
  // normal incorrectly labelled the car airborne even when the ray hit ground.
  const origin = car.position.clone().add(new THREE.Vector3(0, 500, 0));
  raycaster.set(origin, down);
  raycaster.far = 1200;
  const hits = raycaster.intersectObjects(groundMeshes, false);
  const normalMatrix = new THREE.Matrix3();
  const hit = hits.find(candidate => {
    if (candidate.point.y > car!.position.y + 3) return false;
    // Ignore walls, fences and vertical scenery. Absolute Y accepts imported
    // surfaces whose Blender normals were flipped without treating walls as ground.
    if (!candidate.face) return false;
    normalMatrix.getNormalMatrix(candidate.object.matrixWorld);
    const normal = candidate.face.normal.clone().applyMatrix3(normalMatrix).normalize();
    return Math.abs(normal.y) > 0.58;
  });

  if (hit) {
    const targetY = hit.point.y + 0.12;
    const gap = car.position.y - targetY;
    // Snap on initial contact / recovery; smooth only small suspension movement.
    if (gap > 8 || gap < -2) car.position.y = targetY;
    else car.position.y = THREE.MathUtils.damp(car.position.y, targetY, 24, dt);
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
 const input={throttle:Number(keys.has('KeyW')||keys.has('ArrowUp')),brake:Number(keys.has('KeyS')||keys.has('ArrowDown')),steer:Number(keys.has('KeyA')||keys.has('ArrowLeft'))-Number(keys.has('KeyD')||keys.has('ArrowRight')),handbrake:keys.has('Space')};
 physics.step(input,dt);const s=physics.state;
 resolveTrackCollisions(s);
 car.position.x=s.x;car.position.z=s.z;car.rotation.y=s.yaw;heading=s.yaw;
 const b=CONFIG.safetyBounds;
 if(Math.abs(s.x)>b||Math.abs(s.z)>b){s.x=THREE.MathUtils.clamp(s.x,-b,b);s.z=THREE.MathUtils.clamp(s.z,-b,b);s.speed*=-.15;setStatus('WORLD LIMIT');}
 else setStatus('READY');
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
  if (car && !offTrack) setStatus(grounded ? 'ON TRACK' : 'AIRBORNE');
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
          const grassKey = `${mesh.name} ${materials.map(material => material.name).join(' ')}`.toLowerCase();
          // Procedural grass blades disabled; retain the track model's original ground materials.
          addBarrierCollider(mesh);
          for (const material of materials) {
            const standard = material as THREE.MeshStandardMaterial;
            const key = `${mesh.name} ${material.name}`.toLowerCase().replace(/[._-]\\d+/g, '').replace(/[_-]+/g, ' ');
            // Preserve authored image textures. For untextured GLB materials,
            // recover useful track colours from either the mesh or material name.
            if (!standard.map && 'color' in material) {
              let fallback: number | undefined;
              if (/asphalt|tarmac|road surface|track surface|racing line/.test(key)) fallback = 0x343638;
              else if (/grass|turf|foliage|field|forest|terrain|landscape|verge|greenbelt/.test(key)) fallback = 0x315b2b;
              else if (/gravel|sand|runoff|dirt|earth/.test(key)) fallback = 0xa18f70;
              else if (/concrete|pit lane|paddock|cement/.test(key)) fallback = 0x777b7d;
              else if (/kerb|curb/.test(key)) fallback = 0xb9b9b9;
              else if (/barrier|armco|guardrail|steel/.test(key)) fallback = 0x777e83;
              else if (/bark|trunk|wood/.test(key)) fallback = 0x3d2a1b;
              if (fallback !== undefined) standard.color.setHex(fallback);
            }
            if ('roughness' in material) standard.roughness = Math.max(0.65, standard.roughness);
            // Double-sided raycasts let ground detection work with flipped Blender normals.
            material.side = THREE.DoubleSide;
            material.needsUpdate = true;
          }
        }
        // All track meshes remain available to ground raycasts; barrier meshes also
        // receive dedicated collision proxies above.
        groundMeshes.push(mesh);
      }
    });
    const bounds = new THREE.Box3().setFromObject(track);
    const centre = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    const spawnMarker = track.getObjectByName('SPAWN_PLAYER');
    if (spawnMarker) {
      spawnMarker.updateMatrixWorld(true);
      const markerPosition = new THREE.Vector3();
      const markerRotation = new THREE.Quaternion();
      spawnMarker.getWorldPosition(markerPosition);
      spawnMarker.getWorldQuaternion(markerRotation);
      const markerForward = new THREE.Vector3(0, 0, -1).applyQuaternion(markerRotation).normalize();
      CONFIG.spawn.copy(markerPosition);
      CONFIG.spawnHeading = Math.atan2(markerForward.x, markerForward.z);
      console.info('[APEX GP] Spawn marker found:', CONFIG.spawn.toArray(), 'heading:', CONFIG.spawnHeading);
      setStatus('SPAWN MARKER FOUND');
    } else {
      CONFIG.spawn.set(centre.x, bounds.min.y + 2, centre.z);
      console.warn('[APEX GP] SPAWN_PLAYER marker not found. Using temporary track-bounds centre; this is not a confirmed grid position.');
      showError('Temporary spawn position. Add a Blender Empty named SPAWN_PLAYER to place the car accurately.');
      setStatus('TEMPORARY SPAWN');
    }
    CONFIG.safetyBounds = Math.max(size.x, size.z) * 0.48;
    console.info('[APEX GP] Track bounds:', { min: bounds.min.toArray(), max: bounds.max.toArray(), size: size.toArray() });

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
      showError('Car model missing. Add public/models/apex-car.glb to the repository.');
    }
    scene.add(car);
    resetCar();
    loading.classList.remove('visible');
    setStatus('READY');
  } catch (trackError) {
    console.error(trackError);
    loading.classList.remove('visible');
    showError('Monza model missing. Add public/models/monza.glb to the repository and reload.');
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
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25));
});


let gameStarted = false;
const intro = document.querySelector<HTMLElement>('#intro')!;
const home = document.querySelector<HTMLElement>('#home')!;
const raceButton = document.querySelector<HTMLButtonElement>('#race-button')!;
const skipIntro = document.querySelector<HTMLButtonElement>('#skip-intro')!;
const backHome = document.querySelector<HTMLButtonElement>('#back-home')!;
const hud = document.querySelector<HTMLElement>('#hud')!;
const help = document.querySelector<HTMLElement>('#help')!;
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
      backHome.classList.add('visible');
    return;
  }
  gameStarted = true;
  home.classList.remove('visible');
  panelModal.classList.remove('open');
  canvas.classList.add('active');
  hud.style.display = 'flex';
  help.style.display = 'block';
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
  backHome.classList.remove('visible');
});

