import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";
import type { MaterialSlot, WardrobeConfig } from "@/lib/domain/config";
import { buildDimensions } from "@/lib/domain/dimensions";
import { buildLayout, type Board, type Hardware, type WardrobeLayout } from "@/lib/domain/layout";
import { inkFor } from "@/lib/domain/ink";
import { findMaterial } from "@/lib/domain/materials";
import { pickColumn } from "@/lib/domain/picking";
import { setDimension } from "@/lib/domain/sizing";
import type { ConfiguratorStore, ViewOptions } from "@/lib/state/configurator-store";
import { buildBoardsGeometry, MM } from "./boardGeometry";
import { ColumnHighlight } from "./ColumnHighlight";
import { DimensionOverlay } from "./DimensionOverlay";
import { timing, ViewerStats, type BenchmarkResult } from "./ViewerStats";
import { WoodMaterial } from "./WoodMaterial";

const BACKGROUND = "#17191c";
const CAMERA_DIRECTION = new THREE.Vector3(0.45, 0.22, 1).normalize();
const CLICK_TOLERANCE = 5;
const BENCHMARK_WARMUP = 60;
const BENCHMARK_FRAMES = 240;
const BENCHMARK_REBUILDS = 40;
const SWING = THREE.MathUtils.degToRad(60);

export interface ViewerOptions {
  /** Shows frame times, renderer counters and a benchmark over the view. */
  stats?: boolean;
  /** Pixels at the top of the view that other UI covers; the wardrobe is framed below them. */
  insetTop?: number;
}

export class WardrobeViewer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly labelRenderer = new CSS2DRenderer();
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(35, 1, 0.05, 60);
  private readonly controls: OrbitControls;
  private readonly keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
  private environment: THREE.Texture | null = null;

  private readonly root = new THREE.Group();
  private readonly content = new THREE.Group();
  private readonly dimensions = new DimensionOverlay();
  private readonly highlight = new ColumnHighlight();
  private readonly raycaster = new THREE.Raycaster();
  private doorGroups: THREE.Group[] = [];
  private ownedGeometries: THREE.BufferGeometry[] = [];

  private readonly unitBox = new THREE.BoxGeometry(1, 1, 1);
  private readonly unitCylinder = new THREE.CylinderGeometry(1, 1, 1, 24);
  private readonly unitSphere = new THREE.SphereGeometry(1, 24, 16);
  private readonly boardMaterials: Record<MaterialSlot, WoodMaterial>;
  private readonly darkMetal = new THREE.MeshStandardMaterial({ color: 0x24262a, metalness: 1, roughness: 0.38 });
  private readonly chrome = new THREE.MeshStandardMaterial({ color: 0xd4d7db, metalness: 1, roughness: 0.2 });

  private readonly resizeObserver: ResizeObserver;
  private readonly unsubscribers: (() => void)[] = [];
  private readonly stats: ViewerStats | null;
  private readonly insetTop: number;
  private benchmarkStep: (() => void) | null = null;
  private ready = false;
  private disposed = false;
  private needsRender = true;
  private lastFrame = performance.now();
  private pressed: { x: number; y: number } | null = null;
  private fitDistance = 0;

  constructor(
    private readonly container: HTMLElement,
    private readonly store: ConfiguratorStore,
    options: ViewerOptions = {},
  ) {
    const started = performance.now();
    // At a pixel ratio of 2 an aliased step is half a CSS pixel, and MSAA on a canvas that
    // large tripled the GPU time of a frame in the benchmark.
    this.renderer = new THREE.WebGLRenderer({ antialias: window.devicePixelRatio < 2 });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // The light moves with the wardrobe, not the camera, so the shadow map only changes when
    // the boards or the doors' visibility do. Drawing it every frame was most of the GPU time.
    this.renderer.shadowMap.autoUpdate = false;
    Object.assign(this.renderer.domElement.style, { display: "block", width: "100%", height: "100%" });
    container.appendChild(this.renderer.domElement);

    // CSS2DRenderer gives each label a z-index for depth order. Isolating the layer keeps those
    // inside it, so the labels never draw over the stats panel.
    Object.assign(this.labelRenderer.domElement.style, {
      position: "absolute",
      inset: "0",
      pointerEvents: "none",
      isolation: "isolate",
    });
    container.appendChild(this.labelRenderer.domElement);

    // On a phone the open panel would cover most of the wardrobe, so it starts closed there.
    const roomForStats = container.clientWidth >= 640 && container.clientHeight >= 480;
    this.stats = options.stats ? new ViewerStats(this.renderer, () => this.benchmark(), roomForStats) : null;
    if (this.stats) container.appendChild(this.stats.element);
    this.insetTop = options.insetTop ?? 0;

    this.scene.background = new THREE.Color(BACKGROUND);

    const { config, catalog } = store.getState();
    this.boardMaterials = {
      carcass: new WoodMaterial(findMaterial(catalog, config.materials.carcass).wood),
      fronts: new WoodMaterial(findMaterial(catalog, config.materials.fronts).wood),
    };

    this.scene.environmentIntensity = 0.45;

    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.bias = -0.0002;
    this.keyLight.shadow.normalBias = 0.02;
    this.keyLight.shadow.radius = 4;
    this.scene.add(this.keyLight, this.keyLight.target);

    const floor = new THREE.Mesh(new THREE.CircleGeometry(10, 64), new THREE.ShadowMaterial({ opacity: 0.45 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    this.root.add(this.content, this.highlight.group, this.dimensions.group);
    this.scene.add(this.root);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 0.8;
    this.controls.maxDistance = 14;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.04;
    this.controls.addEventListener("change", this.requestRender);

    const canvas = this.renderer.domElement;
    canvas.addEventListener("pointermove", this.handlePointerMove);
    canvas.addEventListener("pointerdown", this.handlePointerDown);
    canvas.addEventListener("pointerup", this.handlePointerUp);
    // Not pointerleave: React runs the column list's onPointerEnter while pointerout bubbles,
    // so a pointerleave would arrive after it and wipe the hover the list had just set.
    canvas.addEventListener("pointerout", this.handlePointerOut);

    this.resizeObserver = new ResizeObserver(this.handleResize);
    this.resizeObserver.observe(container);
    this.handleResize();

    this.unsubscribers.push(
      store.subscribe((state) => state.layout, (layout) => this.rebuild(layout), { fireImmediately: true }),
      store.subscribe((state) => state.config.materials, (materials) => this.applyMaterials(materials)),
      store.subscribe((state) => state.view, (view, previous) => this.applyView(view, previous)),
      store.subscribe((state) => state.selectedColumnId, () => this.updateHighlight()),
      store.subscribe((state) => state.hoveredColumnId, () => this.updateHighlight()),
    );

    this.renderer.setAnimationLoop(this.tick);
    this.stats?.recordStartup(performance.now() - started);
    void this.prepare();
  }

  /**
   * Lights the scene with a prefiltered room and compiles the shaders before the first frame,
   * through KHR_parallel_shader_compile, off the main thread: a render would otherwise wait
   * for them, which froze the page for over a second on a first visit.
   */
  private async prepare(): Promise<void> {
    const room = new RoomEnvironment();
    // The room is captured into a render target, which selects the shader variant without
    // tone mapping, so that is the one to compile.
    const capture = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    this.renderer.setRenderTarget(capture);
    await this.renderer.compileAsync(room, this.camera);
    this.renderer.setRenderTarget(null);
    capture.dispose();
    if (this.disposed) {
      room.dispose();
      return;
    }

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.environment = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();
    this.scene.environment = this.environment;
    await this.renderer.compileAsync(this.scene, this.camera);
    if (this.disposed) return;
    this.ready = true;
    this.stats?.recordReady();
    this.requestRender();
  }

  dispose(): void {
    this.disposed = true;
    this.unsubscribers.forEach((unsubscribe) => unsubscribe());
    this.resizeObserver.disconnect();
    this.renderer.setAnimationLoop(null);
    this.controls.removeEventListener("change", this.requestRender);
    this.controls.dispose();
    const canvas = this.renderer.domElement;
    canvas.removeEventListener("pointermove", this.handlePointerMove);
    canvas.removeEventListener("pointerdown", this.handlePointerDown);
    canvas.removeEventListener("pointerup", this.handlePointerUp);
    canvas.removeEventListener("pointerout", this.handlePointerOut);
    this.stats?.dispose();
    this.dimensions.dispose();
    this.clearContent();
    this.scene.traverse((object) => {
      if (object instanceof THREE.Mesh || object instanceof THREE.LineSegments) {
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material: THREE.Material) => material.dispose());
      }
    });
    [this.unitBox, this.unitCylinder, this.unitSphere].forEach((geometry) => geometry.dispose());
    [...Object.values(this.boardMaterials), this.darkMetal, this.chrome].forEach((material) => material.dispose());
    this.environment?.dispose();
    this.keyLight.shadow.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.labelRenderer.domElement.remove();
  }

  private clearContent(): void {
    this.content.clear();
    this.ownedGeometries.forEach((geometry) => geometry.dispose());
    this.ownedGeometries = [];
    this.doorGroups = [];
  }

  private rebuild(layout: WardrobeLayout): void {
    const start = performance.now();
    this.clearContent();
    const [width, height, depth] = layout.size.map((value) => value * MM);
    this.root.position.set(-width / 2, 0, -depth / 2);

    const fixedBoards: Board[] = [];
    const moving = new Map<string, { boards: Board[]; hardware: Hardware[] }>();
    const movingGroup = (id: string) => {
      let group = moving.get(id);
      if (!group) moving.set(id, (group = { boards: [], hardware: [] }));
      return group;
    };

    for (const board of layout.boards) {
      if (board.group) movingGroup(board.group).boards.push(board);
      else fixedBoards.push(board);
    }
    for (const item of layout.hardware) {
      if (item.group) movingGroup(item.group).hardware.push(item);
      else this.addHardware(this.content, item);
    }

    this.addBoards(this.content, fixedBoards);
    for (const [id, { boards, hardware }] of moving) {
      const group = new THREE.Group();
      group.name = id;
      this.addBoards(group, boards);
      hardware.forEach((item) => this.addHardware(group, item));
      this.content.add(group);
      if (boards.some((board) => board.role === "door")) this.doorGroups.push(group);
    }

    const bounds = new THREE.Box3(
      new THREE.Vector3(-width / 2, 0, -depth / 2),
      new THREE.Vector3(width / 2, height, depth / 2),
    );
    this.fitShadowCamera(bounds);
    this.frameCamera(bounds);

    const { view } = this.store.getState();
    this.doorGroups.forEach((group) => (group.visible = view.doors));
    this.renderer.shadowMap.needsUpdate = true;
    this.updateDimensions();
    this.updateHighlight();
    this.stats?.recordRebuild(performance.now() - start);
  }

  private addBoards(parent: THREE.Object3D, boards: Board[]): void {
    for (const slot of Object.keys(this.boardMaterials) as MaterialSlot[]) {
      const matching = boards.filter((board) => (board.material === "fronts" ? "fronts" : "carcass") === slot);
      if (matching.length === 0) continue;
      const geometry = buildBoardsGeometry(matching);
      this.ownedGeometries.push(geometry);
      const mesh = new THREE.Mesh(geometry, this.boardMaterials[slot]);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
    }
  }

  private applyMaterials(materials: WardrobeConfig["materials"]): void {
    const { catalog } = this.store.getState();
    for (const slot of Object.keys(this.boardMaterials) as MaterialSlot[]) {
      this.boardMaterials[slot].setParams(findMaterial(catalog, materials[slot]).wood);
    }
    this.updateDimensions();
    this.requestRender();
  }

  private addHardware(parent: THREE.Object3D, item: Hardware): void {
    const [x, y, z] = item.position.map((value) => value * MM);
    const length = item.length * MM;
    let mesh: THREE.Mesh;

    if (item.kind === "handle" && item.style === "knob") {
      mesh = new THREE.Mesh(this.unitSphere, this.darkMetal);
      mesh.scale.setScalar(0.014);
      mesh.position.set(x, y, z + 0.016);
    } else if (item.kind === "handle") {
      mesh = new THREE.Mesh(this.unitBox, this.darkMetal);
      if (item.axis === "y") mesh.scale.set(0.012, length, 0.028);
      else mesh.scale.set(length, 0.012, 0.028);
      mesh.position.set(x, y, z + 0.014);
    } else if (item.kind === "rail") {
      mesh = new THREE.Mesh(this.unitCylinder, this.chrome);
      mesh.rotation.z = Math.PI / 2;
      mesh.scale.set(0.0125, length, 0.0125);
      mesh.position.set(x, y, z);
    } else if (item.kind === "leg") {
      mesh = new THREE.Mesh(this.unitCylinder, this.darkMetal);
      mesh.scale.set(0.02, length, 0.02);
      mesh.position.set(x, y, z);
    } else {
      return;
    }

    mesh.castShadow = true;
    parent.add(mesh);
  }

  private updateDimensions(): void {
    const { layout, view, config, catalog } = this.store.getState();
    const inkOn = (slot: MaterialSlot) => {
      const { colorLight, colorDark } = findMaterial(catalog, config.materials[slot]).wood;
      return inkFor(colorLight, colorDark);
    };
    this.dimensions.group.visible = view.dimensions;
    this.dimensions.update(buildDimensions(layout, { doors: view.doors }), view.unit, {
      outside: inkFor(BACKGROUND, BACKGROUND),
      carcass: inkOn("carcass"),
      fronts: inkOn("fronts"),
    });
  }

  private applyView(view: ViewOptions, previous: ViewOptions): void {
    this.doorGroups.forEach((group) => (group.visible = view.doors));
    if (view.doors !== previous.doors) this.renderer.shadowMap.needsUpdate = true;
    if (view.unit !== previous.unit || view.doors !== previous.doors) this.updateDimensions();
    this.dimensions.group.visible = view.dimensions;
    this.requestRender();
  }

  private hoverAt(event: PointerEvent | null): void {
    const canvas = this.renderer.domElement;
    const rect = canvas.getBoundingClientRect();
    const pointer = event && {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
      radius: event.pointerType === "touch" ? 22 : 12,
    };
    if (this.dimensions.hover(pointer, this.camera, rect.width, rect.height)) this.requestRender();
    const column = pointer && !this.dimensions.hovering ? this.columnUnder(pointer.x, pointer.y, rect) : null;
    this.store.getState().hoverColumn(column);
    canvas.style.cursor = this.dimensions.hovering || column ? "pointer" : "";
  }

  private columnUnder(x: number, y: number, rect: DOMRect): string | null {
    const { layout, view } = this.store.getState();
    this.raycaster.setFromCamera(
      new THREE.Vector2((x / rect.width) * 2 - 1, 1 - (y / rect.height) * 2),
      this.camera,
    );
    const { origin, direction } = this.raycaster.ray;
    return pickColumn(
      layout,
      { origin: origin.sub(this.root.position).divideScalar(MM).toArray(), direction: direction.toArray() },
      { doors: view.doors },
    );
  }

  private isDrag(event: PointerEvent): boolean {
    const { pressed } = this;
    return pressed !== null && Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > CLICK_TOLERANCE;
  }

  private handlePointerMove = (event: PointerEvent): void => {
    if (event.pointerType !== "touch") this.hoverAt(this.isDrag(event) ? null : event);
  };

  private handlePointerDown = (event: PointerEvent): void => {
    this.pressed = { x: event.clientX, y: event.clientY };
  };

  private handlePointerUp = (event: PointerEvent): void => {
    const clicked = this.pressed !== null && event.button === 0 && !this.isDrag(event);
    const touch = event.pointerType === "touch";
    this.pressed = null;
    if (clicked || !touch) this.hoverAt(event);
    if (clicked) {
      if (this.dimensions.toggleHovered()) this.requestRender();
      else this.store.getState().selectColumn(this.store.getState().hoveredColumnId);
    }
    if (touch) this.hoverAt(null);
  };

  private handlePointerOut = (): void => {
    this.hoverAt(null);
  };

  private updateHighlight(): void {
    const { layout, selectedColumnId, hoveredColumnId } = this.store.getState();
    this.highlight.update(layout, selectedColumnId, hoveredColumnId);
    this.requestRender();
  }

  private fitShadowCamera(bounds: THREE.Box3): void {
    const center = bounds.getCenter(new THREE.Vector3());
    const radius = bounds.getBoundingSphere(new THREE.Sphere()).radius * 1.3;
    const shadowCamera = this.keyLight.shadow.camera;
    shadowCamera.left = -radius;
    shadowCamera.right = radius;
    shadowCamera.top = radius;
    shadowCamera.bottom = -radius;
    shadowCamera.near = 0.1;
    shadowCamera.far = 24;
    shadowCamera.updateProjectionMatrix();
    this.keyLight.target.position.copy(center);
    this.keyLight.position.copy(center).add(new THREE.Vector3(2.5, 3.5, 4.5));
  }

  private frameCamera(bounds: THREE.Box3): void {
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const halfFov = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const fitHeight = size.y / 2 / Math.tan(halfFov);
    const fitWidth = size.x / 2 / (Math.tan(halfFov) * this.camera.aspect);
    const fit = Math.max(fitHeight, fitWidth) * 1.45 + size.z / 2;

    if (this.fitDistance === 0) {
      this.camera.position.copy(center).addScaledVector(CAMERA_DIRECTION, fit);
    } else {
      const offset = this.camera.position.clone().sub(this.controls.target);
      this.camera.position.copy(center).addScaledVector(offset, fit / this.fitDistance);
    }
    this.controls.target.copy(center);
    this.fitDistance = fit;
    this.controls.update();
  }

  private handleResize = (): void => {
    const { clientWidth, clientHeight } = this.container;
    if (clientWidth === 0 || clientHeight === 0) return;
    this.renderer.setSize(clientWidth, clientHeight, false);
    this.labelRenderer.setSize(clientWidth, clientHeight);
    // The projection covers the area below the inset, which is what frameCamera fits, and the
    // view window reaches above it by the inset, so nothing is cut off up there either.
    const inset = Math.min(this.insetTop, clientHeight / 4);
    this.camera.aspect = clientWidth / (clientHeight - inset);
    this.camera.setViewOffset(clientWidth, clientHeight - inset, 0, -inset, clientWidth, clientHeight);
    this.requestRender();
  };

  private requestRender = (): void => {
    this.needsRender = true;
  };

  private tick = (): void => {
    if (!this.ready) return;
    const now = performance.now();
    const animating = this.dimensions.tick(Math.min((now - this.lastFrame) / 1000, 0.05));
    this.lastFrame = now;
    if (this.benchmarkStep) {
      this.benchmarkStep();
      this.needsRender = true;
    }
    const moving = this.controls.update();
    if (moving || animating || this.needsRender) {
      this.needsRender = false;
      this.stats?.beginFrame();
      this.renderer.render(this.scene, this.camera);
      this.labelRenderer.render(this.scene, this.camera);
      this.stats?.endFrame();
    }
  };

  /**
   * Rebuilds the current design at two alternating widths, then swings the camera 60° to
   * each side of where it is, rendering every frame and recording after a warm-up that lets
   * the GPU leave its idle clocks. The design and the view are restored.
   */
  private async benchmark(): Promise<BenchmarkResult> {
    const stats = this.stats!;
    const { config, layout } = this.store.getState();
    const view = { position: this.camera.position.clone(), target: this.controls.target.clone() };

    const rebuilds: number[] = [];
    for (let i = 0; i < BENCHMARK_REBUILDS; i++) {
      const next = buildLayout(setDimension(config, "width", config.dimensions.width - (i % 2) * 100));
      const start = performance.now();
      this.rebuild(next);
      rebuilds.push(performance.now() - start);
    }
    this.rebuild(layout);

    const orbit = new THREE.Spherical().setFromVector3(view.position.clone().sub(view.target));
    const front = orbit.theta;
    await new Promise<void>((resolve) => {
      let frame = -BENCHMARK_WARMUP;
      this.benchmarkStep = () => {
        if (frame === 0) stats.startRecording();
        orbit.theta = front + Math.sin((frame / BENCHMARK_FRAMES) * Math.PI * 2) * SWING;
        this.camera.position.setFromSpherical(orbit).add(view.target);
        if (++frame > BENCHMARK_FRAMES) {
          this.benchmarkStep = null;
          resolve();
        }
      };
    });
    const { info } = this.renderer;
    const result: BenchmarkResult = {
      canvas: [this.renderer.domElement.width, this.renderer.domElement.height],
      frames: BENCHMARK_FRAMES,
      cpu: { mean: 0, p95: 0 },
      gpu: null,
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      rebuild: timing(rebuilds),
    };
    const recorded = await stats.stopRecording();
    result.cpu = timing(recorded.cpu);
    if (stats.gpuSupported) result.gpu = timing(recorded.gpu);

    this.camera.position.copy(view.position);
    this.controls.target.copy(view.target);
    this.controls.update();
    this.requestRender();
    return result;
  }
}
