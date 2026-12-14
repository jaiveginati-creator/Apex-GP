import {
  ACESFilmicToneMapping,
  AmbientLight,
  Color,
  DirectionalLight,
  Fog,
  PerspectiveCamera,
  PCFSoftShadowMap,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three';
import { Input } from './Input';
import { getEffectivePixelRatio, MAXIMUM_QUALITY } from './QualityProfile';

export class ApexGame {
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(55, 1, 0.1, 10000);
  private readonly input = new Input();
  private readonly renderer: WebGLRenderer;
  private readonly viewport: HTMLDivElement;
  private readonly resizeObserver: ResizeObserver;
  private frameHandle = 0;
  private previousTime = 0;
  private running = false;

  constructor(private readonly root: HTMLDivElement) {
    this.root.className = 'apex-shell';
    this.root.innerHTML = `
      <main class="apex-viewport" aria-label="Apex GP 3D viewport"></main>
      <div class="apex-vignette"></div>
      <header class="apex-topbar">
        <div class="apex-brand">
          <div class="apex-wordmark">APEX GP</div>
          <div class="apex-subtitle">Next-generation racing simulation</div>
        </div>
        <div class="apex-status"><span class="apex-status-dot"></span><span>Engine online</span></div>
      </header>
      <footer class="apex-footer">
        <div class="apex-build"><span>Development build 001</span><strong>RENDERING FOUNDATION</strong></div>
        <div class="apex-hint">MAXIMUM GRAPHICS PROFILE<br />LOCAL SIMULATION CORE</div>
      </footer>
    `;

    const viewport = this.root.querySelector<HTMLDivElement>('.apex-viewport');
    if (!viewport) throw new Error('Apex GP viewport could not be created.');
    this.viewport = viewport;

    this.renderer = new WebGLRenderer({
      alpha: false,
      antialias: MAXIMUM_QUALITY.antialias,
      powerPreference: 'high-performance',
      stencil: false,
      depth: true,
    });

    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = MAXIMUM_QUALITY.shadows;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    this.renderer.setPixelRatio(getEffectivePixelRatio(MAXIMUM_QUALITY));
    this.renderer.setClearColor(new Color('#080a0d'), 1);
    this.renderer.domElement.setAttribute('aria-label', 'Apex GP 3D simulation view');
    this.viewport.appendChild(this.renderer.domElement);

    this.camera.position.set(0, 5, 14);
    this.camera.lookAt(0, 0, 0);

    this.scene.background = new Color('#080a0d');
    this.scene.fog = new Fog('#080a0d', 180, 1600);

    const ambient = new AmbientLight(0xc7d5e8, 0.55);
    this.scene.add(ambient);

    const keyLight = new DirectionalLight(0xfff1df, 3.2);
    keyLight.position.set(-40, 80, 35);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(
      MAXIMUM_QUALITY.shadowMapSize,
      MAXIMUM_QUALITY.shadowMapSize,
    );
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 300;
    keyLight.shadow.camera.left = -100;
    keyLight.shadow.camera.right = 100;
    keyLight.shadow.camera.top = 100;
    keyLight.shadow.camera.bottom = -100;
    keyLight.shadow.bias = -0.00015;
    this.scene.add(keyLight);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.viewport);
    this.resize();
  }

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.previousTime = performance.now();
    this.frameHandle = requestAnimationFrame(this.frame);
  }

  private readonly frame = (time: number): void => {
    if (!this.running) return;
    const deltaSeconds = Math.min((time - this.previousTime) / 1000, 0.05);
    this.previousTime = time;

    this.update(deltaSeconds);
    this.renderer.render(this.scene, this.camera);
    this.frameHandle = requestAnimationFrame(this.frame);
  };

  private update(_deltaSeconds: number): void {
    // Simulation systems will be registered here. Input is centralised from day one.
    void this.input;
  }

  private resize(): void {
    const width = Math.max(1, this.viewport.clientWidth);
    const height = Math.max(1, this.viewport.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(getEffectivePixelRatio(MAXIMUM_QUALITY));
    this.renderer.setSize(width, height, false);
  }

  dispose(): void {
    this.running = false;
    cancelAnimationFrame(this.frameHandle);
    this.resizeObserver.disconnect();
    this.input.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
