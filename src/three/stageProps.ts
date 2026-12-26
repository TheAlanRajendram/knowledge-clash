import * as THREE from 'three';
import type { BombIntensity, CategoryInfo, PlayerSummary } from '../types/game';
import { create3DAvatar, type Avatar3DHandle } from './contestantAvatars';
import {
  createCategoryDoorScreen,
  createGoldCoinTexture,
  createPedestalTexture,
  type CategoryDoorScreen,
} from './studioMaterials';

/* ============================================================================
 * 1. 3D ILLUMINATED CATEGORY DOORS (Act 1 / Classic Category Vote)
 * ========================================================================== */
export interface CategoryDoorsProp {
  group: THREE.Group;
  sync: (visible: boolean, categories: CategoryInfo[], voteCounts: Record<string, number>) => void;
  update: (time: number, dt: number) => void;
  dispose: () => void;
}

export function createCategoryDoorsProp(): CategoryDoorsProp {
  const group = new THREE.Group();
  group.visible = false;

  const doorSlots: Array<{
    pivot: THREE.Group;
    screen: CategoryDoorScreen;
    panelMat: THREE.MeshStandardMaterial;
    frameMat: THREE.MeshStandardMaterial;
    barMesh: THREE.Mesh;
    targetBarH: number;
  }> = [];

  const frameMetal = new THREE.MeshStandardMaterial({
    color: 0x102042,
    metalness: 0.82,
    roughness: 0.22,
  });

  for (let i = 0; i < 4; i += 1) {
    const x = (i - 1.5) * 2.55;
    const z = -3.7 + Math.abs(i - 1.5) * 0.45;

    const slot = new THREE.Group();
    slot.position.set(x, 0, z);
    slot.rotation.y = (1.5 - i) * 0.14;
    group.add(slot);

    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.12, 3.4, 0.28), frameMetal);
    frame.position.y = 1.7;
    frame.castShadow = true;
    slot.add(frame);

    const frameMat = new THREE.MeshStandardMaterial({
      color: 0xffcb62,
      emissive: 0xf5a623,
      emissiveIntensity: 1.0,
      metalness: 0.75,
      roughness: 0.2,
    });
    const topArch = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.16, 0.34), frameMat);
    topArch.position.y = 3.44;
    slot.add(topArch);

    for (const sx of [-1.06, 1.06]) {
      const sideStrip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 3.36, 0.32), frameMat);
      sideStrip.position.set(sx, 1.7, 0);
      slot.add(sideStrip);
    }

    // Illuminated procedural 3D Door Artwork with door number, title & live votes!
    const screen = createCategoryDoorScreen();
    const panelMat = new THREE.MeshStandardMaterial({
      map: screen.texture,
      emissive: 0xffffff,
      emissiveMap: screen.texture,
      emissiveIntensity: 0.72,
      roughness: 0.22,
      metalness: 0.2,
    });
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.86, 3.05), panelMat);
    panel.position.set(0, 1.7, 0.15);
    slot.add(panel);

    const barMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 1.0, 0.14),
      new THREE.MeshStandardMaterial({
        color: 0xffcb62,
        emissive: 0xf5a623,
        emissiveIntensity: 1.25,
        roughness: 0.2,
      }),
    );
    barMesh.position.set(0, 0.1, 0.26);
    barMesh.scale.y = 0.08;
    slot.add(barMesh);

    doorSlots.push({ pivot: slot, screen, panelMat, frameMat, barMesh, targetBarH: 0.08 });
  }

  let riseT = 0;

  return {
    group,
    sync(visible, categories, voteCounts) {
      group.visible = visible;
      if (!visible) {
        riseT = 0;
        return;
      }
      const totalVotes = Math.max(1, Object.values(voteCounts).reduce((a, b) => a + b, 0));
      doorSlots.forEach((slot, idx) => {
        const cat = categories[idx];
        if (!cat) return;
        const votes = voteCounts[cat.id] || 0;
        slot.screen.draw(idx + 1, cat.label, cat.color, votes);
        const c = new THREE.Color(cat.color);
        slot.frameMat.emissive.copy(votes > 0 ? new THREE.Color(0xffcb62) : c);
        slot.targetBarH = 0.08 + (votes / totalVotes) * 1.1;
      });
    },
    update(time, dt) {
      if (!group.visible) return;
      riseT = Math.min(1, riseT + dt * 2.4);
      const ease = 1 - Math.pow(1 - riseT, 3);
      group.position.y = THREE.MathUtils.lerp(-3.5, 0.24, ease);

      doorSlots.forEach((slot, idx) => {
        slot.barMesh.scale.y = THREE.MathUtils.lerp(slot.barMesh.scale.y, slot.targetBarH, Math.min(1, dt * 8));
        slot.barMesh.position.y = slot.barMesh.scale.y * 0.5;
        slot.panelMat.emissiveIntensity = 0.65 + Math.sin(time * 3.2 + idx * 0.8) * 0.15;
      });
    },
    dispose() {
      doorSlots.forEach((s) => s.screen.dispose());
    },
  };
}

/* ============================================================================
 * 2. 3D TICKING BOMB + PARABOLIC TOSS + EXPLOSION VFX (Act 3)
 * ========================================================================== */
export interface BombProp {
  group: THREE.Group;
  setTargetPosition: (pos: THREE.Vector3, instant?: boolean) => void;
  setState: (mode: 'hidden' | 'active' | 'exploded', intensity: BombIntensity) => void;
  update: (time: number, dt: number) => void;
}

export function createBombProp(): BombProp {
  const group = new THREE.Group();
  group.visible = false;

  const bombBody = new THREE.Group();
  group.add(bombBody);

  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x151d2e,
    metalness: 0.78,
    roughness: 0.24,
    emissive: 0x991b1b,
    emissiveIntensity: 0.35,
  });
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.56, 26, 22), ironMat);
  sphere.castShadow = true;
  bombBody.add(sphere);

  // Dual glowing hazard rings + bold golden warning rivets
  const dangerMat = new THREE.MeshStandardMaterial({
    color: 0xff3b30,
    emissive: 0xff2200,
    emissiveIntensity: 2.1,
  });
  const bandH = new THREE.Mesh(new THREE.TorusGeometry(0.555, 0.042, 10, 32), dangerMat);
  bandH.rotation.x = Math.PI / 2;
  bombBody.add(bandH);

  const bandV = new THREE.Mesh(new THREE.TorusGeometry(0.555, 0.028, 8, 28), dangerMat);
  bombBody.add(bandV);

  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.22, 0.18, 16),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.86, roughness: 0.2 }),
  );
  cap.position.y = 0.56;
  bombBody.add(cap);

  const fuse = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.045, 0.42, 10),
    new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.8 }),
  );
  fuse.position.set(0.08, 0.8, 0);
  fuse.rotation.z = -0.35;
  bombBody.add(fuse);

  const sparkMat = new THREE.MeshStandardMaterial({
    color: 0xfffbeb,
    emissive: 0xffaa00,
    emissiveIntensity: 4.0,
  });
  const sparkBall = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), sparkMat);
  sparkBall.position.set(0.18, 1.02, 0);
  bombBody.add(sparkBall);

  // Explosion shockwave ring + fiery shards
  const explosionGroup = new THREE.Group();
  explosionGroup.visible = false;
  group.add(explosionGroup);

  const shockMat = new THREE.MeshBasicMaterial({
    color: 0xff8800,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
  });
  const shockRing = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.78, 32), shockMat);
  shockRing.rotation.x = -Math.PI / 2;
  explosionGroup.add(shockRing);

  const fireballMat = new THREE.MeshBasicMaterial({
    color: 0xff4500,
    transparent: true,
    opacity: 0.88,
  });
  const fireball = new THREE.Mesh(new THREE.SphereGeometry(0.75, 18, 16), fireballMat);
  explosionGroup.add(fireball);

  const shards: Array<{ mesh: THREE.Mesh; vel: THREE.Vector3 }> = [];
  const shardGeo = new THREE.OctahedronGeometry(0.13, 0);
  for (let i = 0; i < 46; i += 1) {
    const mat = new THREE.MeshBasicMaterial({
      color: i % 3 === 0 ? 0xfef08a : i % 3 === 1 ? 0xf97316 : 0xef4444,
    });
    const m = new THREE.Mesh(shardGeo, mat);
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.random() * Math.PI * 0.75;
    const speed = 3.5 + Math.random() * 5.5;
    const vel = new THREE.Vector3(
      Math.cos(theta) * Math.sin(phi) * speed,
      Math.cos(phi) * speed + 2.8,
      Math.sin(theta) * Math.sin(phi) * speed,
    );
    explosionGroup.add(m);
    shards.push({ mesh: m, vel });
  }

  let mode: 'hidden' | 'active' | 'exploded' = 'hidden';
  let intensity: BombIntensity = 'calm';
  const startPos = new THREE.Vector3(0, 2.3, 0);
  const targetPos = new THREE.Vector3(0, 2.3, 0);
  let flightT = 1;
  let explosionAge = 0;

  return {
    group,
    setTargetPosition(pos, instant = false) {
      if (instant) {
        startPos.copy(pos);
        targetPos.copy(pos);
        flightT = 1;
        bombBody.position.copy(pos);
      } else if (pos.distanceToSquared(targetPos) > 0.04) {
        startPos.copy(bombBody.position);
        targetPos.copy(pos);
        flightT = 0;
      }
    },
    setState(nextMode, nextIntensity) {
      intensity = nextIntensity;
      if (nextMode === 'exploded' && mode !== 'exploded') {
        explosionAge = 0;
        explosionGroup.position.copy(targetPos);
        explosionGroup.visible = true;
        shards.forEach((s) => {
          s.mesh.position.set(0, 0, 0);
          s.mesh.scale.setScalar(1);
        });
      }
      mode = nextMode;
      group.visible = mode !== 'hidden';
      bombBody.visible = mode === 'active';
      if (mode !== 'exploded') explosionGroup.visible = false;
    },
    update(time, dt) {
      if (!group.visible) return;
      if (mode === 'active') {
        if (flightT < 1) {
          flightT = Math.min(1, flightT + dt * 2.5);
          bombBody.position.lerpVectors(startPos, targetPos, flightT);
          bombBody.position.y += Math.sin(flightT * Math.PI) * 1.5;
          bombBody.rotation.z += dt * 9;
        } else {
          bombBody.position.copy(targetPos);
          bombBody.position.y += Math.sin(time * 5.2) * 0.14;
          bombBody.rotation.z = Math.sin(time * (intensity === 'frantic' ? 24 : 8)) * 0.22;
        }

        const pulseFreq = intensity === 'frantic' ? 22 : intensity === 'warm' ? 11 : 5;
        const pulse = 0.5 + 0.5 * Math.sin(time * pulseFreq);
        const s = 1 + pulse * (intensity === 'frantic' ? 0.24 : intensity === 'warm' ? 0.14 : 0.07);
        bombBody.scale.setScalar(s);
        ironMat.emissiveIntensity =
          intensity === 'frantic' ? 0.9 + pulse * 1.5 : intensity === 'warm' ? 0.45 + pulse * 0.8 : 0.25;
        sparkBall.rotation.y = time * 18;
        sparkBall.rotation.x = time * 14;
        sparkBall.scale.setScalar(0.85 + Math.random() * 0.65);
      } else if (mode === 'exploded') {
        explosionAge += dt;
        shockRing.scale.setScalar(1 + explosionAge * 8.0);
        shockMat.opacity = Math.max(0, 1 - explosionAge * 0.85);
        fireball.scale.setScalar(1 + explosionAge * 4.5);
        fireballMat.opacity = Math.max(0, 0.9 - explosionAge * 1.1);

        shards.forEach((s) => {
          s.mesh.position.x = s.vel.x * explosionAge;
          s.mesh.position.y = s.vel.y * explosionAge - 4.8 * explosionAge * explosionAge;
          s.mesh.position.z = s.vel.z * explosionAge;
          s.mesh.rotation.x += dt * 8;
          s.mesh.rotation.y += dt * 6;
          s.mesh.scale.setScalar(Math.max(0.01, 1 - explosionAge * 0.6));
        });
      }
    },
  };
}

/* ============================================================================
 * 3. 3D POINT STEALER ENERGY ARC (Act 2)
 * ========================================================================== */
export interface StealBeamProp {
  group: THREE.Group;
  trigger: (from: THREE.Vector3, to: THREE.Vector3) => void;
  clear: () => void;
  update: (time: number, dt: number) => void;
}

export function createStealBeamProp(): StealBeamProp {
  const group = new THREE.Group();
  group.visible = false;

  const orbGeo = new THREE.SphereGeometry(0.16, 12, 10);
  const orbs: THREE.Mesh[] = [];
  for (let i = 0; i < 18; i += 1) {
    const m = new THREE.Mesh(
      orbGeo,
      new THREE.MeshStandardMaterial({
        color: i % 2 === 0 ? 0xffcb62 : 0xf43f5e,
        emissive: i % 2 === 0 ? 0xf59e0b : 0xe11d48,
        emissiveIntensity: 2.2,
      }),
    );
    group.add(m);
    orbs.push(m);
  }

  const fromPos = new THREE.Vector3();
  const toPos = new THREE.Vector3();
  let active = false;

  return {
    group,
    trigger(from, to) {
      fromPos.copy(from);
      toPos.copy(to);
      active = true;
      group.visible = true;
    },
    clear() {
      active = false;
      group.visible = false;
    },
    update(time) {
      if (!active) return;
      orbs.forEach((m, idx) => {
        const phase = (time * 1.45 + idx / orbs.length) % 1;
        m.position.lerpVectors(fromPos, toPos, phase);
        m.position.y += Math.sin(phase * Math.PI) * 1.85 + Math.sin(time * 16 + idx) * 0.14;
        const scale = 0.65 + Math.sin(phase * Math.PI) * 0.9;
        m.scale.setScalar(scale);
      });
    },
  };
}

/* ============================================================================
 * 4. 3D HIGH STAKES EMBOSSED GOLD COINS (Act 4)
 * ========================================================================== */
export interface GoldVaultProp {
  group: THREE.Group;
  setVisible: (visible: boolean) => void;
  update: (time: number) => void;
  dispose: () => void;
}

export function createGoldVaultProp(): GoldVaultProp {
  const group = new THREE.Group();
  group.visible = false;

  const coinTex = createGoldCoinTexture();
  const edgeMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    metalness: 0.9,
    roughness: 0.22,
  });
  const faceMat = new THREE.MeshStandardMaterial({
    map: coinTex,
    emissive: 0x78350f,
    emissiveIntensity: 0.32,
    metalness: 0.85,
    roughness: 0.18,
  });
  const coinGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.08, 24);
  const coins: Array<{ mesh: THREE.Mesh; radius: number; height: number; speed: number; offset: number }> = [];

  for (let i = 0; i < 18; i += 1) {
    const mesh = new THREE.Mesh(coinGeo, [edgeMat, faceMat, faceMat]);
    mesh.rotation.x = Math.PI / 2;
    group.add(mesh);
    coins.push({
      mesh,
      radius: 3.7 + (i % 3) * 1.15,
      height: 1.55 + (i % 5) * 0.48,
      speed: 0.5 + (i % 4) * 0.18,
      offset: (i / 18) * Math.PI * 2,
    });
  }

  return {
    group,
    setVisible(v) {
      group.visible = v;
    },
    update(time) {
      if (!group.visible) return;
      coins.forEach((c) => {
        const a = time * c.speed + c.offset;
        c.mesh.position.set(
          Math.cos(a) * c.radius,
          c.height + Math.sin(time * 2.2 + c.offset) * 0.26,
          Math.sin(a) * c.radius * 0.55 - 1.1,
        );
        c.mesh.rotation.z = time * 2.8 + c.offset;
      });
    },
    dispose() {
      coinTex.dispose();
    },
  };
}

/* ============================================================================
 * 5. 3D PYRAMID OF KNOWLEDGE (Act 5 Finale)
 * ========================================================================== */
export interface Pyramid3DProp {
  group: THREE.Group;
  sync: (visible: boolean, players: PlayerSummary[], summit: number) => void;
  update: (time: number, dt: number) => void;
}

export function createPyramid3DProp(): Pyramid3DProp {
  const group = new THREE.Group();
  group.visible = false;
  group.position.set(-1.2, 0.24, -1.8);

  const stepMats: THREE.MeshStandardMaterial[] = [];

  for (let step = 1; step <= 10; step += 1) {
    const isSummit = step === 10;
    const width = 6.8 - (step - 1) * 0.56;
    const depth = 1.1;
    const height = 0.36;

    const mat = new THREE.MeshStandardMaterial({
      color: isSummit ? 0xffcb62 : 0x163163,
      emissive: isSummit ? 0xf59e0b : 0x1d4ed8,
      emissiveIntensity: isSummit ? 1.1 : 0.35,
      metalness: 0.62,
      roughness: 0.24,
    });
    stepMats.push(mat);

    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), mat);
    mesh.position.set(0, (step - 1) * 0.39 + height / 2, -(step - 1) * 0.32);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    const edgeMat = new THREE.MeshStandardMaterial({
      color: isSummit ? 0xfffbeb : 0x60a5fa,
      emissive: isSummit ? 0xffcb62 : 0x3b82f6,
      emissiveIntensity: isSummit ? 1.8 : 0.9,
    });
    const edge = new THREE.Mesh(new THREE.BoxGeometry(width + 0.04, 0.06, 0.06), edgeMat);
    edge.position.set(0, (step - 1) * 0.39 + height, -(step - 1) * 0.32 + depth / 2);
    group.add(edge);
  }

  const crownCrystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.42, 0),
    new THREE.MeshStandardMaterial({
      color: 0xffe066,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.5,
      metalness: 0.9,
      roughness: 0.14,
    }),
  );
  crownCrystal.position.set(0, 10 * 0.39 + 0.78, -9 * 0.32);
  group.add(crownCrystal);

  const climbers = new Map<
    string,
    {
      avatar: Avatar3DHandle;
      holder: THREE.Group;
      targetPos: THREE.Vector3;
      step: number;
    }
  >();

  return {
    group,
    sync(visible, players, summit) {
      group.visible = visible;
      if (!visible) return;

      const activeIds = new Set(players.map((p) => p.id));
      for (const [id, entry] of climbers.entries()) {
        if (!activeIds.has(id)) {
          group.remove(entry.holder);
          climbers.delete(id);
        }
      }

      const byStep = new Map<number, PlayerSummary[]>();
      players.forEach((p) => {
        const s = Math.max(1, Math.min(summit, p.pyramidStep || 1));
        const list = byStep.get(s) || [];
        list.push(p);
        byStep.set(s, list);
      });

      stepMats.forEach((mat, idx) => {
        const s = idx + 1;
        if (s === 10) return;
        const occupied = byStep.has(s);
        mat.emissive.setHex(occupied ? 0xf59e0b : 0x1d4ed8);
        mat.emissiveIntensity = occupied ? 0.72 : 0.32;
      });

      players.forEach((p) => {
        const step = Math.max(1, Math.min(summit, p.pyramidStep || 1));
        const peers = byStep.get(step) || [p];
        const idxInStep = peers.findIndex((x) => x.id === p.id);
        const spread = 0.66;
        const x = (idxInStep - (peers.length - 1) / 2) * spread;
        const y = (step - 1) * 0.39 + 0.36;
        const z = -(step - 1) * 0.32 + 0.12;

        let entry = climbers.get(p.id);
        if (!entry) {
          const avatar = create3DAvatar(p.avatarId);
          const holder = new THREE.Group();
          holder.scale.setScalar(0.54);
          holder.position.set(x, y, z);
          holder.add(avatar.group);
          group.add(holder);
          entry = { avatar, holder, targetPos: new THREE.Vector3(x, y, z), step };
          climbers.set(p.id, entry);
        } else {
          entry.targetPos.set(x, y, z);
          entry.step = step;
        }
      });
    },
    update(time, dt) {
      if (!group.visible) return;
      crownCrystal.rotation.y = time * 1.8;
      crownCrystal.position.y = 10 * 0.39 + 0.78 + Math.sin(time * 3.2) * 0.15;

      let i = 0;
      for (const entry of climbers.values()) {
        const dist = entry.holder.position.distanceTo(entry.targetPos);
        entry.holder.position.lerp(entry.targetPos, Math.min(1, dt * 5.2));
        if (dist > 0.08) {
          entry.holder.position.y += Math.min(0.38, dist * 0.25);
        }
        entry.avatar.update(
          time,
          dt,
          entry.step >= 10 ? 'winner' : dist > 0.1 ? 'celebrate' : 'idle',
          i * 0.9,
        );
        i += 1;
      }
    },
  };
}

/* ============================================================================
 * 6. 3D WINNER'S PODIUM + GIANT TROPHY + 3D CONFETTI (Final Podium)
 * ========================================================================== */
export interface WinnerPodiumProp {
  group: THREE.Group;
  sync: (visible: boolean, topPlayers: PlayerSummary[]) => void;
  update: (time: number, dt: number) => void;
  dispose: () => void;
}

export function createWinnerPodiumProp(): WinnerPodiumProp {
  const group = new THREE.Group();
  group.visible = false;
  group.position.set(0, 0.24, -0.4);

  const configs: Array<{ place: 1 | 2 | 3; x: number; h: number; color: number; emissive: number }> = [
    { place: 1, x: 0, h: 1.55, color: 0xffcb62, emissive: 0x92400e },
    { place: 2, x: -2.0, h: 1.12, color: 0xe2e8f0, emissive: 0x475569 },
    { place: 3, x: 2.0, h: 0.84, color: 0xfb923c, emissive: 0x7c2d12 },
  ];

  const pedestalTextures: THREE.CanvasTexture[] = [];
  const pedestalTops: THREE.Vector3[] = [];

  configs.forEach((c) => {
    const tex = createPedestalTexture(c.place);
    pedestalTextures.push(tex);
    const sideMat = new THREE.MeshStandardMaterial({
      color: c.color,
      emissive: c.emissive,
      emissiveIntensity: 0.35,
      metalness: 0.72,
      roughness: 0.24,
    });
    const frontMat = new THREE.MeshStandardMaterial({
      map: tex,
      emissive: 0xffffff,
      emissiveMap: tex,
      emissiveIntensity: 0.28,
      metalness: 0.45,
      roughness: 0.22,
    });
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(1.52, c.h, 1.3),
      [sideMat, sideMat, sideMat, sideMat, frontMat, sideMat],
    );
    box.position.set(c.x, c.h / 2, 0);
    box.castShadow = true;
    box.receiveShadow = true;
    group.add(box);

    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 0.08, 1.38),
      new THREE.MeshStandardMaterial({ color: 0xfffbeb, emissive: c.color, emissiveIntensity: 1.2 }),
    );
    trim.position.set(c.x, c.h + 0.04, 0);
    group.add(trim);
    pedestalTops.push(new THREE.Vector3(c.x, c.h + 0.08, 0));
  });

  // Giant rotating Golden Trophy on heroic right-stage display plinth (never behind #1's head!)
  const trophyGroup = new THREE.Group();
  trophyGroup.position.set(3.85, 2.55, -0.7);
  trophyGroup.scale.setScalar(0.95);
  group.add(trophyGroup);

  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xffd700,
    emissive: 0x9a5b00,
    emissiveIntensity: 0.4,
    metalness: 0.92,
    roughness: 0.16,
  });
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.26, 0.84, 20), goldMat);
  cup.position.y = 0.52;
  trophyGroup.add(cup);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.2, 0.52, 16), goldMat);
  stem.position.y = -0.1;
  trophyGroup.add(stem);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.52, 0.24, 20), goldMat);
  base.position.y = -0.44;
  trophyGroup.add(base);
  for (const sx of [-1, 1]) {
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.05, 8, 18, Math.PI), goldMat);
    handle.position.set(sx * 0.52, 0.58, 0);
    handle.rotation.z = (sx * -Math.PI) / 2;
    trophyGroup.add(handle);
  }

  // 220 Tumbling 3D Confetti Ribbons
  const confettiPalette = [0xffcb62, 0xf43f5e, 0x38bdf8, 0x22c55e, 0xa855f7, 0xffffff];
  const confettiGeo = new THREE.PlaneGeometry(0.14, 0.07);
  const confettiPieces: Array<{
    mesh: THREE.Mesh;
    vy: number;
    vx: number;
    spinX: number;
    spinY: number;
  }> = [];

  for (let i = 0; i < 220; i += 1) {
    const mat = new THREE.MeshStandardMaterial({
      color: confettiPalette[i % confettiPalette.length],
      emissive: confettiPalette[i % confettiPalette.length],
      emissiveIntensity: 0.35,
      side: THREE.DoubleSide,
      metalness: 0.5,
      roughness: 0.3,
    });
    const m = new THREE.Mesh(confettiGeo, mat);
    m.position.set(
      (Math.random() - 0.5) * 11,
      Math.random() * 7 + 0.5,
      (Math.random() - 0.5) * 6,
    );
    group.add(m);
    confettiPieces.push({
      mesh: m,
      vy: -(0.9 + Math.random() * 1.4),
      vx: (Math.random() - 0.5) * 0.8,
      spinX: (Math.random() - 0.5) * 8,
      spinY: (Math.random() - 0.5) * 8,
    });
  }

  const avatarSlots: Array<{ holder: THREE.Group; handle: Avatar3DHandle; place: number }> = [];
  let lastIdsKey = '';

  return {
    group,
    sync(visible, topPlayers) {
      group.visible = visible;
      if (!visible) return;
      const top3 = topPlayers.slice(0, 3);
      const key = top3.map((p) => `${p.id}:${p.avatarId}`).join('|');
      if (key === lastIdsKey) return;
      lastIdsKey = key;

      avatarSlots.forEach((s) => group.remove(s.holder));
      avatarSlots.length = 0;

      top3.forEach((p, idx) => {
        const handle = create3DAvatar(p.avatarId);
        const holder = new THREE.Group();
        holder.position.copy(pedestalTops[idx]);
        holder.scale.setScalar(idx === 0 ? 1.08 : 0.92);
        holder.add(handle.group);
        group.add(holder);
        avatarSlots.push({ holder, handle, place: idx + 1 });
      });
    },
    update(time, dt) {
      if (!group.visible) return;
      trophyGroup.rotation.y = time * 1.1;
      trophyGroup.position.y = 2.55 + Math.sin(time * 2.2) * 0.16;

      avatarSlots.forEach((s, idx) => {
        s.handle.update(time, dt, s.place === 1 ? 'winner' : 'celebrate', idx * 0.8);
      });

      confettiPieces.forEach((c) => {
        c.mesh.position.y += c.vy * dt;
        c.mesh.position.x += Math.sin(time * 2 + c.spinY) * 0.35 * dt + c.vx * dt;
        c.mesh.rotation.x += c.spinX * dt;
        c.mesh.rotation.y += c.spinY * dt;
        if (c.mesh.position.y < 0.05) {
          c.mesh.position.y = 6.8 + Math.random() * 1.5;
          c.mesh.position.x = (Math.random() - 0.5) * 11;
        }
      });
    },
    dispose() {
      pedestalTextures.forEach((t) => t.dispose());
    },
  };
}
