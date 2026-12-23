/**
 * PALIMPSEST — Three.js Isometric Laboratory Viewport
 *
 * ARCHITECTURE & OWNERSHIP NOTES:
 * - Strictly READ-ONLY observer of `SimulationSnapshot` and `SignalVisualEvent`.
 *   Never mutates simulation state, agent weights, or PRNG streams.
 * - Uses orthographic isometric projection (`azimuth = 45°`, `elevation = atan(1/sqrt(2)) ≈ 35.264°`)
 *   with simple geometric primitives and zero physics engines or external textures.
 * - GPU RESOURCE LIFECYCLE INVARIANT:
 *   Shared geometries (`signalGeo`, `ringGeo` tracked in `sharedGeometries`) are reused
 *   across packets/rings and disposed ONLY inside `dispose()`. Every per-entity and
 *   per-packet `BufferGeometry` and `Material` is explicitly disposed when removed in
 *   `clearGroupDisposing()`, `clearTransientSignals()`, `updateSelectionBracket()`,
 *   and `animate()` so long sessions and repeated preset switches do not leak WebGL memory.
 * - VISIBILITY RECOVERY:
 *   Dual `ResizeObserver` + `IntersectionObserver` hooks handle hidden-tab initialization
 *   (when `#view-experiment` starts `display: none` on Home) without permanent `1×1` canvases.
 */

import * as THREE from 'three';
import type {
  AgentSnapshot,
  SignalVisualEvent,
  SimulationSnapshot,
} from '../engine/types.ts';
import { getDiscreteColor, LAB_COLORS } from './palette.ts';

interface ActiveSignalAnim {
  mesh: THREE.Mesh;
  line: THREE.Line;
  start: THREE.Vector3;
  control: THREE.Vector3;
  end: THREE.Vector3;
  progress: number;
  duration: number;
  success: boolean;
  targetRingPos: THREE.Vector3;
  ringSpawned: boolean;
}

interface PulseRingAnim {
  mesh: THREE.Mesh;
  age: number;
  duration: number;
}

interface AgentVisualNode {
  id: string;
  role: 'sender' | 'receiver';
  index: number;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  barMesh: THREE.Mesh;
  baseRing: THREE.Mesh;
  position: THREE.Vector3;
}

export type ViewportSelection =
  | { kind: 'agent'; id: string }
  | { kind: 'archive' }
  | null;

export interface ViewportDiagnostics {
  readonly rendererStatus: 'webgl_active' | 'fallback_no_webgl' | 'zero_size_waiting' | 'disposed';
  readonly renderedAgentCount: number;
  readonly renderedSenderCount: number;
  readonly renderedReceiverCount: number;
  readonly renderedStateCount: number;
  readonly canvasWidth: number;
  readonly canvasHeight: number;
  readonly activeSignalCount: number;
}

export class WorldViewport {
  private readonly container: HTMLElement;
  private renderer: THREE.WebGLRenderer | null = null;
  private rendererStatus: ViewportDiagnostics['rendererStatus'] = 'zero_size_waiting';
  private scene: THREE.Scene;
  private camera: THREE.OrthographicCamera;

  private readonly stateNodes: THREE.Group[] = [];
  private readonly statePositions: THREE.Vector3[] = [];
  private readonly stateHaloMeshes: THREE.Mesh[] = [];

  private readonly agentNodes: Map<string, AgentVisualNode> = new Map();
  private readonly senderPositions: THREE.Vector3[] = [];
  private readonly receiverPositions: THREE.Vector3[] = [];

  private readonly dynamicGroup = new THREE.Group();
  private readonly archiveGroup = new THREE.Group();
  private readonly signalGroup = new THREE.Group();
  private archiveHitMesh: THREE.Mesh | null = null;
  private selectionBracket: THREE.LineSegments | null = null;

  private readonly reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  private readonly activeSignals: ActiveSignalAnim[] = [];
  private readonly activePulses: PulseRingAnim[] = [];

  private currentLayoutKey = '';
  private currentArchiveKey = '';
  private selection: ViewportSelection = null;
  private animationsEnabled = true;
  private lastCanvasWidth = 0;
  private lastCanvasHeight = 0;

  // Isometric camera orbit/zoom state
  private azimuth = Math.PI / 4;
  private elevation = Math.atan(1 / Math.sqrt(2)); // True isometric ~35.264°
  private cameraRadius = 26;
  private frustumSize = 15.8;
  private isDragging = false;
  private pointerDownPos = { x: 0, y: 0 };
  private lastPointerPos = { x: 0, y: 0 };

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNDC = new THREE.Vector2();

  private rafId: number | null = null;
  private lastFrameTime = 0;
  private resizeObserver: ResizeObserver | null = null;
  private intersectionObserver: IntersectionObserver | null = null;
  private readonly onSelect: (selection: ViewportSelection) => void;
  private onWindowPointerMove: ((e: PointerEvent) => void) | null = null;
  private onWindowPointerUp: ((e: PointerEvent) => void) | null = null;

  // Shared lightweight geometries reused across entities/packets (disposed only in dispose())
  private readonly signalGeo = new THREE.OctahedronGeometry(0.3, 0);
  private readonly ringGeo = new THREE.RingGeometry(0.42, 0.58, 24);
  private readonly sharedGeometries: Set<THREE.BufferGeometry> = new Set([
    this.signalGeo,
    this.ringGeo,
  ]);

  constructor(container: HTMLElement, onSelect: (selection: ViewportSelection) => void) {
    this.container = container;
    this.onSelect = onSelect;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#181a1c');

    const initW = container.clientWidth;
    const initH = container.clientHeight;
    const aspect = Math.max(1, initW) / Math.max(1, initH);
    this.camera = new THREE.OrthographicCamera(
      (-this.frustumSize * aspect) / 2,
      (this.frustumSize * aspect) / 2,
      this.frustumSize / 2,
      -this.frustumSize / 2,
      0.1,
      100,
    );
    this.updateCameraTransform();

    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'low-power',
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(Math.max(1, initW), Math.max(1, initH));
      this.lastCanvasWidth = initW;
      this.lastCanvasHeight = initH;
      this.rendererStatus = initW > 0 && initH > 0 ? 'webgl_active' : 'zero_size_waiting';
      this.renderer.domElement.style.display = 'block';
      this.renderer.domElement.style.width = '100%';
      this.renderer.domElement.style.height = '100%';
      this.renderer.domElement.setAttribute('aria-label', 'Isometric simulation laboratory stage');
      container.appendChild(this.renderer.domElement);
    } catch {
      this.rendererStatus = 'fallback_no_webgl';
      const fallback = document.createElement('div');
      fallback.className = 'viewport-fallback';
      fallback.textContent =
        'WebGL context unavailable in this browser environment. Headless simulation engine and 2D instruments remain fully active.';
      container.appendChild(fallback);
      return;
    }

    this.buildStaticStage();
    this.scene.add(this.dynamicGroup);
    this.scene.add(this.archiveGroup);
    this.scene.add(this.signalGroup);

    this.bindInteractions();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
    if (typeof IntersectionObserver !== 'undefined') {
      this.intersectionObserver = new IntersectionObserver((entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          this.handleResize();
        }
      });
      this.intersectionObserver.observe(container);
    }

    this.lastFrameTime = performance.now();
    this.animate(this.lastFrameTime);
  }

  public getDiagnostics(): ViewportDiagnostics {
    return {
      rendererStatus: this.rendererStatus,
      renderedAgentCount: this.agentNodes.size,
      renderedSenderCount: this.senderPositions.length,
      renderedReceiverCount: this.receiverPositions.length,
      renderedStateCount: this.stateNodes.length,
      canvasWidth: this.lastCanvasWidth,
      canvasHeight: this.lastCanvasHeight,
      activeSignalCount: this.activeSignals.length,
    };
  }

  public setAnimationsEnabled(enabled: boolean): void {
    this.animationsEnabled = enabled;
    if (!enabled) {
      this.clearTransientSignals();
    }
  }

  public resetCamera(): void {
    this.azimuth = Math.PI / 4;
    this.elevation = Math.atan(1 / Math.sqrt(2));
    this.frustumSize = 15.8;
    this.updateCameraTransform();
    this.handleResize();
  }

  public resize(): void {
    this.handleResize();
  }

  public setSelection(selection: ViewportSelection): void {
    this.selection = selection;
    this.updateSelectionBracket();
  }

  /**
   * Synchronize scene meshes with an immutable SimulationSnapshot.
   */
  public applySnapshot(snapshot: SimulationSnapshot): void {
    if (!this.renderer) return;

    if (
      this.container.clientWidth > 0 &&
      this.container.clientHeight > 0 &&
      (this.lastCanvasWidth !== this.container.clientWidth ||
        this.lastCanvasHeight !== this.container.clientHeight)
    ) {
      this.handleResize();
    }

    const layoutKey = `${snapshot.config.numStates}:${snapshot.config.numSenders}:${snapshot.config.numReceivers}`;
    if (layoutKey !== this.currentLayoutKey) {
      this.currentLayoutKey = layoutKey;
      this.rebuildEntities(snapshot);
    }

    // Update agent bar metrics & IDs
    const currentAgents = new Map<string, AgentSnapshot>();
    for (const a of snapshot.agents) {
      currentAgents.set(`${a.role}:${a.index}`, a);
    }

    for (const node of this.agentNodes.values()) {
      const a = currentAgents.get(`${node.role}:${node.index}`);
      if (!a) continue;
      node.id = a.id;
      node.hitMesh.userData.agentId = a.id;

      // Vertical bar reflects recent accuracy (0..1)
      const h = Math.max(0.12, a.recentAccuracy * 1.35);
      node.barMesh.scale.y = h;
      node.barMesh.position.y = 0.72 + h * 0.5;
      const barMat = node.barMesh.material as THREE.MeshBasicMaterial;
      barMat.color.set(
        a.recentAccuracy >= 0.7
          ? LAB_COLORS.sage
          : a.recentAccuracy >= 0.4
            ? LAB_COLORS.amber
            : LAB_COLORS.inkMuted,
      );
    }

    // Rebuild archive monolith only when archive state changes
    const arch = snapshot.activeArchiveSummary;
    const archKey = `${snapshot.generation}:${arch.conditionApplied}:${arch.originalRecordCount}:${arch.retainedRecordCount}:${arch.recordSymbolSamples.join(',')}`;
    if (archKey !== this.currentArchiveKey) {
      this.currentArchiveKey = archKey;
      this.rebuildArchiveStructure(snapshot);
    }

    this.updateSelectionBracket();
    this.renderer.render(this.scene, this.camera);
  }

  /**
   * Spawn crisp geometric communication packets for incoming visual events.
   */
  public enqueueVisualEvents(events: readonly SignalVisualEvent[]): void {
    if (this.reduceMotion?.matches || !this.renderer || !this.animationsEnabled || events.length === 0) return;

    const archiveOrigin = new THREE.Vector3(0, 1.35, -4.6);

    for (const ev of events) {
      if (this.activeSignals.length >= 24) break;
      const senderPos = this.senderPositions[ev.senderIndex];
      const receiverPos = this.receiverPositions[ev.receiverIndex];
      const statePos = this.statePositions[ev.targetState];
      if (!senderPos || !receiverPos) continue;

      const color = getDiscreteColor(ev.symbol);

      if (ev.phase === 'archive_exposure') {
        // Archive -> Sender and Archive -> Receiver reading pulses
        this.spawnSignalArc(
          archiveOrigin,
          senderPos.clone().add(new THREE.Vector3(0, 0.75, 0)),
          color,
          ev.success,
          0.55,
        );
        this.spawnSignalArc(
          archiveOrigin,
          receiverPos.clone().add(new THREE.Vector3(0, 0.75, 0)),
          color,
          ev.success,
          0.55,
        );
      } else {
        // Step 1: Sender observes Target State (halo pulse + observation arc from State -> Sender)
        if (statePos && this.stateHaloMeshes[ev.targetState]) {
          const stateColor = getDiscreteColor(ev.targetState);
          this.spawnPulseRing(statePos.clone().setY(0.08), stateColor, 0.7);
          this.spawnSignalArc(
            statePos.clone().add(new THREE.Vector3(0.3, 0.7, 0)),
            senderPos.clone().add(new THREE.Vector3(-0.3, 0.75, 0)),
            stateColor,
            true,
            0.32,
          );
        }
        // Step 2-3: Sender transmits discrete symbol across isolated channel to Receiver
        const start = senderPos.clone().add(new THREE.Vector3(0.25, 0.9, 0));
        const end = receiverPos.clone().add(new THREE.Vector3(-0.25, 0.9, 0));
        this.spawnSignalArc(start, end, color, ev.success, 0.68);
      }
    }
  }

  /**
   * Recursively dispose all non-shared Three.js geometries and materials in an Object3D subtree
   * to prevent GPU memory leaks across experiment resets, archive rebuilds, and unmount.
   */
  private disposeObjectTree(root: THREE.Object3D, includeShared = false): void {
    root.traverse((obj) => {
      if (
        obj instanceof THREE.Mesh ||
        obj instanceof THREE.Line ||
        obj instanceof THREE.LineSegments
      ) {
        const geom = obj.geometry as THREE.BufferGeometry | undefined;
        if (geom && (includeShared || !this.sharedGeometries.has(geom))) {
          geom.dispose();
        }
        const mat = obj.material;
        if (Array.isArray(mat)) {
          for (const m of mat) m.dispose();
        } else if (mat) {
          mat.dispose();
        }
      }
    });
  }

  private clearGroupDisposing(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0]!;
      group.remove(child);
      this.disposeObjectTree(child, false);
    }
  }

  public dispose(): void {
    this.rendererStatus = 'disposed';
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.onWindowPointerMove) {
      window.removeEventListener('pointermove', this.onWindowPointerMove);
      this.onWindowPointerMove = null;
    }
    if (this.onWindowPointerUp) {
      window.removeEventListener('pointerup', this.onWindowPointerUp);
      this.onWindowPointerUp = null;
    }
    this.resizeObserver?.disconnect();
    this.intersectionObserver?.disconnect();
    this.clearTransientSignals();
    this.clearGroupDisposing(this.dynamicGroup);
    this.clearGroupDisposing(this.archiveGroup);
    this.disposeObjectTree(this.scene, true);
    this.signalGeo.dispose();
    this.ringGeo.dispose();
    this.renderer?.dispose();
    if (this.renderer?.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }

  private buildStaticStage(): void {
    // Soft neutral laboratory lighting
    const ambient = new THREE.AmbientLight('#cfd8d3', 0.82);
    this.scene.add(ambient);

    const keyLight = new THREE.DirectionalLight('#fff4e0', 0.95);
    keyLight.position.set(10, 18, 12);
    this.scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#8ec9be', 0.35);
    fillLight.position.set(-12, 8, -10);
    this.scene.add(fillLight);

    // Architectural tabletop slab
    const slabGeo = new THREE.BoxGeometry(17.2, 0.45, 13.6);
    const slabMat = new THREE.MeshLambertMaterial({ color: '#1b201e' });
    const slab = new THREE.Mesh(slabGeo, slabMat);
    slab.position.set(0, -0.24, 0);
    this.scene.add(slab);

    const slabEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(slabGeo),
      new THREE.LineBasicMaterial({ color: '#39453f' }),
    );
    slabEdges.position.copy(slab.position);
    this.scene.add(slabEdges);

    // Precision grid overlay
    const grid = new THREE.GridHelper(16, 16, '#39453f', '#252c28');
    grid.position.set(0, 0.005, 0);
    this.scene.add(grid);

    // Channel isolation barrier markings (x = 0)
    const barrierMat = new THREE.LineDashedMaterial({
      color: '#5a6b62',
      dashSize: 0.35,
      gapSize: 0.25,
    });
    const barrierGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.03, -2.5),
      new THREE.Vector3(0, 0.03, 5.8),
    ]);
    const barrierLine = new THREE.Line(barrierGeo, barrierMat);
    barrierLine.computeLineDistances();
    this.scene.add(barrierLine);

    // Subtle zone bay pads: States (-6.2), Senders (-2.9), Receivers (+3.1)
    this.addZonePad(-6.2, 1.0, 2.2, 9.6, '#212724', '#38433d');
    this.addZonePad(-2.9, 1.0, 2.5, 9.6, '#202624', '#3e4a44');
    this.addZonePad(3.1, 1.0, 2.5, 9.6, '#202624', '#3e4a44');

    // Archive pedestal pad (center-rear z = -4.6)
    this.addZonePad(0, -4.6, 5.4, 2.5, '#232926', '#525e56');
  }

  private addZonePad(
    x: number,
    z: number,
    width: number,
    depth: number,
    fillHex: string,
    edgeHex: string,
  ): void {
    const geo = new THREE.BoxGeometry(width, 0.06, depth);
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: fillHex }));
    mesh.position.set(x, 0.03, z);
    this.scene.add(mesh);

    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geo),
      new THREE.LineBasicMaterial({ color: edgeHex }),
    );
    edges.position.copy(mesh.position);
    this.scene.add(edges);
  }

  private createStateGeometry(stateIdx: number): THREE.BufferGeometry {
    switch (stateIdx % 8) {
      case 0:
        return new THREE.BoxGeometry(0.62, 0.62, 0.62);
      case 1:
        return new THREE.OctahedronGeometry(0.45, 0);
      case 2:
        return new THREE.TetrahedronGeometry(0.5, 0);
      case 3:
        return new THREE.CylinderGeometry(0.32, 0.32, 0.64, 6);
      case 4:
        return new THREE.DodecahedronGeometry(0.42, 0);
      case 5:
        return new THREE.ConeGeometry(0.4, 0.72, 5);
      case 6:
        return new THREE.TorusGeometry(0.3, 0.12, 8, 16);
      default:
        return new THREE.IcosahedronGeometry(0.42, 0);
    }
  }

  private rebuildEntities(snapshot: SimulationSnapshot): void {
    // Dispose and clear existing dynamic objects before rebuilding layout
    this.clearGroupDisposing(this.dynamicGroup);
    this.stateNodes.length = 0;
    this.statePositions.length = 0;
    this.stateHaloMeshes.length = 0;
    this.agentNodes.clear();
    this.senderPositions.length = 0;
    this.receiverPositions.length = 0;

    const { numStates, numSenders, numReceivers } = snapshot.config;

    // 1. Build Target State / Resource Polyhedra (x = -6.2)
    const stateSpan = Math.min(8.2, Math.max(3.6, (numStates - 1) * 1.45));
    for (let s = 0; s < numStates; s++) {
      const z = numStates === 1 ? 1.0 : 1.0 - stateSpan / 2 + (s / (numStates - 1)) * stateSpan;
      const pos = new THREE.Vector3(-6.2, 0, z);
      this.statePositions.push(pos);

      const group = new THREE.Group();
      group.position.copy(pos);

      const color = getDiscreteColor(s);
      const pedGeo = new THREE.CylinderGeometry(0.44, 0.5, 0.16, 8);
      const ped = new THREE.Mesh(pedGeo, new THREE.MeshLambertMaterial({ color: '#2b322e' }));
      ped.position.y = 0.14;
      group.add(ped);

      const geom = this.createStateGeometry(s);
      const mesh = new THREE.Mesh(geom, new THREE.MeshLambertMaterial({ color }));
      mesh.position.y = 0.68;
      group.add(mesh);

      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(geom),
        new THREE.LineBasicMaterial({ color: '#131615' }),
      );
      edges.position.copy(mesh.position);
      group.add(edges);

      const halo = new THREE.Mesh(
        this.ringGeo,
        new THREE.MeshBasicMaterial({
          color,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.45,
        }),
      );
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = 0.08;
      group.add(halo);
      this.stateHaloMeshes.push(halo);

      this.dynamicGroup.add(group);
      this.stateNodes.push(group);
    }

    // 2. Build Sender Agents (x = -2.9) — directional geometric prisms
    const senderSpan = Math.min(8.0, Math.max(3.4, (numSenders - 1) * 1.55));
    for (let i = 0; i < numSenders; i++) {
      const z =
        numSenders === 1 ? 1.0 : 1.0 - senderSpan / 2 + (i / (numSenders - 1)) * senderSpan;
      const pos = new THREE.Vector3(-2.9, 0, z);
      this.senderPositions.push(pos);
      const agentSnap = snapshot.agents.find((a) => a.role === 'sender' && a.index === i);
      const id = agentSnap?.id ?? `G${snapshot.generation}-S${i}`;
      const node = this.createAgentMesh(id, 'sender', i, pos);
      this.agentNodes.set(`sender:${i}`, node);
      this.dynamicGroup.add(node.group);
    }

    // 3. Build Receiver Agents (x = +3.1) — geometric dish/column nodes
    const receiverSpan = Math.min(8.0, Math.max(3.4, (numReceivers - 1) * 1.55));
    for (let j = 0; j < numReceivers; j++) {
      const z =
        numReceivers === 1 ? 1.0 : 1.0 - receiverSpan / 2 + (j / (numReceivers - 1)) * receiverSpan;
      const pos = new THREE.Vector3(3.1, 0, z);
      this.receiverPositions.push(pos);
      const agentSnap = snapshot.agents.find((a) => a.role === 'receiver' && a.index === j);
      const id = agentSnap?.id ?? `G${snapshot.generation}-R${j}`;
      const node = this.createAgentMesh(id, 'receiver', j, pos);
      this.agentNodes.set(`receiver:${j}`, node);
      this.dynamicGroup.add(node.group);
    }
  }

  private createAgentMesh(
    id: string,
    role: 'sender' | 'receiver',
    index: number,
    pos: THREE.Vector3,
  ): AgentVisualNode {
    const group = new THREE.Group();
    group.position.copy(pos);

    const bodyColor = role === 'sender' ? '#3d4c45' : '#35454a';
    const accentColor = role === 'sender' ? LAB_COLORS.amber : LAB_COLORS.teal;

    const bodyGeo =
      role === 'sender'
        ? new THREE.CylinderGeometry(0.32, 0.48, 0.65, 4)
        : new THREE.CylinderGeometry(0.46, 0.36, 0.65, 8);
    const body = new THREE.Mesh(bodyGeo, new THREE.MeshLambertMaterial({ color: bodyColor }));
    body.position.y = 0.39;
    if (role === 'sender') {
      body.rotation.y = Math.PI / 4;
    }
    body.userData.agentId = id;
    group.add(body);

    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(bodyGeo),
      new THREE.LineBasicMaterial({ color: accentColor }),
    );
    edges.position.copy(body.position);
    edges.rotation.copy(body.rotation);
    group.add(edges);

    // Directional nose indicator pointing toward channel
    const noseGeo = new THREE.ConeGeometry(0.14, 0.32, 4);
    const nose = new THREE.Mesh(noseGeo, new THREE.MeshBasicMaterial({ color: accentColor }));
    nose.rotation.z = role === 'sender' ? -Math.PI / 2 : Math.PI / 2;
    nose.position.set(role === 'sender' ? 0.5 : -0.5, 0.44, 0);
    group.add(nose);

    // Vertical accuracy gauge bar rising above the agent
    const barGeo = new THREE.BoxGeometry(0.16, 1.0, 0.16);
    const barMesh = new THREE.Mesh(barGeo, new THREE.MeshBasicMaterial({ color: LAB_COLORS.inkMuted }));
    barMesh.scale.y = 0.1;
    barMesh.position.y = 0.78;
    group.add(barMesh);

    // Subtle floor ring
    const baseRing = new THREE.Mesh(
      this.ringGeo,
      new THREE.MeshBasicMaterial({
        color: accentColor,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.32,
      }),
    );
    baseRing.rotation.x = -Math.PI / 2;
    baseRing.position.y = 0.08;
    group.add(baseRing);

    return {
      id,
      role,
      index,
      group,
      hitMesh: body,
      barMesh,
      baseRing,
      position: pos,
    };
  }

  private rebuildArchiveStructure(snapshot: SimulationSnapshot): void {
    this.clearGroupDisposing(this.archiveGroup);
    this.archiveHitMesh = null;

    const arch = snapshot.activeArchiveSummary;
    const condition = snapshot.config.condition;
    const basePos = new THREE.Vector3(0, 0.08, -4.6);

    // Outer frame rack (reminiscent of 1980s tape/punch-card memory rack)
    const rackGeo = new THREE.BoxGeometry(4.4, 1.65, 1.45);
    // Invisible pickable bounding box for clicking the Archive Monolith
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const hitMesh = new THREE.Mesh(rackGeo, hitMat);
    hitMesh.position.set(basePos.x, basePos.y + 0.84, basePos.z);
    hitMesh.userData.pickKind = 'archive';
    this.archiveGroup.add(hitMesh);
    this.archiveHitMesh = hitMesh;

    const rackEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(rackGeo),
      new THREE.LineBasicMaterial({
        color:
          condition === 'direct_state_transfer'
            ? LAB_COLORS.amber
            : condition === 'no_archive'
              ? '#43484e'
              : '#748278',
      }),
    );
    rackEdges.position.set(basePos.x, basePos.y + 0.84, basePos.z);
    this.archiveGroup.add(rackEdges);

    if (condition === 'direct_state_transfer') {
      // Positive control: direct luminous conduit beam bridging ancestral weights
      const beamGeo = new THREE.BoxGeometry(3.9, 0.32, 0.42);
      const beam = new THREE.Mesh(beamGeo, new THREE.MeshLambertMaterial({ color: LAB_COLORS.amber }));
      beam.position.set(basePos.x, basePos.y + 0.85, basePos.z);
      this.archiveGroup.add(beam);
      return;
    }

    if (arch.retainedRecordCount === 0) {
      // Vacant archive bay (Gen 0 or no_archive)
      const emptyMarkerGeo = new THREE.BoxGeometry(3.8, 0.06, 0.9);
      const emptyMarker = new THREE.Mesh(
        emptyMarkerGeo,
        new THREE.MeshBasicMaterial({ color: '#272f2b' }),
      );
      emptyMarker.position.set(basePos.x, basePos.y + 0.06, basePos.z);
      this.archiveGroup.add(emptyMarker);
      return;
    }

    // Render 24 discrete record memory strata slots
    const slots = 24;
    const retainedRatio =
      arch.originalRecordCount > 0 ? arch.retainedRecordCount / arch.originalRecordCount : 1;
    const slabGeo = new THREE.BoxGeometry(0.13, 0.95, 0.88);

    for (let i = 0; i < slots; i++) {
      // Visually reflect partial deletion as literal erased gaps
      const isDeletedSlot =
        condition === 'partial_deletion' &&
        ((i * 7 + 3) % slots) >= Math.round(retainedRatio * slots);

      const x = basePos.x - 1.9 + (i / (slots - 1)) * 3.8;
      if (isDeletedSlot) {
        const ghost = new THREE.LineSegments(
          new THREE.EdgesGeometry(slabGeo),
          new THREE.LineBasicMaterial({ color: '#39423d' }),
        );
        ghost.position.set(x, basePos.y + 0.62, basePos.z);
        this.archiveGroup.add(ghost);
        continue;
      }

      const sampleIdx =
        arch.recordSymbolSamples.length > 0 ? i % arch.recordSymbolSamples.length : 0;
      const sym = arch.recordSymbolSamples[sampleIdx] ?? i % snapshot.config.numSymbols;
      const reward = arch.recordRewardSamples[sampleIdx] ?? 1;

      const color =
        condition === 'unrelated_archive'
          ? LAB_COLORS.slateBlue
          : getDiscreteColor(sym);
      const slab = new THREE.Mesh(
        slabGeo,
        new THREE.MeshLambertMaterial({
          color,
          transparent: true,
          opacity: reward === 1 ? 0.92 : 0.35,
        }),
      );
      const heightFactor = reward === 1 ? 1.0 : 0.45;
      slab.scale.y = heightFactor;
      slab.position.set(x, basePos.y + 0.14 + 0.47 * heightFactor, basePos.z);
      this.archiveGroup.add(slab);
    }
  }

  private spawnSignalArc(
    start: THREE.Vector3,
    end: THREE.Vector3,
    colorHex: string,
    success: boolean,
    duration: number,
  ): void {
    const mid = start.clone().lerp(end, 0.5);
    mid.y += 1.65;

    const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
    const pts = curve.getPoints(16);
    const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
    const lineMat = new THREE.LineBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.48,
    });
    const line = new THREE.Line(lineGeo, lineMat);
    this.signalGroup.add(line);

    const mesh = new THREE.Mesh(
      this.signalGeo,
      new THREE.MeshBasicMaterial({ color: colorHex }),
    );
    mesh.position.copy(start);
    this.signalGroup.add(mesh);

    this.activeSignals.push({
      mesh,
      line,
      start: start.clone(),
      control: mid,
      end: end.clone(),
      progress: 0,
      duration,
      success,
      targetRingPos: end.clone().setY(0.1),
      ringSpawned: false,
    });
  }

  private spawnPulseRing(pos: THREE.Vector3, colorHex: string, duration: number): void {
    const mesh = new THREE.Mesh(
      this.ringGeo,
      new THREE.MeshBasicMaterial({
        color: colorHex,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.copy(pos);
    this.signalGroup.add(mesh);
    this.activePulses.push({ mesh, age: 0, duration });
  }

  private clearTransientSignals(): void {
    for (const s of this.activeSignals) {
      this.signalGroup.remove(s.mesh);
      this.signalGroup.remove(s.line);
      s.line.geometry.dispose();
      (s.line.material as THREE.Material).dispose();
      (s.mesh.material as THREE.Material).dispose();
    }
    this.activeSignals.length = 0;
    for (const p of this.activePulses) {
      this.signalGroup.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
    }
    this.activePulses.length = 0;
  }

  private updateSelectionBracket(): void {
    if (this.selectionBracket) {
      this.scene.remove(this.selectionBracket);
      this.selectionBracket.geometry.dispose();
      (this.selectionBracket.material as THREE.Material).dispose();
      this.selectionBracket = null;
    }
    if (!this.selection) return;

    if (this.selection.kind === 'archive') {
      const geo = new THREE.BoxGeometry(4.85, 1.95, 1.85);
      const edgesGeo = new THREE.EdgesGeometry(geo);
      geo.dispose(); // Temporary source geometry is no longer needed once EdgesGeometry is built
      const bracket = new THREE.LineSegments(
        edgesGeo,
        new THREE.LineBasicMaterial({ color: LAB_COLORS.sage }),
      );
      bracket.position.set(0, 0.94, -4.6);
      this.scene.add(bracket);
      this.selectionBracket = bracket;
      return;
    }

    let target: AgentVisualNode | undefined;
    for (const node of this.agentNodes.values()) {
      if (node.id === this.selection.id) {
        target = node;
        break;
      }
    }
    if (!target) return;

    const geo = new THREE.BoxGeometry(1.25, 2.2, 1.25);
    const edgesGeo = new THREE.EdgesGeometry(geo);
    geo.dispose();
    const bracket = new THREE.LineSegments(
      edgesGeo,
      new THREE.LineBasicMaterial({ color: LAB_COLORS.sage }),
    );
    bracket.position.set(target.position.x, 1.15, target.position.z);
    this.scene.add(bracket);
    this.selectionBracket = bracket;
  }

  private updateCameraTransform(): void {
    const cosEl = Math.cos(this.elevation);
    this.camera.position.set(
      this.cameraRadius * cosEl * Math.sin(this.azimuth),
      this.cameraRadius * Math.sin(this.elevation),
      this.cameraRadius * cosEl * Math.cos(this.azimuth),
    );
    this.camera.lookAt(0, 0.3, -0.4);
  }

  private handleResize(): void {
    if (!this.renderer) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width <= 0 || height <= 0) {
      this.rendererStatus = 'zero_size_waiting';
      return;
    }
    this.lastCanvasWidth = width;
    this.lastCanvasHeight = height;
    this.rendererStatus = 'webgl_active';

    const aspect = width / height;
    this.camera.left = (-this.frustumSize * aspect) / 2;
    this.camera.right = (this.frustumSize * aspect) / 2;
    this.camera.top = this.frustumSize / 2;
    this.camera.bottom = -this.frustumSize / 2;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.renderer.render(this.scene, this.camera);
  }

  private getPickableObjects(): THREE.Object3D[] {
    const objects: THREE.Object3D[] = Array.from(this.agentNodes.values()).map((n) => n.hitMesh);
    if (this.archiveHitMesh) {
      objects.push(this.archiveHitMesh);
    }
    return objects;
  }

  private bindInteractions(): void {
    if (!this.renderer) return;
    const dom = this.renderer.domElement;

    dom.addEventListener('pointerdown', (e) => {
      this.isDragging = true;
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
      this.lastPointerPos = { x: e.clientX, y: e.clientY };
    });

    dom.addEventListener('pointermove', (e) => {
      if (this.isDragging) return;
      const rect = dom.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      this.pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.pointerNDC, this.camera);
      const hits = this.raycaster.intersectObjects(this.getPickableObjects(), false);
      dom.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
    });

    this.onWindowPointerMove = (e: PointerEvent) => {
      if (!this.isDragging) return;
      dom.style.cursor = 'grabbing';
      const dx = e.clientX - this.lastPointerPos.x;
      const dy = e.clientY - this.lastPointerPos.y;
      this.lastPointerPos = { x: e.clientX, y: e.clientY };

      this.azimuth -= dx * 0.006;
      this.elevation = Math.min(1.32, Math.max(0.28, this.elevation + dy * 0.005));
      this.updateCameraTransform();
    };

    this.onWindowPointerUp = (e: PointerEvent) => {
      if (!this.isDragging) return;
      this.isDragging = false;
      dom.style.cursor = 'grab';
      const dist = Math.hypot(
        e.clientX - this.pointerDownPos.x,
        e.clientY - this.pointerDownPos.y,
      );
      if (dist < 5) {
        this.pickObjectAt(e.clientX, e.clientY);
      }
    };

    window.addEventListener('pointermove', this.onWindowPointerMove);
    window.addEventListener('pointerup', this.onWindowPointerUp);

    dom.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.frustumSize = Math.min(26, Math.max(8, this.frustumSize + e.deltaY * 0.01));
        this.handleResize();
      },
      { passive: false },
    );
  }

  private pickObjectAt(clientX: number, clientY: number): void {
    if (!this.renderer) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (
      rect.width <= 0 ||
      rect.height <= 0 ||
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    ) {
      return;
    }
    this.pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hits = this.raycaster.intersectObjects(this.getPickableObjects(), false);
    if (hits.length > 0) {
      const obj = hits[0]!.object;
      if (obj.userData.pickKind === 'archive') {
        this.selection = { kind: 'archive' };
        this.updateSelectionBracket();
        this.onSelect(this.selection);
        return;
      }
      const agentId = obj.userData.agentId as string | undefined;
      if (agentId) {
        this.selection = { kind: 'agent', id: agentId };
        this.updateSelectionBracket();
        this.onSelect(this.selection);
        return;
      }
    } else {
      // Clicking empty canvas returns context to the active experiment
      this.selection = null;
      this.updateSelectionBracket();
      this.onSelect(null);
    }
  }

  private animate = (now: number): void => {
    this.rafId = requestAnimationFrame(this.animate);
    const dt = Math.min(0.1, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;

    // Gentle rotation of state polyhedra for visual clarity
    for (let i = 0; i < this.stateNodes.length; i++) {
      const mesh = this.stateNodes[i]?.children[1];
      if (mesh && !this.reduceMotion?.matches) {
        mesh.rotation.y += dt * 0.38;
      }
    }

    // Advance signal packet arcs
    for (let i = this.activeSignals.length - 1; i >= 0; i--) {
      const sig = this.activeSignals[i]!;
      sig.progress += dt / sig.duration;
      const t = Math.min(1, sig.progress);
      // Quadratic Bezier interpolation
      const inv = 1 - t;
      sig.mesh.position.set(
        inv * inv * sig.start.x + 2 * inv * t * sig.control.x + t * t * sig.end.x,
        inv * inv * sig.start.y + 2 * inv * t * sig.control.y + t * t * sig.end.y,
        inv * inv * sig.start.z + 2 * inv * t * sig.control.z + t * t * sig.end.z,
      );
      sig.mesh.rotation.y += dt * 4.5;

      const lineMat = sig.line.material as THREE.LineBasicMaterial;
      lineMat.opacity = Math.max(0, 0.5 * (1 - t * 0.8));

      if (t >= 1) {
        if (!sig.ringSpawned) {
          sig.ringSpawned = true;
          this.spawnPulseRing(
            sig.targetRingPos,
            sig.success ? LAB_COLORS.teal : LAB_COLORS.vermilion,
            0.48,
          );
        }
        this.signalGroup.remove(sig.mesh);
        this.signalGroup.remove(sig.line);
        sig.line.geometry.dispose();
        (sig.line.material as THREE.Material).dispose();
        (sig.mesh.material as THREE.Material).dispose();
        this.activeSignals.splice(i, 1);
      }
    }

    // Advance outcome pulse rings
    for (let i = this.activePulses.length - 1; i >= 0; i--) {
      const p = this.activePulses[i]!;
      p.age += dt;
      const t = Math.min(1, p.age / p.duration);
      const scale = 0.85 + t * 1.4;
      p.mesh.scale.set(scale, scale, 1);
      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.85 * (1 - t);
      if (t >= 1) {
        this.signalGroup.remove(p.mesh);
        mat.dispose();
        this.activePulses.splice(i, 1);
      }
    }

    this.renderer?.render(this.scene, this.camera);
  };
}
