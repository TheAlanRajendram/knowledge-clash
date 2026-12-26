import * as THREE from 'three';
import type { TvState } from '../types/game';
import type { HostMood } from '../data/voiceManifest';
import { voiceDirector } from '../utils/voiceDirector';
import {
  createAnimatedLedWall,
  createBeamTexture,
  createSoftGlowTexture,
  createStudioFloorTexture,
} from './studioMaterials';
import { createHostCharacter } from './hostCharacter';
import {
  createContestantPodium,
  type ContestantPodiumHandle,
  type ContestantReaction,
} from './contestantAvatars';
import {
  createBombProp,
  createCategoryDoorsProp,
  createGoldVaultProp,
  createPyramid3DProp,
  createStealBeamProp,
  createWinnerPodiumProp,
} from './stageProps';

export interface StudioRuntimeState {
  tvState: TvState | null;
  attractMode?: boolean;
  hostMood: HostMood;
  getVoiceLevel: () => number;
}

interface LightingTheme {
  primary: string;
  accent: string;
  ambientHex: number;
  keyHex: number;
  beamHexA: number;
  beamHexB: number;
  fogHex: number;
  energy: number;
  wallTitle: string;
}

function getThemeForPhase(state: TvState | null, attractMode: boolean): LightingTheme {
  if (attractMode || !state || state.phase === 'LOBBY') {
    return {
      primary: '#122a5a',
      accent: '#FFCB62',
      ambientHex: 0x3b6cb7,
      keyHex: 0xfff3d6,
      beamHexA: 0x38bdf8,
      beamHexB: 0xf5a623,
      fogHex: 0x060f22,
      energy: 0.45,
      wallTitle: 'KNOWLEDGE CLASH',
    };
  }

  const p = state.phase;
  if (p.startsWith('STEALER')) {
    return {
      primary: '#4a0d22',
      accent: '#FF4D6D',
      ambientHex: 0x7f1d1d,
      keyHex: 0xffd6d6,
      beamHexA: 0xf43f5e,
      beamHexB: 0xf59e0b,
      fogHex: 0x18050d,
      energy: 0.85,
      wallTitle: 'POINT STEALER',
    };
  }
  if (p.startsWith('BOMB')) {
    const frantic = state.bomb?.intensity === 'frantic' || p === 'BOMB_EXPLODED';
    return {
      primary: frantic ? '#6b0a0a' : '#5c2308',
      accent: frantic ? '#FF3B30' : '#FB923C',
      ambientHex: frantic ? 0x991b1b : 0x7c2d12,
      keyHex: 0xffedd5,
      beamHexA: frantic ? 0xef4444 : 0xf97316,
      beamHexB: 0xfacc15,
      fogHex: frantic ? 0x1c0404 : 0x170904,
      energy: frantic ? 1.0 : 0.78,
      wallTitle: 'PASS THE BOMB',
    };
  }
  if (p.startsWith('CROWN')) {
    return {
      primary: '#0e364f',
      accent: '#38BDF8',
      ambientHex: 0x0369a1,
      keyHex: 0xfef3c7,
      beamHexA: 0x38bdf8,
      beamHexB: 0xfbbf24,
      fogHex: 0x051122,
      energy: p === 'CROWN_MOVE' ? 0.92 : 0.68,
      wallTitle: 'CROWN QUEST',
    };
  }
  if (p === 'LINEUP_DRAFT' || state.isLineup) {
    return {
      primary: '#2c1254',
      accent: '#FACC15',
      ambientHex: 0x6d28d9,
      keyHex: 0xfef3c7,
      beamHexA: 0xa855f7,
      beamHexB: 0xfbbf24,
      fogHex: 0x0d0720,
      energy: 0.78,
      wallTitle: 'THE LINEUP',
    };
  }
  if (p === 'HIGH_STAKES_WAGER' || state.isHighStakes) {
    return {
      primary: '#3f2806',
      accent: '#FFD166',
      ambientHex: 0x92400e,
      keyHex: 0xfffbeb,
      beamHexA: 0xfbbf24,
      beamHexB: 0xfde047,
      fogHex: 0x140d03,
      energy: 0.72,
      wallTitle: 'HIGH STAKES',
    };
  }
  if (p.startsWith('PYRAMID')) {
    return {
      primary: '#1f1652',
      accent: '#FACC15',
      ambientHex: 0x4c1d95,
      keyHex: 0xfef3c7,
      beamHexA: 0x8b5cf6,
      beamHexB: 0xffcb62,
      fogHex: 0x0b0720,
      energy: 0.88,
      wallTitle: 'PYRAMID FINALE',
    };
  }
  if (p === 'PODIUM') {
    return {
      primary: '#3b2504',
      accent: '#FFE066',
      ambientHex: 0xb45309,
      keyHex: 0xffffff,
      beamHexA: 0xffcb62,
      beamHexB: 0x38bdf8,
      fogHex: 0x0f0b18,
      energy: 1.0,
      wallTitle: 'CHAMPION!',
    };
  }
  if (p === 'CATEGORY_VOTE') {
    return {
      primary: '#0e325c',
      accent: '#38BDF8',
      ambientHex: 0x1d4ed8,
      keyHex: 0xf0f9ff,
      beamHexA: 0x38bdf8,
      beamHexB: 0xa855f7,
      fogHex: 0x051024,
      energy: 0.6,
      wallTitle: 'CHOOSE CATEGORY',
    };
  }
  if (p === 'ANSWER_REVEAL') {
    return {
      primary: '#0b3d32',
      accent: '#34D399',
      ambientHex: 0x047857,
      keyHex: 0xecfdf5,
      beamHexA: 0x10b981,
      beamHexB: 0xffcb62,
      fogHex: 0x041411,
      energy: 0.82,
      wallTitle: 'ANSWER REVEAL',
    };
  }

  return {
    primary: '#102857',
    accent: '#FFCB62',
    ambientHex: 0x2563eb,
    keyHex: 0xfff8eb,
    beamHexA: 0x38bdf8,
    beamHexB: 0xf5a623,
    fogHex: 0x060f22,
    energy: 0.62,
    wallTitle: state.selectedCategory?.label.toUpperCase() || 'KNOWLEDGE CLASH',
  };
}

export class StudioScene {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private resizeObserver: ResizeObserver;
  private rafId: number | null = null;
  private clock = new THREE.Clock();
  private disposed = false;

  private runtime: StudioRuntimeState;
  private ledWall = createAnimatedLedWall();
  private floorTex = createStudioFloorTexture();
  private beamTex = createBeamTexture();
  private glowTex = createSoftGlowTexture();

  private hostRig = createHostCharacter();
  private hostAnchor = new THREE.Group();
  private podiumsRoot = new THREE.Group();
  private podiumMap = new Map<string, ContestantPodiumHandle>();
  private podiumPositions = new Map<string, THREE.Vector3>();

  // Props
  private categoryDoors = createCategoryDoorsProp();
  private bombProp = createBombProp();
  private stealBeam = createStealBeamProp();
  private goldVault = createGoldVaultProp();
  private pyramid3D = createPyramid3DProp();
  private winnerPodium = createWinnerPodiumProp();

  // Dynamic studio lighting
  private hemiLight: THREE.HemisphereLight;
  private keyLight: THREE.SpotLight;
  private rimLight: THREE.PointLight;
  private stageRingMat: THREE.MeshStandardMaterial;
  private beams: Array<{
    pivot: THREE.Group;
    mat: THREE.MeshBasicMaterial;
    baseRotZ: number;
    phase: number;
    side: number;
  }> = [];
  private dustPoints: THREE.Points;
  private audienceSticks: Array<{ mesh: THREE.Mesh; baseY: number; phase: number }> = [];

  // Camera director state
  private camPos = new THREE.Vector3(0, 4.2, 11.5);
  private camLook = new THREE.Vector3(0, 1.5, 0);
  private targetCamPos = new THREE.Vector3(0, 4.2, 11.5);
  private targetCamLook = new THREE.Vector3(0, 1.5, 0);
  private cameraModeLabel = 'establishing';
  private fpsAvg = 60;
  private frameCounter = 0;

  constructor(container: HTMLElement, initialRuntime: StudioRuntimeState) {
    this.container = container;
    this.runtime = initialRuntime;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x060f22);
    this.scene.fog = new THREE.FogExp2(0x060f22, 0.028);

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 90);
    this.camera.position.copy(this.camPos);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;

    container.appendChild(this.renderer.domElement);

    // === STUDIO LIGHTING RIG ===
    this.hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x0b162c, 1.05);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.SpotLight(0xfff5e0, 42, 35, Math.PI / 3.4, 0.5, 1.15);
    this.keyLight.position.set(0, 11.5, 8.8);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.bias = -0.0005;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.PointLight(0xffcb62, 14, 22, 1.2);
    this.rimLight.position.set(0, 4.5, -4.5);
    this.scene.add(this.rimLight);

    // Dual front fill lights so host & characters always pop warmly without glare
    const fillL = new THREE.PointLight(0x60a5fa, 8.5, 20, 1.2);
    fillL.position.set(-7, 4, 6);
    const fillR = new THREE.PointLight(0xfbbf24, 8.5, 20, 1.2);
    fillR.position.set(7, 4, 6);
    this.scene.add(fillL, fillR);

    // === GLOSSY CIRCULAR TV STUDIO STAGE ===
    const floorMat = new THREE.MeshStandardMaterial({
      map: this.floorTex,
      roughness: 0.22,
      metalness: 0.55,
    });
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, 0.4, 64), floorMat);
    floor.position.y = -0.2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Elevated glossy center dais
    const daisMat = new THREE.MeshStandardMaterial({
      color: 0x102247,
      roughness: 0.18,
      metalness: 0.65,
    });
    const dais = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 7.25, 0.24, 48), daisMat);
    dais.position.set(0, 0.12, -0.4);
    dais.receiveShadow = true;
    this.scene.add(dais);

    this.stageRingMat = new THREE.MeshStandardMaterial({
      color: 0xffcb62,
      emissive: 0xf5a623,
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });
    const daisRing = new THREE.Mesh(new THREE.TorusGeometry(6.95, 0.065, 10, 64), this.stageRingMat);
    daisRing.rotation.x = Math.PI / 2;
    daisRing.position.set(0, 0.25, -0.4);
    this.scene.add(daisRing);

    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(11.2, 0.055, 8, 72),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 1.1 }),
    );
    outerRing.rotation.x = Math.PI / 2;
    outerRing.position.set(0, 0.06, -0.4);
    this.scene.add(outerRing);

    // === CURVED PANORAMIC STUDIO LED VIDEO WALL ===
    const wallGeo = new THREE.CylinderGeometry(12.2, 12.2, 6.8, 48, 1, true, Math.PI * 0.64, Math.PI * 0.72);
    const wallMat = new THREE.MeshStandardMaterial({
      map: this.ledWall.texture,
      emissive: 0xffffff,
      emissiveMap: this.ledWall.texture,
      emissiveIntensity: 0.85,
      side: THREE.BackSide,
      roughness: 0.35,
    });
    const ledWallMesh = new THREE.Mesh(wallGeo, wallMat);
    ledWallMesh.position.set(0, 3.6, 1.8);
    this.scene.add(ledWallMesh);

    // Metallic studio architectural columns framing the outer edges of the panoramic LED wall (never slicing text!)
    const ribMat = new THREE.MeshStandardMaterial({ color: 0x0e1a33, metalness: 0.85, roughness: 0.25 });
    for (const frac of [0.02, 0.98]) {
      const angle = Math.PI * 0.64 + frac * Math.PI * 0.72;
      const rx = Math.sin(angle) * 11.95;
      const rz = Math.cos(angle) * 11.95 + 1.8;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.32, 7.2, 0.42), ribMat);
      rib.position.set(rx, 3.6, rz);
      rib.lookAt(0, 3.6, 1.8);
      this.scene.add(rib);
    }

    // Overhead circular lighting truss + 8 volumetric concert spotlights!
    const truss = new THREE.Mesh(new THREE.TorusGeometry(9.2, 0.16, 10, 48), ribMat);
    truss.rotation.x = Math.PI / 2;
    truss.position.set(0, 8.8, -0.8);
    this.scene.add(truss);

    const beamGeo = new THREE.ConeGeometry(2.6, 11.5, 22, 1, true);
    beamGeo.translate(0, -5.75, 0);

    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2 + 0.35;
      const bx = Math.cos(a) * 8.6;
      const bz = Math.sin(a) * 6.5 - 1.2;

      const pivot = new THREE.Group();
      pivot.position.set(bx, 8.7, bz);

      // Spotlight housing canister
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.45, 12), ribMat);
      pivot.add(lamp);

      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0x38bdf8 : 0xffcb62,
        alphaMap: this.beamTex,
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const beamMesh = new THREE.Mesh(beamGeo, mat);
      pivot.add(beamMesh);

      const baseRotZ = bx > 0 ? 0.35 : -0.35;
      pivot.rotation.z = baseRotZ;
      pivot.rotation.x = bz < 0 ? 0.28 : -0.18;

      this.scene.add(pivot);
      this.beams.push({ pivot, mat, baseRotZ, phase: i * 0.85, side: bx > 0 ? 1 : -1 });
    }

    // === LIVE STUDIO AUDIENCE SILHOUETTE & CHEERING GLOW STICKS ===
    const audienceGroup = new THREE.Group();
    const stickGeo = new THREE.SphereGeometry(0.1, 8, 8);
    const stickColors = [0xffcb62, 0x38bdf8, 0xf43f5e, 0x34d399, 0xa855f7];
    for (let i = 0; i < 76; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      const idx = Math.floor(i / 2);
      const row = Math.floor(idx / 12);
      const col = idx % 12;
      const angle = (side === -1 ? Math.PI * 0.52 : -Math.PI * 0.52) + side * (col / 12) * 0.95;
      const radius = 10.6 + row * 1.15;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius * 0.72 + 2.4;
      const baseY = 0.7 + row * 0.62 + (Math.random() - 0.5) * 0.15;

      const mat = new THREE.MeshBasicMaterial({
        color: stickColors[i % stickColors.length],
        transparent: true,
        opacity: 0.72,
      });
      const dot = new THREE.Mesh(stickGeo, mat);
      dot.position.set(x, baseY, z);
      audienceGroup.add(dot);
      this.audienceSticks.push({ mesh: dot, baseY, phase: Math.random() * Math.PI * 2 });
    }
    this.scene.add(audienceGroup);

    // === FLOATING STUDIO SPARKLE MOTES ===
    const dustCount = 160;
    const dustPositions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i += 1) {
      dustPositions[i * 3] = (Math.random() - 0.5) * 20;
      dustPositions[i * 3 + 1] = 0.5 + Math.random() * 8.5;
      dustPositions[i * 3 + 2] = (Math.random() - 0.5) * 16;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
    const dustMat = new THREE.PointsMaterial({
      size: 0.22,
      map: this.glowTex,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      color: 0xffe8a3,
    });
    this.dustPoints = new THREE.Points(dustGeo, dustMat);
    this.scene.add(this.dustPoints);

    // === HOST & CONTESTANTS & STAGE PROPS ===
    this.hostAnchor.position.set(0, 0.24, -1.5);
    this.hostAnchor.add(this.hostRig.group);
    this.scene.add(this.hostAnchor);

    this.podiumsRoot.position.y = 0.24;
    this.scene.add(this.podiumsRoot);

    this.categoryDoors.group.position.y = 0.24;
    this.scene.add(this.categoryDoors.group);

    this.bombProp.group.position.y = 0.24;
    this.scene.add(this.bombProp.group);

    this.stealBeam.group.position.y = 0.24;
    this.scene.add(this.stealBeam.group);

    this.goldVault.group.position.y = 0.24;
    this.scene.add(this.goldVault.group);

    this.pyramid3D.group.position.y = 0.24;
    this.scene.add(this.pyramid3D.group);

    this.winnerPodium.group.position.y = 0.24;
    this.scene.add(this.winnerPodium.group);

    // Initial sync
    this.syncState(initialRuntime);

    // Resize observer
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    // Start render loop
    this.clock.start();
    this.tick();
  }

  private handleResize() {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  public syncState(next: StudioRuntimeState) {
    this.runtime = next;
    const tv = next.tvState;
    const attract = Boolean(next.attractMode);

    // Build demo cast for attract mode (HomePage) so studio always looks alive!
    const players = attract
      ? ([
          { id: 'demo-1', name: 'NOVA', avatarId: 'nova', score: 2450, rank: 1 },
          { id: 'demo-2', name: 'RUSTY', avatarId: 'fox', score: 2100, rank: 2 },
          { id: 'demo-3', name: 'PIP', avatarId: 'panda', score: 1850, rank: 3 },
          { id: 'demo-4', name: 'ZIGGY', avatarId: 'bananas', score: 1620, rank: 4 },
        ] as TvState['players'])
      : tv?.players || [];

    const phase = attract ? 'LOBBY' : tv?.phase || 'LOBBY';
    const hidePodiums = phase === 'PODIUM' || phase.startsWith('PYRAMID');
    this.podiumsRoot.visible = !hidePodiums;

    // Position Host based on phase
    if (phase === 'PODIUM') {
      this.hostAnchor.position.set(-4.2, 0.24, -0.5);
      this.hostAnchor.rotation.y = 0.55;
    } else if (phase.startsWith('PYRAMID')) {
      this.hostAnchor.position.set(-4.6, 0.24, 0.4);
      this.hostAnchor.rotation.y = 0.48;
    } else if (phase === 'CATEGORY_VOTE') {
      this.hostAnchor.position.set(-4.3, 0.24, 0.2);
      this.hostAnchor.rotation.y = 0.42;
    } else {
      this.hostAnchor.position.set(0, 0.24, -2.2);
      this.hostAnchor.rotation.y = 0;
    }

    // Sync Contestant Podiums in a sleek studio arc
    const activeIds = new Set(players.map((p) => p.id));
    for (const [id, handle] of this.podiumMap.entries()) {
      if (!activeIds.has(id)) {
        this.podiumsRoot.remove(handle.group);
        handle.dispose();
        this.podiumMap.delete(id);
        this.podiumPositions.delete(id);
      }
    }

    const count = players.length;
    players.forEach((p, idx) => {
      let handle = this.podiumMap.get(p.id);
      if (!handle || handle.avatarId !== p.avatarId) {
        if (handle) {
          this.podiumsRoot.remove(handle.group);
          handle.dispose();
        }
        handle = createContestantPodium(p.avatarId, idx);
        this.podiumsRoot.add(handle.group);
        this.podiumMap.set(p.id, handle);
      }

      // Arrange podiums in a sweeping curved studio arc facing camera
      const spreadAngle = count <= 2 ? 0.52 : count <= 4 ? 1.15 : Math.min(1.85, count * 0.26);
      const frac = count <= 1 ? 0 : idx / (count - 1) - 0.5;
      const theta = frac * spreadAngle;
      const radiusX = count <= 4 ? 4.9 : 6.1;
      const radiusZ = count <= 4 ? 2.1 : 2.6;
      const px = Math.sin(theta) * radiusX;
      const pz = Math.cos(theta) * radiusZ - 1.15;

      handle.group.position.set(px, 0, pz);
      handle.group.rotation.y = -theta * 0.58;
      this.podiumPositions.set(p.id, new THREE.Vector3(px, 0, pz));

      // Compute reaction & highlight per game phase
      let reaction: ContestantReaction = 'idle';
      let highlight: 'normal' | 'correct' | 'wrong' | 'bomb' | 'buzzed' | 'leader' = 'normal';
      let statusText = '';

      if (attract) {
        reaction = idx === 0 ? 'celebrate' : 'idle';
        highlight = idx === 0 ? 'leader' : 'normal';
      } else if (tv) {
        if (phase === 'QUESTION_ACTIVE' || phase === 'PYRAMID_QUESTION') {
          reaction = p.hasAnswered ? 'locked' : 'thinking';
          highlight = p.hasAnswered ? 'correct' : 'normal';
          statusText = p.hasAnswered ? 'LOCKED' : '';
        } else if (phase === 'ANSWER_REVEAL' && tv.reveal) {
          const r = tv.reveal.results[p.id];
          if (r?.correct) {
            reaction = 'celebrate';
            highlight = 'correct';
            statusText = `+${r.pointsEarned}`;
          } else {
            reaction = 'sad';
            highlight = 'wrong';
            statusText = r && r.pointsEarned < 0 ? `${r.pointsEarned}` : 'MISS';
          }
        } else if (phase === 'STEALER_BUZZ') {
          reaction = p.isLockedOut ? 'lockedOut' : 'thinking';
          highlight = p.isLockedOut ? 'wrong' : 'normal';
          statusText = p.isLockedOut ? 'LOCKED OUT' : 'READY';
        } else if (phase === 'STEALER_ANSWER' || phase === 'STEALER_PICK_TARGET') {
          const isBuzzed = p.id === tv.stealer?.buzzedPlayerId || p.id === tv.stealer?.winnerId;
          reaction = isBuzzed ? 'buzzed' : p.isLockedOut ? 'lockedOut' : 'idle';
          highlight = isBuzzed ? 'buzzed' : p.isLockedOut ? 'wrong' : 'normal';
          statusText = isBuzzed ? 'BUZZED IN!' : p.isLockedOut ? 'OUT' : '';
        } else if (phase === 'STEALER_RESULT' && tv.stealer?.result) {
          if (p.id === tv.stealer.result.winnerId) {
            reaction = 'celebrate';
            highlight = 'correct';
            statusText = 'STOLEN!';
          } else if (p.id === tv.stealer.result.victimId) {
            reaction = 'sad';
            highlight = 'wrong';
            statusText = `-${tv.stealer.result.stolenAmount}`;
          }
        } else if (phase === 'BOMB_ACTIVE' || phase === 'BOMB_PASS') {
          if (p.hasBomb) {
            reaction = 'bomb';
            highlight = 'bomb';
            statusText = 'HOT BOMB!';
          }
        } else if (phase === 'BOMB_EXPLODED' && tv.bomb?.explosion) {
          if (p.id === tv.bomb.explosion.victimId) {
            reaction = 'sad';
            highlight = 'bomb';
            statusText = 'BOOM!';
          } else {
            reaction = 'celebrate';
            highlight = 'correct';
            statusText = `+${tv.bomb.explosion.survivorBonus}`;
          }
        } else if (phase === 'HIGH_STAKES_WAGER') {
          reaction = p.hasWagered ? 'locked' : 'thinking';
          highlight = p.hasWagered ? 'leader' : 'normal';
          statusText = p.hasWagered ? 'WAGERED' : 'BETTING';
        } else if (phase === 'LINEUP_DRAFT') {
          reaction = p.hasDraftedLineup ? 'locked' : 'thinking';
          highlight = p.hasDraftedLineup ? 'leader' : 'normal';
          statusText = p.hasDraftedLineup ? 'STACKED!' : 'DRAFTING';
        } else if (phase === 'CROWN_STRIDE') {
          reaction = p.hasChosenStride ? 'locked' : 'thinking';
          highlight = p.hasChosenStride ? 'leader' : 'normal';
          statusText = p.hasChosenStride ? 'AIM LOCKED' : 'STEERING';
        } else if (phase === 'CROWN_QUESTION') {
          reaction = p.hasAnswered ? 'locked' : 'thinking';
          highlight = p.hasAnswered ? 'leader' : 'normal';
          statusText = p.hasAnswered ? 'LOCKED' : 'THINKING';
        } else if (phase === 'CROWN_MOVE' && tv.crown?.moveReveal) {
          const mv = tv.crown.moveReveal.results[p.id];
          if (mv?.correct) {
            reaction = 'celebrate';
            highlight = 'correct';
            statusText = mv.shardForged ? 'SHARD!' : `+${mv.stepsMoved} STEP`;
          } else {
            reaction = 'sad';
            highlight = 'wrong';
            statusText = 'HOLD';
          }
        } else if (phase === 'ROUND_STANDINGS') {
          reaction = p.rank === 1 ? 'celebrate' : 'idle';
          highlight = p.rank === 1 ? 'leader' : 'normal';
        }
      }

      handle.setDisplay({
        name: p.name,
        score: p.score,
        rank: p.rank || idx + 1,
        statusText,
        highlight,
        reaction,
      });
    });

    // === SYNC 3D STAGE PROPS ===
    this.categoryDoors.sync(
      !attract && phase === 'CATEGORY_VOTE',
      tv?.categoryOptions || [],
      tv?.voteCounts || {},
    );

    if (!attract && (phase === 'BOMB_ACTIVE' || phase === 'BOMB_PASS' || phase === 'BOMB_EXPLODED') && tv?.bomb) {
      const holderId = phase === 'BOMB_EXPLODED' ? tv.bomb.explosion?.victimId : tv.bomb.holderId;
      const holderPos = (holderId && this.podiumPositions.get(holderId)) || new THREE.Vector3(0, 0, 1);
      const bombTarget = new THREE.Vector3(holderPos.x, 2.55, holderPos.z + 0.3);
      this.bombProp.setTargetPosition(bombTarget, false);
      this.bombProp.setState(
        phase === 'BOMB_EXPLODED' ? 'exploded' : 'active',
        tv.bomb.intensity,
      );
    } else {
      this.bombProp.setState('hidden', 'calm');
    }

    if (
      !attract &&
      phase === 'STEALER_RESULT' &&
      tv?.stealer?.result?.outcome === 'stolen' &&
      tv.stealer.result.victimId &&
      tv.stealer.result.winnerId
    ) {
      const from = this.podiumPositions.get(tv.stealer.result.victimId);
      const to = this.podiumPositions.get(tv.stealer.result.winnerId);
      if (from && to) {
        this.stealBeam.trigger(
          new THREE.Vector3(from.x, 1.8, from.z),
          new THREE.Vector3(to.x, 1.8, to.z),
        );
      }
    } else {
      this.stealBeam.clear();
    }

    this.goldVault.setVisible(!attract && (phase === 'HIGH_STAKES_WAGER' || Boolean(tv?.isHighStakes)));

    this.pyramid3D.sync(
      !attract && phase.startsWith('PYRAMID'),
      players,
      tv?.pyramid?.summit || 10,
    );

    this.winnerPodium.sync(!attract && phase === 'PODIUM', players);

    // === BROADCAST CAMERA DIRECTOR TARGETS ===
    this.updateCameraTargets(phase, tv, attract);
  }

  public triggerEmote(playerId: string, emoteId: string) {
    const handle = this.podiumMap.get(playerId);
    const p = this.runtime.tvState?.players.find((x) => x.id === playerId);
    if (!handle || !p) return;
    const labelMap: Record<string, string> = {
      cheer: 'WOOHOO!',
      laugh: 'HAHA!',
      applause: 'CLAP!',
      airhorn: 'AIRHORN!',
      flex: 'FLEX!',
    };
    handle.setDisplay({
      name: p.name,
      score: p.score,
      rank: p.rank || 1,
      statusText: labelMap[emoteId] || 'HYPE!',
      highlight: 'leader',
      reaction: emoteId === 'airhorn' || emoteId === 'flex' ? 'buzzed' : 'celebrate',
    });
  }

  private updateCameraTargets(phase: string, tv: TvState | null, attract: boolean) {
    if (attract) {
      this.cameraModeLabel = 'attract-orbit';
      this.targetCamPos.set(0, 3.1, 11.2);
      this.targetCamLook.set(0, 1.55, -0.8);
      return;
    }

    if (phase === 'LOBBY') {
      this.cameraModeLabel = 'lobby-wide';
      this.targetCamPos.set(0.85, 3.15, 11.4);
      this.targetCamLook.set(-0.35, 1.55, -0.8);
    } else if (phase === 'ROUND_INTRO') {
      this.cameraModeLabel = 'host-hero';
      this.targetCamPos.set(0.25, 2.35, 4.15);
      this.targetCamLook.set(0, 1.65, -2.0);
    } else if (phase === 'CATEGORY_VOTE' || phase === 'LINEUP_DRAFT') {
      this.cameraModeLabel = phase === 'LINEUP_DRAFT' ? 'lineup-draft' : 'category-doors';
      this.targetCamPos.set(0, 2.85, 10.6);
      this.targetCamLook.set(0, 1.75, -3.2);
    } else if (phase.startsWith('CROWN')) {
      this.cameraModeLabel = 'crown-ring';
      this.targetCamPos.set(0, 4.2, 12.2);
      this.targetCamLook.set(0, 1.5, -1.0);
    } else if (phase === 'QUESTION_ACTIVE') {
      this.cameraModeLabel = 'question-crane';
      this.targetCamPos.set(0, 3.35, 12.6);
      this.targetCamLook.set(0, 1.38, -0.7);
    } else if (phase === 'ANSWER_REVEAL') {
      this.cameraModeLabel = 'reveal-podiums';
      this.targetCamPos.set(0, 3.1, 11.2);
      this.targetCamLook.set(0, 1.38, -0.5);
    } else if (phase === 'STEALER_BUZZ') {
      this.cameraModeLabel = 'stealer-open';
      this.targetCamPos.set(0, 3.45, 12.8);
      this.targetCamLook.set(0, 1.48, -0.7);
    } else if (phase === 'STEALER_ANSWER' || phase === 'STEALER_PICK_TARGET') {
      const targetId = tv?.stealer?.buzzedPlayerId || tv?.stealer?.winnerId;
      const p = targetId ? this.podiumPositions.get(targetId) : null;
      this.cameraModeLabel = 'stealer-closeup';
      if (p) {
        this.targetCamPos.set(p.x * 0.72, 2.7, p.z + 5.6);
        this.targetCamLook.set(p.x * 0.85, 1.35, p.z);
      } else {
        this.targetCamPos.set(0, 3.2, 11.4);
        this.targetCamLook.set(0, 1.4, -0.4);
      }
    } else if (phase === 'STEALER_RESULT') {
      this.cameraModeLabel = 'stealer-duel';
      this.targetCamPos.set(0, 3.15, 11.4);
      this.targetCamLook.set(0, 1.45, -0.4);
    } else if (phase === 'BOMB_ACTIVE' || phase === 'BOMB_PASS' || phase === 'BOMB_EXPLODED') {
      const targetId =
        phase === 'BOMB_EXPLODED' ? tv?.bomb?.explosion?.victimId : tv?.bomb?.holderId;
      const p = targetId ? this.podiumPositions.get(targetId) : null;
      this.cameraModeLabel = 'bomb-track';
      if (p) {
        this.targetCamPos.set(p.x * 0.55, 3.35, p.z + 7.8);
        this.targetCamLook.set(p.x * 0.65, 1.9, p.z);
      } else {
        this.targetCamPos.set(0, 3.4, 11.4);
        this.targetCamLook.set(0, 1.6, 0);
      }
    } else if (phase === 'HIGH_STAKES_WAGER') {
      this.cameraModeLabel = 'gold-vault';
      this.targetCamPos.set(0, 3.1, 11.6);
      this.targetCamLook.set(0, 1.6, -1.0);
    } else if (phase.startsWith('PYRAMID')) {
      this.cameraModeLabel = 'pyramid-crane';
      this.targetCamPos.set(0.5, 4.45, 10.6);
      this.targetCamLook.set(-0.55, 2.25, -2.0);
    } else if (phase === 'PODIUM') {
      this.cameraModeLabel = 'podium-orbit';
      this.targetCamPos.set(0, 3.05, 10.2);
      this.targetCamLook.set(0, 1.62, -0.5);
    } else {
      this.cameraModeLabel = 'standings-wide';
      this.targetCamPos.set(0, 3.3, 11.2);
      this.targetCamLook.set(0, 1.5, -0.8);
    }
  }

  private tick = () => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.tick);

    const dt = Math.min(this.clock.getDelta(), 0.08);
    const time = this.clock.elapsedTime;
    const tv = this.runtime.tvState;
    const attract = Boolean(this.runtime.attractMode);
    const theme = getThemeForPhase(tv, attract);

    const lerpColor = Math.min(1, dt * 3.5);
    (this.scene.background as THREE.Color).lerp(new THREE.Color(theme.fogHex), lerpColor);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.lerp(new THREE.Color(theme.fogHex), lerpColor);
    }
    this.hemiLight.color.lerp(new THREE.Color(theme.ambientHex), lerpColor);
    this.keyLight.color.lerp(new THREE.Color(theme.keyHex), lerpColor);
    this.rimLight.color.lerp(new THREE.Color(theme.beamHexB), lerpColor);
    this.stageRingMat.emissive.lerp(new THREE.Color(theme.beamHexB), lerpColor);
    this.stageRingMat.emissiveIntensity = 1.15 + theme.energy * 0.7 + Math.sin(time * 4) * 0.18;

    this.ledWall.update(time, theme.primary, theme.accent, theme.energy, theme.wallTitle);

    const beamSpeed = 0.65 + theme.energy * 1.3;
    const maxBeamOpacity = tv?.phase === 'PODIUM' ? 0.16 : 0.22;
    this.beams.forEach((b, idx) => {
      b.pivot.rotation.z = b.baseRotZ + Math.sin(time * beamSpeed + b.phase) * 0.42;
      b.pivot.rotation.x = 0.16 + Math.cos(time * beamSpeed * 0.7 + b.phase) * 0.22;
      b.mat.color.lerp(new THREE.Color(idx % 2 === 0 ? theme.beamHexA : theme.beamHexB), lerpColor);
      b.mat.opacity = Math.min(maxBeamOpacity, 0.13 + theme.energy * 0.1 + Math.sin(time * 3 + b.phase) * 0.03);
    });

    const cheerBoost =
      tv?.phase === 'PODIUM' || tv?.phase === 'ANSWER_REVEAL' || tv?.phase === 'STEALER_RESULT'
        ? 0.24
        : 0.06;
    const cheerSpeed = cheerBoost > 0.1 ? 11 : 3.2;
    this.audienceSticks.forEach((a) => {
      a.mesh.position.y = a.baseY + Math.abs(Math.sin(time * cheerSpeed + a.phase)) * cheerBoost;
    });

    this.dustPoints.rotation.y = time * 0.04;

    const viseme = voiceDirector.getVisemeState();
    const voiceLevel = Math.max(viseme.energy, this.runtime.getVoiceLevel());
    let lookX = 0;
    if (tv?.stealer?.buzzedPlayerId) {
      const p = this.podiumPositions.get(tv.stealer.buzzedPlayerId);
      if (p) lookX = THREE.MathUtils.clamp(p.x / 5, -1, 1);
    } else if (tv?.bomb?.holderId) {
      const p = this.podiumPositions.get(tv.bomb.holderId);
      if (p) lookX = THREE.MathUtils.clamp(p.x / 5, -1, 1);
    }
    this.hostRig.update(time, dt, this.runtime.hostMood, voiceLevel, lookX, viseme);

    for (const handle of this.podiumMap.values()) {
      handle.update(time, dt);
    }

    this.categoryDoors.update(time, dt);
    this.bombProp.update(time, dt);
    this.stealBeam.update(time, dt);
    this.goldVault.update(time);
    this.pyramid3D.update(time, dt);
    this.winnerPodium.update(time, dt);

    const camLerp = 1 - Math.exp(-dt * 3.8);
    const dynamicTarget = this.targetCamPos.clone();

    if (attract || tv?.phase === 'PODIUM') {
      const orbitAmp = attract ? 2.4 : 1.75;
      dynamicTarget.x += Math.sin(time * 0.36) * orbitAmp;
      dynamicTarget.y += Math.sin(time * 0.55) * 0.24;
    } else {
      dynamicTarget.x += Math.sin(time * 0.45) * 0.35;
      dynamicTarget.y += Math.cos(time * 0.35) * 0.12;
    }

    if (
      !attract &&
      (tv?.phase === 'BOMB_EXPLODED' || (tv?.phase === 'BOMB_ACTIVE' && tv.bomb?.intensity === 'frantic'))
    ) {
      const amp = tv.phase === 'BOMB_EXPLODED' ? 0.22 : 0.08;
      dynamicTarget.x += (Math.random() - 0.5) * amp;
      dynamicTarget.y += (Math.random() - 0.5) * amp;
    }

    this.camPos.lerp(dynamicTarget, camLerp);
    this.camLook.lerp(this.targetCamLook, camLerp);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    this.renderer.render(this.scene, this.camera);

    this.frameCounter += 1;
    if (dt > 0) {
      this.fpsAvg = this.fpsAvg * 0.94 + (1 / dt) * 0.06;
    }
    if ((this.frameCounter === 1 || this.frameCounter % 15 === 0) && typeof window !== 'undefined') {
      const info = this.renderer.info.render;
      const stats = {
        webglActive: true,
        fps: Math.round(this.fpsAvg),
        drawCalls: info.calls,
        triangles: info.triangles,
        cameraMode: this.cameraModeLabel,
        phase: attract ? 'ATTRACT' : tv?.phase || 'INIT',
        hostMood: this.runtime.hostMood,
        contestantPodiums: this.podiumMap.size,
        voiceClipsLoaded: voiceDirector.clipsLoadedCount,
        voiceLevel: Number(voiceLevel.toFixed(2)),
      };
      (window as unknown as Record<string, unknown>).__KC_STUDIO_STATS__ = stats;
      this.container.setAttribute('data-studio-stats', JSON.stringify(stats));
    }
  };

  public dispose() {
    this.disposed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.hostRig.dispose();
    this.ledWall.dispose();
    this.floorTex.dispose();
    this.beamTex.dispose();
    this.glowTex.dispose();
    this.categoryDoors.dispose();
    this.goldVault.dispose();
    this.winnerPodium.dispose();
    for (const p of this.podiumMap.values()) p.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
