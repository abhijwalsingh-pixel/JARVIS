import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  type HologramSubjectId,
  type PhysicsParams,
  type TelemetrySnapshot,
  computeTelemetry,
  computeThermalColorHex,
  computeTrajectoryCurve,
  resolveThemeHex,
} from '../simulation/physics';

export interface EngineCallbacks {
  onTelemetry?: (snapshot: TelemetrySnapshot) => void;
  onWebGLStatus?: (status: { available: boolean; isSoftwareGl: boolean; message?: string }) => void;
}

interface ExplodablePart {
  object: THREE.Object3D;
  basePos: THREE.Vector3;
  explodeOffset: THREE.Vector3;
}

function detectSoftwareWebGL(): { available: boolean; isSoftwareGl: boolean; reason?: string } {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { available: false, isSoftwareGl: false, reason: 'No DOM environment' };
  }
  const probe = document.createElement('canvas');
  const gl = (probe.getContext('webgl2') ||
    probe.getContext('webgl')) as WebGLRenderingContext | WebGL2RenderingContext | null;
  if (!gl) {
    return { available: false, isSoftwareGl: false, reason: 'WebGL is unavailable in this browser.' };
  }
  const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
  const rendererStr = debugExt ? String(gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL)) : '';
  const isSoftwareGl = /SwiftShader|llvmpipe|Software Rasterizer|Apple Paravirtual/i.test(rendererStr);
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return { available: true, isSoftwareGl };
}

function createFresnelMaterial(hexColor: string, opacity = 0.42): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(hexColor) },
      uTime: { value: 0 },
      uOpacity: { value: opacity },
    },
    vertexShader: `
      varying vec3 vNormalWorld;
      varying vec3 vViewDir;
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vNormalWorld = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uTime;
      uniform float uOpacity;
      varying vec3 vNormalWorld;
      varying vec3 vViewDir;
      varying vec3 vWorldPos;
      void main() {
        float fresnel = pow(1.0 - max(dot(normalize(vNormalWorld), normalize(vViewDir)), 0.0), 2.35);
        float scan = 0.85 + 0.15 * sin(vWorldPos.y * 26.0 - uTime * 3.8);
        float alpha = clamp(fresnel * uOpacity * 1.45 * scan + 0.04, 0.03, 0.82);
        gl_FragColor = vec4(uColor * (0.95 + fresnel * 0.75) * scan, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

export class HologramEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls | null = null;
  private pmremGenerator: THREE.PMREMGenerator | null = null;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private resizeObserver: ResizeObserver | null = null;

  private isSoftwareGl = false;
  private disposed = false;
  private rafId: number | null = null;
  private timeoutId: number | null = null;
  private lastFrameMs = 0;
  private lastTelemetryEmitMs = 0;
  private simClockS = 0;

  private subjectId: HologramSubjectId = 'arc_reactor';
  private themeHex = '#00f0ff';
  private params: PhysicsParams;
  private paused = false;
  private exploded = false;
  private explodeProgress = 0;

  // Lighting & stage
  private hemiLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  private corePointLight: THREE.PointLight;

  private pedestalGroup: THREE.Group;
  private outerRingMesh: THREE.Mesh;
  private innerRingMesh: THREE.Mesh;
  private gridHelper: THREE.GridHelper;
  private particlePoints: THREE.Points;

  // Subject & dynamic physics overlays
  private subjectRoot: THREE.Group;
  private explodableParts: ExplodablePart[] = [];
  private accentMaterials: THREE.MeshStandardMaterial[] = [];
  private thermalMaterials: THREE.MeshStandardMaterial[] = [];
  private glassMaterials: THREE.MeshPhysicalMaterial[] = [];
  private fresnelMaterials: THREE.ShaderMaterial[] = [];

  // Per-subject animated refs
  private animatedWheels: THREE.Object3D[] = [];
  private reactorTurbine: THREE.Object3D | null = null;
  private reactorRings: THREE.Object3D[] = [];
  private exhaustPlume: THREE.Mesh | null = null;
  private heartChambers: THREE.Group | null = null;
  private flowTracers: { mesh: THREE.Mesh; curve: THREE.CatmullRomCurve3; offset: number }[] = [];
  private exosuitLeftArm: THREE.Group | null = null;
  private exosuitRightArm: THREE.Group | null = null;
  private stressFrameMat: THREE.MeshBasicMaterial | null = null;
  private windStreamers: THREE.Mesh[] = [];

  // Trajectory & velocity overlay
  private overlayGroup: THREE.Group;
  private trajectoryLine: THREE.Mesh | null = null;
  private trajectoryMaterial: THREE.MeshBasicMaterial;
  private trajectoryProbe: THREE.Mesh;
  private trajectoryCurve: THREE.CatmullRomCurve3 | null = null;
  private velocityShaft: THREE.Mesh;
  private velocityHead: THREE.Mesh;
  private velocityVectorGroup: THREE.Group;

  // Pre-allocated scratch math objects (zero per-frame GC)
  private readonly _colorBase = new THREE.Color('#00f0ff');
  private readonly _colorThermal = new THREE.Color('#00f0ff');
  private readonly _colorHot = new THREE.Color('#ff7a18');
  private readonly _vecA = new THREE.Vector3();
  private readonly _vecB = new THREE.Vector3();
  private readonly _upVec = new THREE.Vector3(0, 1, 0);
  private readonly _quat = new THREE.Quaternion();

  constructor(container: HTMLElement, initialParams: PhysicsParams, callbacks: EngineCallbacks = {}) {
    this.container = container;
    this.params = { ...initialParams };
    this.callbacks = callbacks;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x030811);
    this.scene.fog = new THREE.FogExp2(0x030811, 0.038);

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);
    this.camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 100);
    this.camera.position.set(4.8, 2.75, 5.8);

    // Three-point + thermal core lighting
    this.hemiLight = new THREE.HemisphereLight(0x9ee8ff, 0x07111f, 0.9);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
    this.keyLight.position.set(5.5, 8.0, 4.5);
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x00f0ff, 2.4);
    this.rimLight.position.set(-5.5, 4.0, -5.0);
    this.scene.add(this.rimLight);

    this.fillLight = new THREE.DirectionalLight(0x4b8bff, 0.85);
    this.fillLight.position.set(2.5, 1.8, -5.5);
    this.scene.add(this.fillLight);

    this.corePointLight = new THREE.PointLight(0x00f0ff, 3.2, 16, 1.4);
    this.corePointLight.position.set(0, 1.5, 0);
    this.scene.add(this.corePointLight);

    // Stage pedestal & ambient hologram field
    this.pedestalGroup = new THREE.Group();
    this.scene.add(this.pedestalGroup);

    const baseDiscMat = new THREE.MeshStandardMaterial({
      color: 0x071324,
      metalness: 0.82,
      roughness: 0.34,
    });
    const baseDisc = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 2.95, 0.1, 48), baseDiscMat);
    baseDisc.position.y = -0.05;
    this.pedestalGroup.add(baseDisc);

    const outerRingMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.65,
    });
    this.outerRingMesh = new THREE.Mesh(new THREE.TorusGeometry(2.68, 0.018, 12, 72), outerRingMat);
    this.outerRingMesh.rotation.x = Math.PI / 2;
    this.outerRingMesh.position.y = 0.015;
    this.pedestalGroup.add(this.outerRingMesh);

    const innerRingMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.45,
    });
    this.innerRingMesh = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.012, 12, 64), innerRingMat);
    this.innerRingMesh.rotation.x = Math.PI / 2;
    this.innerRingMesh.position.y = 0.02;
    this.pedestalGroup.add(this.innerRingMesh);

    this.gridHelper = new THREE.GridHelper(14, 24, 0x0f3b57, 0x071b2d);
    this.gridHelper.position.y = -0.09;
    this.pedestalGroup.add(this.gridHelper);

    // Restrained particle field
    const count = 140;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const angle = (i * 2.39996) % (Math.PI * 2);
      const radius = 2.0 + ((i * 17) % 100) * 0.04;
      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = 0.25 + ((i * 23) % 100) * 0.036;
      positions[i * 3 + 2] = Math.sin(angle) * radius;
    }
    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const particleMat = new THREE.PointsMaterial({
      color: 0x00f0ff,
      size: 0.045,
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.particlePoints = new THREE.Points(particleGeo, particleMat);
    this.scene.add(this.particlePoints);

    // Subject & physics overlay groups
    this.subjectRoot = new THREE.Group();
    this.scene.add(this.subjectRoot);

    this.overlayGroup = new THREE.Group();
    this.scene.add(this.overlayGroup);

    this.trajectoryMaterial = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.78,
    });
    this.trajectoryProbe = new THREE.Mesh(
      new THREE.SphereGeometry(0.085, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    this.overlayGroup.add(this.trajectoryProbe);

    this.velocityVectorGroup = new THREE.Group();
    const vecMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    this.velocityShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1, 10), vecMat);
    this.velocityShaft.position.y = 0.5;
    this.velocityHead = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.22, 12), vecMat);
    this.velocityHead.position.y = 1.1;
    this.velocityVectorGroup.add(this.velocityShaft, this.velocityHead);
    this.overlayGroup.add(this.velocityVectorGroup);

    this.initRenderer();
    this.buildSubject(this.subjectId);
    this.rebuildTrajectoryOverlay();
    this.applyColors();
    if (this.renderer) {
      this.controls?.update();
      this.renderer.render(this.scene, this.camera);
    }
    this.startLoop();
  }

  private initRenderer(): void {
    const probe = detectSoftwareWebGL();
    if (!probe.available) {
      this.callbacks.onWebGLStatus?.({
        available: false,
        isSoftwareGl: false,
        message: probe.reason ?? 'WebGL unavailable',
      });
      return;
    }

    this.isSoftwareGl = probe.isSoftwareGl;

    const renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      alpha: false,
      preserveDrawingBuffer: this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.shadowMap.enabled = false;

    const width = Math.max(this.container.clientWidth, 320);
    const height = Math.max(this.container.clientHeight, 240);
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.setAttribute('aria-label', 'J.A.R.V.I.S. 3D Hologram Viewport');

    this.container.innerHTML = '';
    this.container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      this.stopLoop();
    };
    const handleContextRestored = () => {
      if (!this.disposed) {
        this.startLoop();
      }
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = envTarget.texture;
    this.pmremGenerator = pmrem;
    this.envRenderTarget = envTarget;

    const controls = new OrbitControls(this.camera, renderer.domElement);
    controls.target.set(0, 1.45, 0);
    controls.enableDamping = !this.isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 2.6;
    controls.maxDistance = 12.5;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.update();

    this.renderer = renderer;
    this.controls = controls;

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.callbacks.onWebGLStatus?.({ available: true, isSoftwareGl: this.isSoftwareGl });
  }

  private handleResize(): void {
    if (!this.renderer || this.disposed) return;
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.controls?.update();
    this.renderer.render(this.scene, this.camera);
  }

  public setSubject(subjectId: HologramSubjectId): void {
    if (this.subjectId === subjectId) return;
    this.subjectId = subjectId;
    this.buildSubject(subjectId);
    this.rebuildTrajectoryOverlay();
    this.applyColors();
    if (this.renderer) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  public setThemeColor(hexInput: string): void {
    const resolved = resolveThemeHex(hexInput);
    if (this.themeHex === resolved) return;
    this.themeHex = resolved;
    this.applyColors();
    if (this.renderer) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  public setPhysicsParams(next: PhysicsParams): void {
    const prev = this.params;
    this.params = { ...next };
    const curveChanged =
      prev.velocity !== next.velocity ||
      prev.gravity !== next.gravity ||
      prev.mass !== next.mass ||
      prev.fieldStrength !== next.fieldStrength ||
      prev.dragStress !== next.dragStress ||
      prev.launchAngleDeg !== next.launchAngleDeg;
    if (curveChanged) {
      this.rebuildTrajectoryOverlay();
    }
    this.applyColors();
    if (this.renderer) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
  }

  public setExploded(exploded: boolean): void {
    this.exploded = exploded;
  }

  public resetView(): void {
    this.camera.position.set(4.8, 2.75, 5.8);
    if (this.controls) {
      this.controls.target.set(0, 1.45, 0);
      this.controls.update();
    }
  }

  public resetSimulation(): void {
    this.simClockS = 0;
    this.explodeProgress = 0;
    this.resetView();
    this.emitTelemetryNow();
  }

  public stepSimulation(dt = 0.25): void {
    this.advanceSimulation(dt);
    this.emitTelemetryNow();
  }

  private clearSubjectRoot(): void {
    this.explodableParts = [];
    this.accentMaterials = [];
    this.thermalMaterials = [];
    this.glassMaterials = [];
    this.fresnelMaterials = [];
    this.animatedWheels = [];
    this.reactorTurbine = null;
    this.reactorRings = [];
    this.exhaustPlume = null;
    this.heartChambers = null;
    this.flowTracers = [];
    this.exosuitLeftArm = null;
    this.exosuitRightArm = null;
    this.stressFrameMat = null;
    this.windStreamers = [];

    this.subjectRoot.traverse((child) => {
      if ((child as THREE.Mesh).geometry) {
        (child as THREE.Mesh).geometry.dispose();
      }
      const mat = (child as THREE.Mesh).material;
      if (Array.isArray(mat)) {
        mat.forEach((m) => m.dispose());
      } else if (mat) {
        mat.dispose();
      }
    });
    this.subjectRoot.clear();
  }

  private registerPart(object: THREE.Object3D, explodeOffset: THREE.Vector3): void {
    this.explodableParts.push({
      object,
      basePos: object.position.clone(),
      explodeOffset,
    });
  }

  private createAlloyMat(color = 0x162436, metalness = 0.85, roughness = 0.28): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
      color,
      metalness,
      roughness,
    });
  }

  private createAccentMat(emissiveIntensity = 1.4): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({
      color: this.themeHex,
      emissive: this.themeHex,
      emissiveIntensity,
      metalness: 0.35,
      roughness: 0.22,
    });
    this.accentMaterials.push(mat);
    return mat;
  }

  private createThermalMat(emissiveIntensity = 1.8): THREE.MeshStandardMaterial {
    const thermalHex = computeThermalColorHex(this.themeHex, this.params.thermalOutput);
    const mat = new THREE.MeshStandardMaterial({
      color: thermalHex,
      emissive: thermalHex,
      emissiveIntensity,
      metalness: 0.2,
      roughness: 0.18,
    });
    this.thermalMaterials.push(mat);
    return mat;
  }

  private createPhysicalGlassMat(opacity = 0.38): THREE.MeshPhysicalMaterial {
    const mat = new THREE.MeshPhysicalMaterial({
      color: this.themeHex,
      emissive: this.themeHex,
      emissiveIntensity: 0.22,
      metalness: 0.08,
      roughness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      transparent: true,
      opacity,
    });
    this.glassMaterials.push(mat);
    return mat;
  }

  private buildSubject(id: HologramSubjectId): void {
    this.clearSubjectRoot();
    this.subjectRoot.position.set(0, 1.35, 0);
    this.subjectRoot.rotation.set(0, 0, 0);

    switch (id) {
      case 'arc_reactor':
        this.buildArcReactor();
        break;
      case 'supercar':
        this.buildSupercar();
        break;
      case 'spacecraft':
        this.buildSpacecraft();
        break;
      case 'human_heart':
        this.buildHumanHeart();
        break;
      case 'exosuit':
        this.buildExosuit();
        break;
      case 'magnetic_dipole':
        this.buildMagneticDipole();
        break;
    }
  }

  private buildArcReactor(): void {
    const alloyMat = this.createAlloyMat(0x1b2b3f, 0.88, 0.24);
    const palladiumMat = this.createAccentMat(1.25);
    const thermalCoreMat = this.createThermalMat(2.2);
    const glassMat = this.createPhysicalGlassMat(0.32);
    const fresnelMat = createFresnelMaterial(this.themeHex, 0.45);
    this.fresnelMaterials.push(fresnelMat);

    // Outer beveled containment chassis ring
    const housingRing = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.13, 20, 64), alloyMat);
    this.subjectRoot.add(housingRing);
    this.registerPart(housingRing, new THREE.Vector3(0, 0, -0.5));

    // Palladium luminous ring
    const palladiumRing = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.095, 20, 64), palladiumMat);
    this.subjectRoot.add(palladiumRing);
    this.reactorRings.push(palladiumRing);
    this.registerPart(palladiumRing, new THREE.Vector3(0, 0, 0.35));

    // 10 radial copper/alloy induction coils
    const coilGroup = new THREE.Group();
    const coilShape = new THREE.Shape();
    coilShape.moveTo(-0.08, -0.14);
    coilShape.lineTo(0.08, -0.14);
    coilShape.lineTo(0.11, 0.14);
    coilShape.lineTo(-0.11, 0.14);
    coilShape.closePath();
    const coilGeo = new THREE.ExtrudeGeometry(coilShape, {
      depth: 0.24,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.02,
      bevelSegments: 2,
    });
    coilGeo.center();

    for (let i = 0; i < 10; i++) {
      const angle = (i / 10) * Math.PI * 2;
      const coil = new THREE.Mesh(coilGeo, i % 2 === 0 ? alloyMat : palladiumMat);
      coil.position.set(Math.cos(angle) * 0.96, Math.sin(angle) * 0.96, 0.02);
      coil.rotation.z = angle + Math.PI / 2;
      coilGroup.add(coil);
    }
    this.subjectRoot.add(coilGroup);
    this.registerPart(coilGroup, new THREE.Vector3(0, 0, 0.72));

    // Inner spinning plasma turbine
    const turbineGroup = new THREE.Group();
    const coreDisc = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.06, 16, 48), thermalCoreMat);
    turbineGroup.add(coreDisc);

    const bladeGeo = new THREE.BoxGeometry(0.32, 0.045, 0.12);
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      const blade = new THREE.Mesh(bladeGeo, palladiumMat);
      blade.position.set(Math.cos(angle) * 0.28, Math.sin(angle) * 0.28, 0);
      blade.rotation.z = angle + 0.45;
      turbineGroup.add(blade);
    }
    const centerOrb = new THREE.Mesh(new THREE.SphereGeometry(0.19, 24, 24), thermalCoreMat);
    turbineGroup.add(centerOrb);
    this.subjectRoot.add(turbineGroup);
    this.reactorTurbine = turbineGroup;
    this.registerPart(turbineGroup, new THREE.Vector3(0, 0, 0));

    // Rear heatsink fins
    const heatsinkGroup = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const fin = new THREE.Mesh(new THREE.CylinderGeometry(0.68 - i * 0.06, 0.72 - i * 0.06, 0.04, 32), alloyMat);
      fin.rotation.x = Math.PI / 2;
      fin.position.z = -0.22 - i * 0.055;
      heatsinkGroup.add(fin);
    }
    this.subjectRoot.add(heatsinkGroup);
    this.registerPart(heatsinkGroup, new THREE.Vector3(0, 0, -0.95));

    // Fresnel glass dome
    const domeGeo = new THREE.SphereGeometry(1.06, 32, 24, 0, Math.PI * 2, 0, Math.PI * 0.45);
    const dome = new THREE.Mesh(domeGeo, glassMat);
    dome.rotation.x = Math.PI / 2;
    dome.position.z = 0.06;
    this.subjectRoot.add(dome);
    this.registerPart(dome, new THREE.Vector3(0, 0, 1.15));

    const fresnelRing = new THREE.Mesh(new THREE.TorusGeometry(1.36, 0.02, 12, 64), fresnelMat);
    this.subjectRoot.add(fresnelRing);
    this.reactorRings.push(fresnelRing);
  }

  private buildSupercar(): void {
    this.subjectRoot.position.y = 0.78;
    const bodyAlloy = this.createAlloyMat(0x102033, 0.9, 0.2);
    const accentTrim = this.createAccentMat(1.1);
    const thermalExhaust = this.createThermalMat(2.0);
    const canopyMat = this.createPhysicalGlassMat(0.45);
    const fresnelMat = createFresnelMaterial(this.themeHex, 0.34);
    this.fresnelMaterials.push(fresnelMat);

    // Sculpted side profile extrusion for aerodynamic coupe silhouette
    const profile = new THREE.Shape();
    profile.moveTo(-2.15, 0.14);
    profile.lineTo(-2.05, 0.38);
    profile.quadraticCurveTo(-1.45, 0.56, -0.78, 0.62);
    profile.quadraticCurveTo(-0.22, 0.98, 0.38, 0.95);
    profile.quadraticCurveTo(1.15, 0.86, 1.85, 0.68);
    profile.lineTo(2.12, 0.55);
    profile.lineTo(2.08, 0.2);
    profile.lineTo(1.5, 0.12);
    profile.lineTo(-1.6, 0.12);
    profile.closePath();

    const chassisGeo = new THREE.ExtrudeGeometry(profile, {
      depth: 1.38,
      bevelEnabled: true,
      bevelThickness: 0.11,
      bevelSize: 0.08,
      bevelSegments: 3,
    });
    chassisGeo.center();

    const chassis = new THREE.Mesh(chassisGeo, bodyAlloy);
    chassis.position.y = 0.42;
    this.subjectRoot.add(chassis);
    this.registerPart(chassis, new THREE.Vector3(0, 0.25, 0));

    // Smoked glass canopy dome
    const canopyGeo = new THREE.SphereGeometry(0.68, 28, 18);
    canopyGeo.scale(1.45, 0.42, 0.72);
    const canopy = new THREE.Mesh(canopyGeo, canopyMat);
    canopy.position.set(0.08, 0.72, 0);
    this.subjectRoot.add(canopy);
    this.registerPart(canopy, new THREE.Vector3(0, 0.65, 0));

    // Front splitter & glowing LED blade + rear diffuser & wing
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 1.62), accentTrim);
    splitter.position.set(-2.08, 0.14, 0);
    this.subjectRoot.add(splitter);
    this.registerPart(splitter, new THREE.Vector3(-0.6, -0.1, 0));

    const wingGroup = new THREE.Group();
    const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.045, 1.68), accentTrim);
    wingBlade.position.set(1.96, 1.02, 0);
    wingBlade.rotation.z = -0.12;
    const pylonL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.34, 0.05), bodyAlloy);
    pylonL.position.set(1.92, 0.84, 0.45);
    const pylonR = pylonL.clone();
    pylonR.position.z = -0.45;
    wingGroup.add(wingBlade, pylonL, pylonR);
    this.subjectRoot.add(wingGroup);
    this.registerPart(wingGroup, new THREE.Vector3(0.65, 0.55, 0));

    // Thermal twin exhaust ports
    const exhaustL = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.22, 16), thermalExhaust);
    exhaustL.rotation.z = Math.PI / 2;
    exhaustL.position.set(2.14, 0.28, 0.28);
    const exhaustR = exhaustL.clone();
    exhaustR.position.z = -0.28;
    this.subjectRoot.add(exhaustL, exhaustR);

    // 4 articulated wheel + rim + brake caliper assemblies
    const wheelOffsets: [number, number, number][] = [
      [-1.32, 0.18, 0.82],
      [-1.32, 0.18, -0.82],
      [1.32, 0.18, 0.82],
      [1.32, 0.18, -0.82],
    ];
    const tireMat = this.createAlloyMat(0x0b111b, 0.2, 0.72);
    for (const [wx, wy, wz] of wheelOffsets) {
      const wheelPivot = new THREE.Group();
      wheelPivot.position.set(wx, wy, wz);
      const faceZ = Math.sign(wz) * 0.125;
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 24), tireMat);
      tire.rotation.x = Math.PI / 2;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.032, 10, 24), accentTrim);
      rim.position.z = faceZ;
      const spokeA = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.035, 0.03), accentTrim);
      spokeA.position.z = faceZ;
      const spokeB = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.42, 0.03), accentTrim);
      spokeB.position.z = faceZ;
      wheelPivot.add(tire, rim, spokeA, spokeB);
      this.subjectRoot.add(wheelPivot);
      this.animatedWheels.push(wheelPivot);
      this.registerPart(wheelPivot, new THREE.Vector3(wx * 0.2, -0.1, wz * 0.55));
    }

    // Wind tunnel streamlines over the chassis
    for (let i = -1; i <= 1; i++) {
      const pts = [
        new THREE.Vector3(-2.6, 0.35 + Math.abs(i) * 0.08, i * 0.46),
        new THREE.Vector3(-1.0, 0.75, i * 0.44),
        new THREE.Vector3(0.2, 1.16 - Math.abs(i) * 0.12, i * 0.42),
        new THREE.Vector3(1.5, 0.96, i * 0.48),
        new THREE.Vector3(2.6, 0.68, i * 0.54),
      ];
      const streamCurve = new THREE.CatmullRomCurve3(pts);
      const streamGeo = new THREE.TubeGeometry(streamCurve, 32, 0.014, 8, false);
      const streamMesh = new THREE.Mesh(streamGeo, fresnelMat);
      this.subjectRoot.add(streamMesh);
      this.windStreamers.push(streamMesh);
    }
  }

  private buildSpacecraft(): void {
    const hullAlloy = this.createAlloyMat(0x18273b, 0.88, 0.26);
    const accentTrim = this.createAccentMat(1.3);
    const thermalNozzle = this.createThermalMat(2.2);
    const canopyMat = this.createPhysicalGlassMat(0.42);
    const fresnelMat = createFresnelMaterial(this.themeHex, 0.4);
    this.fresnelMaterials.push(fresnelMat);

    // Lathe contoured spacecraft fuselage
    const lathePts = [
      new THREE.Vector2(0.01, 1.68),
      new THREE.Vector2(0.18, 1.45),
      new THREE.Vector2(0.42, 0.95),
      new THREE.Vector2(0.56, 0.25),
      new THREE.Vector2(0.52, -0.65),
      new THREE.Vector2(0.38, -1.05),
      new THREE.Vector2(0.26, -1.15),
    ];
    const hullGeo = new THREE.LatheGeometry(lathePts, 32);
    const hull = new THREE.Mesh(hullGeo, hullAlloy);
    hull.rotation.x = Math.PI / 2;
    this.subjectRoot.add(hull);
    this.registerPart(hull, new THREE.Vector3(0, 0, 0.3));

    // Command cockpit blister
    const cockpit = new THREE.Mesh(new THREE.SphereGeometry(0.32, 24, 18), canopyMat);
    cockpit.scale.set(0.85, 0.65, 1.55);
    cockpit.position.set(0, 0.44, 0.55);
    this.subjectRoot.add(cockpit);
    this.registerPart(cockpit, new THREE.Vector3(0, 0.65, 0.35));

    // Twin solar / thermal radiator wings with articulated struts
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, -0.35);
    wingShape.lineTo(1.55, -0.58);
    wingShape.lineTo(1.7, 0.22);
    wingShape.lineTo(0, 0.38);
    wingShape.closePath();
    const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
      depth: 0.04,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 2,
    });

    const leftWing = new THREE.Group();
    const wingPanelL = new THREE.Mesh(wingGeo, hullAlloy);
    wingPanelL.rotation.x = -Math.PI / 2;
    wingPanelL.position.set(0.42, 0, -0.15);
    const wingTrimL = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.025, 0.05), accentTrim);
    wingTrimL.position.set(1.18, 0.03, -0.18);
    leftWing.add(wingPanelL, wingTrimL);
    this.subjectRoot.add(leftWing);
    this.registerPart(leftWing, new THREE.Vector3(0.7, 0, 0));

    const rightWing = leftWing.clone();
    rightWing.scale.x = -1;
    this.subjectRoot.add(rightWing);
    this.registerPart(rightWing, new THREE.Vector3(-0.7, 0, 0));

    // 4 radial stabilizer fins
    for (let i = 0; i < 4; i++) {
      const finAngle = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.54, 0.58), accentTrim);
      fin.position.set(Math.cos(finAngle) * 0.58, Math.sin(finAngle) * 0.58, -0.78);
      fin.rotation.z = finAngle + Math.PI / 2;
      this.subjectRoot.add(fin);
      this.registerPart(fin, new THREE.Vector3(Math.cos(finAngle) * 0.45, Math.sin(finAngle) * 0.45, -0.35));
    }

    // Gimbaled thruster bell & animated thermal exhaust plume
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.4, 0.36, 24, 1, true), hullAlloy);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.z = -1.28;
    this.subjectRoot.add(nozzle);
    this.registerPart(nozzle, new THREE.Vector3(0, 0, -0.6));

    const plumeGeo = new THREE.ConeGeometry(0.32, 1.35, 24, 1, true);
    plumeGeo.translate(0, 0.675, 0);
    const plume = new THREE.Mesh(plumeGeo, thermalNozzle);
    plume.rotation.x = -Math.PI / 2;
    plume.position.z = -1.36;
    this.subjectRoot.add(plume);
    this.exhaustPlume = plume;

    const shieldRing = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.018, 12, 64), fresnelMat);
    shieldRing.position.z = 0.2;
    this.subjectRoot.add(shieldRing);
    this.reactorRings.push(shieldRing);
  }

  private buildHumanHeart(): void {
    const vesselAccent = this.createAccentMat(1.1);
    const thermalPulseMat = this.createThermalMat(1.6);
    const pericardialGlass = this.createPhysicalGlassMat(0.28);
    const fresnelShell = createFresnelMaterial(this.themeHex, 0.48);
    this.fresnelMaterials.push(fresnelShell);

    const heartGroup = new THREE.Group();
    this.heartChambers = heartGroup;
    this.subjectRoot.add(heartGroup);

    // Left & right ventricles (muscular sculpted lobes)
    const leftVentricle = new THREE.Mesh(new THREE.SphereGeometry(0.56, 28, 24), pericardialGlass);
    leftVentricle.scale.set(0.86, 1.32, 0.88);
    leftVentricle.position.set(0.24, -0.22, 0.04);
    leftVentricle.rotation.z = 0.24;
    heartGroup.add(leftVentricle);
    this.registerPart(leftVentricle, new THREE.Vector3(0.45, -0.2, 0.2));

    const rightVentricle = new THREE.Mesh(new THREE.SphereGeometry(0.48, 24, 20), fresnelShell);
    rightVentricle.scale.set(0.82, 1.18, 0.85);
    rightVentricle.position.set(-0.26, -0.18, 0.08);
    rightVentricle.rotation.z = -0.18;
    heartGroup.add(rightVentricle);
    this.registerPart(rightVentricle, new THREE.Vector3(-0.45, -0.2, 0.2));

    // Left & right atria
    const leftAtrium = new THREE.Mesh(new THREE.SphereGeometry(0.34, 22, 18), vesselAccent);
    leftAtrium.position.set(0.32, 0.44, -0.05);
    heartGroup.add(leftAtrium);
    this.registerPart(leftAtrium, new THREE.Vector3(0.35, 0.45, -0.25));

    const rightAtrium = new THREE.Mesh(new THREE.SphereGeometry(0.35, 22, 18), vesselAccent);
    rightAtrium.position.set(-0.32, 0.42, 0.02);
    heartGroup.add(rightAtrium);
    this.registerPart(rightAtrium, new THREE.Vector3(-0.35, 0.45, 0.25));

    // Septum core indicator
    const septum = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 1.05, 14), thermalPulseMat);
    septum.position.set(0, -0.08, 0);
    septum.rotation.z = 0.14;
    heartGroup.add(septum);

    // 4 cardiac valve rings
    for (let i = 0; i < 4; i++) {
      const valve = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.024, 12, 24), thermalPulseMat);
      valve.rotation.x = Math.PI / 2;
      valve.position.set((i - 1.5) * 0.22, 0.22, 0.08);
      heartGroup.add(valve);
    }

    // Aortic arch TubeGeometry + pulmonary trunk + superior vena cava
    const aorticCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.06, 0.18, 0.04),
      new THREE.Vector3(0.14, 0.85, 0.08),
      new THREE.Vector3(-0.08, 1.15, -0.06),
      new THREE.Vector3(-0.32, 0.92, -0.22),
      new THREE.Vector3(-0.36, -0.32, -0.28),
    ]);
    const aortaMesh = new THREE.Mesh(new THREE.TubeGeometry(aorticCurve, 36, 0.13, 16, false), vesselAccent);
    heartGroup.add(aortaMesh);
    this.registerPart(aortaMesh, new THREE.Vector3(0, 0.65, -0.3));

    const pulmCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.14, 0.15, 0.18),
      new THREE.Vector3(-0.04, 0.72, 0.2),
      new THREE.Vector3(0.48, 0.84, 0.06),
    ]);
    const pulmMesh = new THREE.Mesh(new THREE.TubeGeometry(pulmCurve, 24, 0.095, 14, false), fresnelShell);
    heartGroup.add(pulmMesh);

    const venaCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.38, 0.42, -0.04),
      new THREE.Vector3(-0.46, 0.98, -0.06),
      new THREE.Vector3(-0.48, 1.24, -0.06),
    ]);
    const venaMesh = new THREE.Mesh(new THREE.TubeGeometry(venaCurve, 18, 0.095, 14, false), vesselAccent);
    heartGroup.add(venaMesh);

    // Animated blood-flow corpuscle tracers along the aortic arch
    const tracerMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (let i = 0; i < 6; i++) {
      const tracer = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 10), tracerMat);
      heartGroup.add(tracer);
      this.flowTracers.push({ mesh: tracer, curve: aorticCurve, offset: i / 6 });
    }
  }

  private buildExosuit(): void {
    const armorMat = this.createAlloyMat(0x162436, 0.86, 0.24);
    const accentMat = this.createAccentMat(1.2);
    const reactorMat = this.createThermalMat(2.1);
    const fresnelMat = createFresnelMaterial(this.themeHex, 0.38);
    this.fresnelMaterials.push(fresnelMat);

    // Sculpted beveled armored chestplate
    const chestShape = new THREE.Shape();
    chestShape.moveTo(-0.56, 0.65);
    chestShape.lineTo(0.56, 0.65);
    chestShape.lineTo(0.72, 0.2);
    chestShape.lineTo(0.45, -0.58);
    chestShape.lineTo(-0.45, -0.58);
    chestShape.lineTo(-0.72, 0.2);
    chestShape.closePath();

    const chestGeo = new THREE.ExtrudeGeometry(chestShape, {
      depth: 0.42,
      bevelEnabled: true,
      bevelThickness: 0.07,
      bevelSize: 0.05,
      bevelSegments: 2,
    });
    chestGeo.center();
    const chest = new THREE.Mesh(chestGeo, armorMat);
    chest.position.y = 0.2;
    this.subjectRoot.add(chest);
    this.registerPart(chest, new THREE.Vector3(0, 0.15, 0.25));

    // Sternum reactor node
    const chestCore = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.04, 14, 32), accentMat);
    chestCore.position.set(0, 0.34, 0.27);
    const coreOrb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 18, 18), reactorMat);
    coreOrb.position.set(0, 0.34, 0.27);
    this.subjectRoot.add(chestCore, coreOrb);
    this.registerPart(chestCore, new THREE.Vector3(0, 0.34, 0.65));

    // Helmet head assembly with visor slit
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.12, 0.04);
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.27, 22, 18), armorMat);
    helmet.scale.set(0.88, 1.12, 0.96);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.055, 0.14), accentMat);
    visor.position.set(0, 0.03, 0.21);
    headGroup.add(helmet, visor);
    this.subjectRoot.add(headGroup);
    this.registerPart(headGroup, new THREE.Vector3(0, 0.65, 0));

    // Articulated Left & Right Arm Pivot Assemblies (shoulder pauldron + upper arm + forearm)
    const buildArm = (side: number): THREE.Group => {
      const shoulderPivot = new THREE.Group();
      shoulderPivot.position.set(side * 0.84, 0.66, 0);

      const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.28, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), armorMat);
      pauldron.rotation.z = -side * 0.38;
      shoulderPivot.add(pauldron);

      const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.58, 16), armorMat);
      upperArm.position.set(side * 0.06, -0.32, 0);
      shoulderPivot.add(upperArm);

      const elbowJoint = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 14), accentMat);
      elbowJoint.position.set(side * 0.06, -0.62, 0);
      shoulderPivot.add(elbowJoint);

      const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.09, 0.56, 16), armorMat);
      forearm.position.set(side * 0.08, -0.92, 0.14);
      forearm.rotation.x = -0.45;
      shoulderPivot.add(forearm);

      const repulsor = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.02, 10, 20), reactorMat);
      repulsor.position.set(side * 0.09, -1.16, 0.28);
      repulsor.rotation.x = 0.9;
      shoulderPivot.add(repulsor);

      return shoulderPivot;
    };

    const leftArm = buildArm(-1);
    const rightArm = buildArm(1);
    this.subjectRoot.add(leftArm, rightArm);
    this.exosuitLeftArm = leftArm;
    this.exosuitRightArm = rightArm;
    this.registerPart(leftArm, new THREE.Vector3(-0.65, 0.1, 0));
    this.registerPart(rightArm, new THREE.Vector3(0.65, 0.1, 0));

    // Structural stress load ring around torso
    const stressMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      wireframe: true,
      transparent: true,
      opacity: 0.45,
    });
    this.stressFrameMat = stressMat;
    const stressCage = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.85, 1.75, 12, 3, true), stressMat);
    stressCage.position.y = 0.22;
    this.subjectRoot.add(stressCage);
  }

  private buildMagneticDipole(): void {
    const coreMat = this.createAlloyMat(0x1b2b3f, 0.88, 0.22);
    const copperCoilMat = this.createThermalMat(1.4);
    const fluxTubeMat = createFresnelMaterial(this.themeHex, 0.6);
    this.fresnelMaterials.push(fluxTubeMat);

    // North & South dipole magnet core
    const northPole = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.65, 28), this.createAccentMat(1.2));
    northPole.position.y = 0.34;
    const southPole = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.65, 28), coreMat);
    southPole.position.y = -0.34;
    this.subjectRoot.add(northPole, southPole);
    this.registerPart(northPole, new THREE.Vector3(0, 0.45, 0));
    this.registerPart(southPole, new THREE.Vector3(0, -0.45, 0));

    // Helical copper solenoid windings
    for (let i = -3; i <= 3; i++) {
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.37, 0.042, 12, 36), copperCoilMat);
      coil.rotation.x = Math.PI / 2;
      coil.position.y = i * 0.11;
      this.subjectRoot.add(coil);
    }

    // 6 symmetric 3D dipole magnetic flux loops + circulating tracers
    const tracerMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (let i = 0; i < 6; i++) {
      const azimuth = (i / 6) * Math.PI * 2;
      const cos = Math.cos(azimuth);
      const sin = Math.sin(azimuth);
      const loopCurve = new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(0.12 * cos, 0.62, 0.12 * sin),
          new THREE.Vector3(0.95 * cos, 0.85, 0.95 * sin),
          new THREE.Vector3(1.55 * cos, 0, 1.55 * sin),
          new THREE.Vector3(0.95 * cos, -0.85, 0.95 * sin),
          new THREE.Vector3(0.12 * cos, -0.62, 0.12 * sin),
        ],
        false
      );
      const loopMesh = new THREE.Mesh(new THREE.TubeGeometry(loopCurve, 36, 0.022, 10, false), fluxTubeMat);
      this.subjectRoot.add(loopMesh);
      this.registerPart(loopMesh, new THREE.Vector3(cos * 0.5, 0, sin * 0.5));

      const tracer = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 10), tracerMat);
      this.subjectRoot.add(tracer);
      this.flowTracers.push({ mesh: tracer, curve: loopCurve, offset: (i * 0.17) % 1 });
    }
  }

  private rebuildTrajectoryOverlay(): void {
    if (this.trajectoryLine) {
      this.overlayGroup.remove(this.trajectoryLine);
      this.trajectoryLine.geometry.dispose();
      this.trajectoryLine = null;
    }

    const pts = computeTrajectoryCurve(this.params, 56);
    const zOffset = this.subjectId === 'magnetic_dipole' ? 0 : -1.25;

    if (pts.length >= 2) {
      const minX = pts[0].x;
      const maxX = pts[pts.length - 1].x;
      const spanX = Math.max(0.5, maxX - minX);
      const maxY = Math.max(0.5, ...pts.map((p) => p.y));
      const maxAbsZ = Math.max(0.01, ...pts.map((p) => Math.abs(p.z)));

      const fitScaleX = spanX > 4.6 ? 4.6 / spanX : 1;
      const fitScaleY = maxY > 2.55 ? 2.55 / maxY : 1;
      const fitScaleZ = maxAbsZ > 1.1 ? 1.1 / maxAbsZ : 1;

      const vectors = pts.map(
        (p) =>
          new THREE.Vector3(
            -2.3 + (p.x - minX) * fitScaleX,
            0.14 + (p.y - 0.15) * fitScaleY,
            zOffset + p.z * fitScaleZ
          )
      );
      this.trajectoryCurve = new THREE.CatmullRomCurve3(vectors);
      const tubeGeo = new THREE.TubeGeometry(this.trajectoryCurve, 52, 0.022, 10, false);
      this.trajectoryLine = new THREE.Mesh(tubeGeo, this.trajectoryMaterial);
      this.overlayGroup.add(this.trajectoryLine);
    } else {
      this.trajectoryCurve = null;
    }

    // Update velocity vector arrow length & angle at trajectory origin
    const angleRad = (this.params.launchAngleDeg * Math.PI) / 180;
    const scaleLen = 0.45 + (this.params.velocity / 200) * 1.15;
    this.velocityVectorGroup.position.set(-2.3, 0.14, zOffset);
    this.velocityShaft.scale.set(1, scaleLen, 1);
    this.velocityShaft.position.y = scaleLen * 0.5;
    this.velocityHead.position.y = scaleLen + 0.1;

    this._vecA.set(Math.cos(angleRad), Math.sin(angleRad), 0).normalize();
    this._quat.setFromUnitVectors(this._upVec, this._vecA);
    this.velocityVectorGroup.quaternion.copy(this._quat);
  }

  private applyColors(): void {
    const baseHex = this.themeHex;
    const thermalHex = computeThermalColorHex(baseHex, this.params.thermalOutput);

    this._colorBase.set(baseHex);
    this._colorThermal.set(thermalHex);

    this.rimLight.color.copy(this._colorBase);
    this.corePointLight.color.copy(this._colorThermal);
    const thermalRatio = Math.max(0, Math.min(1, (this.params.thermalOutput - 250) / 3250));
    this.corePointLight.intensity = 2.0 + thermalRatio * 4.5;

    (this.outerRingMesh.material as THREE.MeshBasicMaterial).color.copy(this._colorBase);
    (this.innerRingMesh.material as THREE.MeshBasicMaterial).color.copy(this._colorThermal);
    (this.particlePoints.material as THREE.PointsMaterial).color.copy(this._colorBase);
    this.trajectoryMaterial.color.copy(this._colorThermal);
    (this.velocityShaft.material as THREE.MeshBasicMaterial).color.copy(this._colorBase);

    for (const mat of this.accentMaterials) {
      mat.color.copy(this._colorBase);
      mat.emissive.copy(this._colorBase);
    }
    for (const mat of this.thermalMaterials) {
      mat.color.copy(this._colorThermal);
      mat.emissive.copy(this._colorThermal);
      mat.emissiveIntensity = 1.1 + thermalRatio * 2.4;
    }
    for (const mat of this.glassMaterials) {
      mat.color.copy(this._colorBase);
      mat.emissive.copy(this._colorBase);
    }
    for (const mat of this.fresnelMaterials) {
      mat.uniforms.uColor.value.copy(this._colorBase);
    }

    if (this.stressFrameMat) {
      const telemetry = computeTelemetry(this.params, this.simClockS);
      const stressRatio = telemetry.structuralStressPct / 100;
      this.stressFrameMat.color.copy(this._colorBase).lerp(this._colorHot, stressRatio);
    }
  }

  private advanceSimulation(dt: number): void {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.1);
    const speedFactor = 0.25 + (this.params.velocity / 50) * (1 - this.params.dragStress * 0.35);
    const gravityFactor = Math.max(0.15, this.params.gravity / 9.81);
    const thermalRatio = Math.max(0, Math.min(1, (this.params.thermalOutput - 250) / 3250));

    this.simClockS += safeDt;

    // Explode assembly tween
    const targetExplode = this.exploded ? 1 : 0;
    this.explodeProgress += (targetExplode - this.explodeProgress) * Math.min(1, safeDt * 7.5);
    for (const part of this.explodableParts) {
      part.object.position.copy(part.basePos).addScaledVector(part.explodeOffset, this.explodeProgress);
    }

    // Update Fresnel scanlines
    for (const mat of this.fresnelMaterials) {
      mat.uniforms.uTime.value = this.simClockS;
    }

    // Gentle pedestal rotation & particle drift
    this.outerRingMesh.rotation.z = this.simClockS * 0.25;
    this.innerRingMesh.rotation.z = -this.simClockS * (0.4 + this.params.fieldStrength * 0.12);
    this.particlePoints.rotation.y = this.simClockS * 0.08;

    // Subtle mass/gravity vertical hover compression + drag micro-vibration
    const massRatio = Math.min(1, this.params.mass / 500);
    const hoverBaseY = this.subjectId === 'supercar' ? 0.84 : 1.56;
    const hoverBounce = Math.sin(this.simClockS * (1.8 + gravityFactor * 0.5)) * (0.045 * (1 - massRatio * 0.5));
    const dragJitter =
      this.params.dragStress > 0.25
        ? Math.sin(this.simClockS * 38) * 0.012 * (this.params.dragStress - 0.25)
        : 0;
    this.subjectRoot.position.y = hoverBaseY + hoverBounce + dragJitter;

    if (this.subjectId !== 'supercar') {
      this.subjectRoot.rotation.y = Math.sin(this.simClockS * 0.32) * 0.22;
    } else {
      this.subjectRoot.rotation.y = 0.35 + Math.sin(this.simClockS * 0.2) * 0.08;
    }

    // Subject-specific kinematics
    if (this.reactorTurbine) {
      this.reactorTurbine.rotation.z += safeDt * (1.5 + speedFactor * 3.8 + thermalRatio * 4.5);
    }
    for (let i = 0; i < this.reactorRings.length; i++) {
      this.reactorRings[i].rotation.z -= safeDt * (0.4 + i * 0.35) * (1 + this.params.fieldStrength * 0.2);
    }

    // Supercar wheels spin proportionally to v / r
    const wheelRadius = 0.34;
    const angularVel = (this.params.velocity * 0.16) / wheelRadius;
    for (const wheel of this.animatedWheels) {
      wheel.rotation.z += safeDt * angularVel;
    }
    for (let i = 0; i < this.windStreamers.length; i++) {
      const s = 0.92 + 0.08 * Math.sin(this.simClockS * (3 + speedFactor * 2) + i);
      this.windStreamers[i].scale.set(1, s, 1 + this.params.dragStress * 0.22);
    }

    // Spacecraft exhaust plume scales with velocity & thermal output
    if (this.exhaustPlume) {
      const lenScale = 0.35 + (this.params.velocity / 200) * 1.35 + thermalRatio * 0.85;
      const flicker = 0.9 + 0.12 * Math.sin(this.simClockS * 28);
      this.exhaustPlume.scale.set(0.75 + thermalRatio * 0.45, lenScale * flicker, 0.75 + thermalRatio * 0.45);
    }

    // Human heart beat rhythm scales with thermal/energy output & velocity
    if (this.heartChambers) {
      const bpmFreq = 1.15 + thermalRatio * 1.4 + (this.params.velocity / 200) * 0.8;
      const beat = 1 + 0.065 * Math.pow(Math.max(0, Math.sin(this.simClockS * Math.PI * 2 * bpmFreq)), 4);
      this.heartChambers.scale.setScalar(beat);
    }

    // Exosuit articulated arms respond to velocity & gravity load
    if (this.exosuitLeftArm && this.exosuitRightArm) {
      const swing = Math.sin(this.simClockS * (1.2 + speedFactor * 1.1)) * 0.22;
      const loadSplay = (massRatio + gravityFactor * 0.25) * 0.14;
      this.exosuitLeftArm.rotation.x = swing;
      this.exosuitRightArm.rotation.x = -swing;
      this.exosuitLeftArm.rotation.z = -loadSplay;
      this.exosuitRightArm.rotation.z = loadSplay;
    }

    // Flow / magnetic flux tracers along curves
    for (const item of this.flowTracers) {
      const rate =
        this.subjectId === 'magnetic_dipole'
          ? 0.18 + this.params.fieldStrength * 0.11
          : 0.28 + (this.params.velocity / 200) * 0.55;
      const t = (this.simClockS * rate + item.offset) % 1;
      item.curve.getPointAt(t, this._vecB);
      item.mesh.position.copy(this._vecB);
    }

    // Ballistic test-mass probe gliding along trajectory curve
    if (this.trajectoryCurve) {
      const t = (this.simClockS * (0.28 + speedFactor * 0.24)) % 1;
      this.trajectoryCurve.getPointAt(t, this._vecA);
      this.trajectoryProbe.visible = true;
      this.trajectoryProbe.position.copy(this._vecA);
      const massScale = 0.75 + Math.min(1.4, this.params.mass / 220);
      this.trajectoryProbe.scale.setScalar(massScale);
    } else {
      this.trajectoryProbe.visible = false;
    }
  }

  private emitTelemetryNow(): void {
    this.callbacks.onTelemetry?.(computeTelemetry(this.params, this.simClockS));
  }

  private afterDraw(cb: () => void): void {
    if (!this.isSoftwareGl || !this.renderer) {
      this.rafId = requestAnimationFrame(cb);
      return;
    }
    const scheduleNextRaf = () => {
      if (this.disposed) return;
      this.rafId = requestAnimationFrame(cb);
    };
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync !== 'function') {
      this.timeoutId = window.setTimeout(scheduleNextRaf, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) {
      this.timeoutId = window.setTimeout(scheduleNextRaf, 80);
      return;
    }
    const poll = () => {
      if (this.disposed) {
        gl.deleteSync(sync);
        return;
      }
      const status = gl.clientWaitSync(sync, 0, 0);
      if (status === gl.TIMEOUT_EXPIRED) {
        this.timeoutId = window.setTimeout(poll, 16);
      } else {
        gl.deleteSync(sync);
        this.timeoutId = window.setTimeout(scheduleNextRaf, 80);
      }
    };
    this.timeoutId = window.setTimeout(poll, 16);
  }

  private startLoop(): void {
    this.stopLoop();
    this.lastFrameMs = performance.now();

    const tick = () => {
      if (this.disposed || !this.renderer) return;
      const now = performance.now();
      const dt = (now - this.lastFrameMs) / 1000;
      this.lastFrameMs = now;

      if (!this.paused) {
        this.advanceSimulation(dt);
      } else {
        // Keep explode tween responsive even when paused
        const targetExplode = this.exploded ? 1 : 0;
        if (Math.abs(targetExplode - this.explodeProgress) > 0.002) {
          this.explodeProgress += (targetExplode - this.explodeProgress) * 0.16;
          for (const part of this.explodableParts) {
            part.object.position
              .copy(part.basePos)
              .addScaledVector(part.explodeOffset, this.explodeProgress);
          }
        }
      }

      if (this.controls) {
        this.controls.update();
      }
      this.renderer.render(this.scene, this.camera);

      if (now - this.lastTelemetryEmitMs >= 140) {
        this.lastTelemetryEmitMs = now;
        this.emitTelemetryNow();
      }

      this.afterDraw(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.timeoutId !== null) {
      clearTimeout(this.timeoutId);
      this.timeoutId = null;
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.stopLoop();
    this.resizeObserver?.disconnect();
    this.controls?.dispose();
    this.clearSubjectRoot();
    this.envRenderTarget?.dispose();
    this.pmremGenerator?.dispose();
    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).geometry) {
        (obj as THREE.Mesh).geometry.dispose();
      }
      const mat = (obj as THREE.Mesh).material;
      if (Array.isArray(mat)) {
        mat.forEach((m) => m.dispose());
      } else if (mat) {
        mat.dispose();
      }
    });
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.domElement.remove();
      this.renderer = null;
    }
  }
}
