import * as THREE from 'three';
import type { AvatarId } from '../types/game';
import { createPodiumScreen, type PodiumScreenController } from './studioMaterials';

export type ContestantReaction =
  | 'idle'
  | 'thinking'
  | 'locked'
  | 'celebrate'
  | 'sad'
  | 'buzzed'
  | 'bomb'
  | 'lockedOut'
  | 'winner';

export const AVATAR_COLORS: Record<AvatarId, number> = {
  nova: 0xf59e0b,
  whiskers: 0xe84855,
  fox: 0xea580c,
  ember: 0x2b6cb0,
  panda: 0x0f9d6e,
  bananas: 0xeab308,
  owl: 0x0284c7,
  cactus: 0x65a30d,
};

export const AVATAR_HEX: Record<AvatarId, string> = {
  nova: '#F59E0B',
  whiskers: '#E84855',
  fox: '#EA580C',
  ember: '#2B6CB0',
  panda: '#0F9D6E',
  bananas: '#EAB308',
  owl: '#0284C7',
  cactus: '#65A30D',
};

export interface Avatar3DHandle {
  group: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  update: (time: number, dt: number, reaction: ContestantReaction, phaseOffset: number) => void;
}

/**
 * Builds one of the 8 distinct stylized 3D Buzz!/Knowledge-is-Power characters.
 */
export function create3DAvatar(avatarId: AvatarId): Avatar3DHandle {
  const root = new THREE.Group();
  const primaryColor = AVATAR_COLORS[avatarId] || 0xf59e0b;

  const bodyMat = new THREE.MeshStandardMaterial({
    color: primaryColor,
    roughness: 0.32,
    metalness: 0.18,
  });
  const creamMat = new THREE.MeshStandardMaterial({
    color: 0xfffdf7,
    roughness: 0.4,
    metalness: 0.05,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x0b162c,
    roughness: 0.25,
    metalness: 0.2,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xffcb62,
    emissive: 0x664100,
    emissiveIntensity: 0.35,
    metalness: 0.78,
    roughness: 0.22,
  });

  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.35,
    metalness: 0.35,
  });

  // Stylized articulated legs + studio sneakers/boots (for full-body Pyramid & Podium!)
  for (const sx of [-0.115, 0.115]) {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.22, 6, 10), darkMat);
    leg.position.set(sx, 0.2, 0);
    leg.castShadow = true;
    root.add(leg);

    const shoe = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.12, 6, 10), bootMat);
    shoe.rotation.x = Math.PI / 2;
    shoe.position.set(sx, 0.065, 0.045);
    shoe.castShadow = true;
    root.add(shoe);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.035, 0.22), creamMat);
    sole.position.set(sx, 0.018, 0.045);
    root.add(sole);
  }

  // Torso jacket + waist belt + game-show collar
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.34, 8, 16), bodyMat);
  torso.position.y = 0.62;
  torso.castShadow = true;
  root.add(torso);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.245, 0.075, 16), darkMat);
  belt.position.y = 0.42;
  root.add(belt);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.085, 0.05), goldMat);
  buckle.position.set(0, 0.42, 0.235);
  root.add(buckle);

  // Belly accent
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 12), creamMat);
  belly.position.set(0, 0.62, 0.12);
  belly.scale.set(0.95, 1.05, 0.5);
  root.add(belly);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.036, 8, 18), goldMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.88;
  root.add(collar);

  // Arms
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.27, 0.76, 0);
  root.add(leftArm);
  const lLimb = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.24, 6, 10), bodyMat);
  lLimb.position.y = -0.14;
  leftArm.add(lLimb);
  const lPaw = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 10), creamMat);
  lPaw.position.y = -0.28;
  leftArm.add(lPaw);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.27, 0.76, 0);
  root.add(rightArm);
  const rLimb = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.24, 6, 10), bodyMat);
  rLimb.position.y = -0.14;
  rightArm.add(rLimb);
  const rPaw = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 10), creamMat);
  rPaw.position.y = -0.28;
  rightArm.add(rPaw);

  // Head pivot
  const head = new THREE.Group();
  head.position.set(0, 1.14, 0);
  root.add(head);

  // Shared cute expressive eyes helper
  const addEyes = (y = 0.03, z = 0.24, spacing = 0.1, scale = 1) => {
    const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.1 });
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055 * scale, 12, 10), white);
      eye.position.set(sx * spacing, y, z);
      eye.scale.set(1, 1.15, 0.6);
      head.add(eye);

      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.03 * scale, 10, 10), darkMat);
      pupil.position.set(sx * spacing, y, z + 0.025 * scale);
      head.add(pupil);

      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.012 * scale, 8, 8), white);
      shine.position.set(sx * spacing + 0.012, y + 0.014, z + 0.044 * scale);
      head.add(shine);
    }
  };

  let extraSpinMesh: THREE.Object3D | null = null;

  if (avatarId === 'nova') {
    // Golden celestial star character with orbiting star halo
    const headBall = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 1), goldMat);
    headBall.scale.set(1.05, 1.0, 0.85);
    head.add(headBall);

    // 5-point star crown spikes around head
    for (let i = 0; i < 5; i += 1) {
      const a = (i / 5) * Math.PI * 2 + Math.PI / 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.24, 6), goldMat);
      spike.position.set(Math.cos(a) * 0.26, Math.sin(a) * 0.26, -0.02);
      spike.rotation.z = a - Math.PI / 2;
      head.add(spike);
    }

    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.36, 0.024, 8, 28),
      new THREE.MeshStandardMaterial({ color: 0xfff3b0, emissive: 0xffb703, emissiveIntensity: 1.5 }),
    );
    halo.position.y = 0.28;
    halo.rotation.x = Math.PI / 2 - 0.15;
    head.add(halo);
    extraSpinMesh = halo;
    addEyes(0.02, 0.24, 0.095, 1.05);
  } else if (avatarId === 'whiskers') {
    // Sleek crimson-themed cat with pointed ears & whiskers
    const headBall = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 18), creamMat);
    headBall.scale.set(1.08, 0.96, 0.95);
    head.add(headBall);
    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.24, 4), bodyMat);
      ear.position.set(sx * 0.19, 0.25, 0);
      ear.rotation.z = -sx * 0.28;
      head.add(ear);

      // 2 whiskers each side
      for (const wy of [-0.02, -0.07]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.2, 6), darkMat);
        w.rotation.z = Math.PI / 2 + sx * (wy === -0.02 ? 0.12 : -0.12);
        w.position.set(sx * 0.27, wy, 0.15);
        head.add(w);
      }
    }
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.05, 3), bodyMat);
    nose.position.set(0, -0.04, 0.27);
    nose.rotation.x = Math.PI;
    head.add(nose);
    addEyes(0.04, 0.23, 0.1, 1.0);
  } else if (avatarId === 'fox') {
    // Clever orange fox with tall tipped ears & snout
    const headBall = new THREE.Mesh(new THREE.SphereGeometry(0.27, 18, 16), bodyMat);
    headBall.scale.set(1.12, 0.92, 0.98);
    head.add(headBall);

    const snout = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.24, 12), creamMat);
    snout.rotation.x = Math.PI / 2;
    snout.position.set(0, -0.05, 0.27);
    head.add(snout);

    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 10), darkMat);
    tip.position.set(0, -0.05, 0.39);
    head.add(tip);

    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.28, 6), bodyMat);
      ear.position.set(sx * 0.18, 0.26, -0.02);
      ear.rotation.z = -sx * 0.22;
      head.add(ear);

      const earTip = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.12, 6), darkMat);
      earTip.position.set(sx * 0.21, 0.36, -0.02);
      earTip.rotation.z = -sx * 0.22;
      head.add(earTip);
    }
    addEyes(0.04, 0.23, 0.105, 0.95);
  } else if (avatarId === 'ember') {
    // Glowing blue-white flame spirit with animated flame crest
    const flameMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.95,
      roughness: 0.2,
    });
    const headBall = new THREE.Mesh(new THREE.SphereGeometry(0.27, 18, 16), flameMat);
    head.add(headBall);

    const flameTop = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.42, 12), flameMat);
    flameTop.position.set(0, 0.3, -0.02);
    head.add(flameTop);

    const innerFlame = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.3, 10),
      new THREE.MeshStandardMaterial({ color: 0xe0f2fe, emissive: 0x7dd3fc, emissiveIntensity: 1.5 }),
    );
    innerFlame.position.set(0.04, 0.32, 0.03);
    innerFlame.rotation.z = -0.18;
    head.add(innerFlame);
    extraSpinMesh = innerFlame;
    addEyes(0.02, 0.23, 0.095, 1.12);
  } else if (avatarId === 'panda') {
    // Adorable emerald-vest panda with round dark ears & eye patches
    const headBall = new THREE.Mesh(new THREE.SphereGeometry(0.29, 20, 18), creamMat);
    headBall.scale.set(1.06, 0.95, 0.95);
    head.add(headBall);

    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), darkMat);
      ear.position.set(sx * 0.22, 0.24, -0.02);
      head.add(ear);

      const patch = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), darkMat);
      patch.position.set(sx * 0.105, 0.03, 0.22);
      patch.scale.set(1.0, 1.25, 0.4);
      patch.rotation.z = sx * 0.2;
      head.add(patch);
    }
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 10), darkMat);
    nose.position.set(0, -0.05, 0.27);
    nose.scale.set(1.3, 0.8, 0.8);
    head.add(nose);
    addEyes(0.035, 0.245, 0.105, 0.88);
  } else if (avatarId === 'bananas') {
    // Funky golden character with neon DJ shades & headphones
    const headBall = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 18), creamMat);
    head.add(headBall);

    // Wild golden top hair crest
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.26, 7), goldMat);
    tuft.position.set(0, 0.32, 0.02);
    tuft.rotation.z = -0.2;
    head.add(tuft);

    // Glowing neon shades
    const shades = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.12, 0.1),
      new THREE.MeshStandardMaterial({ color: 0x111827, metalness: 0.85, roughness: 0.15 }),
    );
    shades.position.set(0, 0.05, 0.24);
    head.add(shades);

    const visorGlow = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.075, 0.03),
      new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 1.5 }),
    );
    visorGlow.position.set(0, 0.05, 0.285);
    head.add(visorGlow);

    // Headphones
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.03, 8, 20, Math.PI), bodyMat);
    head.add(band);
    for (const sx of [-1, 1]) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 12), bodyMat);
      cup.rotation.z = Math.PI / 2;
      cup.position.set(sx * 0.3, 0.02, 0);
      head.add(cup);
    }
  } else if (avatarId === 'owl') {
    // Distinguished sky-blue scholar owl with golden glasses & beak
    const headBall = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 18), creamMat);
    headBall.scale.set(1.02, 1.05, 0.94);
    head.add(headBall);

    for (const sx of [-1, 1]) {
      const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.22, 5), bodyMat);
      tuft.position.set(sx * 0.2, 0.25, 0);
      tuft.rotation.z = -sx * 0.4;
      head.add(tuft);

      // Spectacle rims
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.015, 8, 20), goldMat);
      rim.position.set(sx * 0.105, 0.04, 0.255);
      head.add(rim);
    }
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.14, 4), goldMat);
    beak.rotation.x = Math.PI / 2 + 0.25;
    beak.position.set(0, -0.05, 0.29);
    head.add(beak);
    addEyes(0.04, 0.23, 0.105, 1.15);
  } else {
    // 'cactus' — quirky lime-green cactus with bright red blossom on top!
    const headCyl = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.28, 10, 16), bodyMat);
    headCyl.position.y = 0.05;
    head.add(headCyl);

    const flowerMat = new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      emissive: 0x9f1239,
      emissiveIntensity: 0.4,
      roughness: 0.3,
    });
    const flowerCenter = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 10), goldMat);
    flowerCenter.position.set(0, 0.37, 0);
    head.add(flowerCenter);
    for (let i = 0; i < 5; i += 1) {
      const a = (i / 5) * Math.PI * 2;
      const petal = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 8), flowerMat);
      petal.position.set(Math.cos(a) * 0.085, 0.35, Math.sin(a) * 0.085);
      head.add(petal);
    }
    addEyes(0.06, 0.21, 0.085, 0.98);
  }

  const update: Avatar3DHandle['update'] = (time, dt, reaction, phaseOffset) => {
    const safeDt = Math.min(dt, 0.08);
    const t = time + phaseOffset;
    const k = 1 - Math.exp(-safeDt * 11);

    let targetY = Math.sin(t * 2.6) * 0.025;
    let targetHeadX = 0;
    let targetHeadY = Math.sin(t * 1.4) * 0.12;
    let targetHeadZ = 0;
    let lArmX = -0.25;
    let lArmZ = 0.2;
    let rArmX = -0.25;
    let rArmZ = -0.2;

    if (reaction === 'celebrate' || reaction === 'winner') {
      const jump = Math.abs(Math.sin(t * (reaction === 'winner' ? 7.2 : 6.0)));
      targetY = jump * (reaction === 'winner' ? 0.34 : 0.22);
      lArmX = -2.6 + Math.sin(t * 9) * 0.25;
      rArmX = -2.6 + Math.cos(t * 9) * 0.25;
      lArmZ = 0.45;
      rArmZ = -0.45;
      targetHeadX = -0.12;
    } else if (reaction === 'buzzed') {
      targetY = 0.12;
      lArmX = -2.2;
      rArmX = -1.25; // smashing buzzer!
      lArmZ = 0.4;
      targetHeadX = -0.06;
    } else if (reaction === 'bomb') {
      // Frantic shaking!
      targetY = Math.abs(Math.sin(t * 16)) * 0.08;
      targetHeadZ = Math.sin(t * 28) * 0.22;
      lArmX = -1.9 + Math.sin(t * 22) * 0.35;
      rArmX = -1.9 + Math.cos(t * 22) * 0.35;
      lArmZ = 0.7;
      rArmZ = -0.7;
    } else if (reaction === 'sad' || reaction === 'lockedOut') {
      targetY = -0.08;
      targetHeadX = 0.34;
      targetHeadY = Math.sin(t * 5) * 0.25;
      lArmX = 0.1;
      rArmX = 0.1;
      lArmZ = 0.05;
      rArmZ = -0.05;
    } else if (reaction === 'locked') {
      targetY = 0.04;
      lArmX = -0.9;
      rArmX = -0.9;
      targetHeadX = -0.05;
    } else if (reaction === 'thinking') {
      targetHeadZ = 0.14;
      targetHeadY = Math.sin(t * 2.2) * 0.22;
      rArmX = -1.3;
      rArmZ = -0.3;
    }

    root.position.y = THREE.MathUtils.lerp(root.position.y, targetY, k);
    head.rotation.x = THREE.MathUtils.lerp(head.rotation.x, targetHeadX, k);
    head.rotation.y = THREE.MathUtils.lerp(head.rotation.y, targetHeadY, k);
    head.rotation.z = THREE.MathUtils.lerp(head.rotation.z, targetHeadZ, k);
    leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, lArmX, k);
    leftArm.rotation.z = THREE.MathUtils.lerp(leftArm.rotation.z, lArmZ, k);
    rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, rArmX, k);
    rightArm.rotation.z = THREE.MathUtils.lerp(rightArm.rotation.z, rArmZ, k);

    if (extraSpinMesh) {
      extraSpinMesh.rotation.y = t * 2.4;
    }
  };

  return { group: root, head, leftArm, rightArm, update };
}

export interface ContestantPodiumHandle {
  group: THREE.Group;
  avatarId: AvatarId;
  screen: PodiumScreenController;
  setDisplay: (opts: {
    name: string;
    score: number;
    rank: number;
    statusText?: string;
    highlight?: 'normal' | 'correct' | 'wrong' | 'bomb' | 'buzzed' | 'leader';
    reaction: ContestantReaction;
  }) => void;
  update: (time: number, dt: number) => void;
  dispose: () => void;
}

/**
 * Full Buzz!-style illuminated studio podium + animated 3D contestant standing behind it.
 */
export function createContestantPodium(avatarId: AvatarId, index: number): ContestantPodiumHandle {
  const group = new THREE.Group();
  const accentColor = AVATAR_COLORS[avatarId] || 0xf59e0b;
  const accentHex = AVATAR_HEX[avatarId] || '#F59E0B';

  const chassisMat = new THREE.MeshStandardMaterial({
    color: 0x101f3f,
    metalness: 0.72,
    roughness: 0.25,
  });
  const neonMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 1.2,
    roughness: 0.2,
  });
  const buzzerMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0x991b1b,
    emissiveIntensity: 0.7,
    roughness: 0.18,
    metalness: 0.25,
  });

  // Glowing floor disc under podium
  const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.7, 0.1, 20), chassisMat);
  basePlate.position.y = 0.05;
  basePlate.receiveShadow = true;
  group.add(basePlate);

  const baseRing = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.025, 8, 28), neonMat);
  baseRing.rotation.x = Math.PI / 2;
  baseRing.position.y = 0.11;
  group.add(baseRing);

  // Sleek angled podium column
  const column = new THREE.Mesh(new THREE.BoxGeometry(0.86, 1.04, 0.5), chassisMat);
  column.position.set(0, 0.62, 0.24);
  column.castShadow = true;
  column.receiveShadow = true;
  group.add(column);

  // Side glowing vertical LED strips
  for (const sx of [-0.44, 0.44]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.02, 0.06), neonMat);
    strip.position.set(sx, 0.62, 0.48);
    group.add(strip);
  }

  // Front LED Screen with Name & Live Score
  const screen = createPodiumScreen();
  const screenMat = new THREE.MeshStandardMaterial({
    map: screen.texture,
    emissive: 0xffffff,
    emissiveMap: screen.texture,
    emissiveIntensity: 0.68,
    roughness: 0.18,
  });
  const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.76), screenMat);
  screenMesh.position.set(0, 0.64, 0.5);
  group.add(screenMesh);

  // Top console deck
  const topDeck = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.08, 0.62), chassisMat);
  topDeck.position.set(0, 1.16, 0.24);
  group.add(topDeck);

  // Iconic Giant Red Mushroom Buzzer Dome!
  const buzzerRim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.21, 0.05, 18),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.2 }),
  );
  buzzerRim.position.set(0, 1.22, 0.3);
  group.add(buzzerRim);

  const buzzerDome = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), buzzerMat);
  buzzerDome.position.set(0, 1.24, 0.3);
  group.add(buzzerDome);

  // 3D Contestant standing behind the podium!
  const avatar = create3DAvatar(avatarId);
  const avatarHolder = new THREE.Group();
  avatarHolder.position.set(0, 0.34, -0.22);
  avatarHolder.scale.setScalar(1.04);
  avatarHolder.add(avatar.group);
  group.add(avatarHolder);

  let currentReaction: ContestantReaction = 'idle';
  let currentHighlight: 'normal' | 'correct' | 'wrong' | 'bomb' | 'buzzed' | 'leader' = 'normal';

  const setDisplay: ContestantPodiumHandle['setDisplay'] = ({
    name,
    score,
    rank,
    statusText,
    highlight = 'normal',
    reaction,
  }) => {
    currentReaction = reaction;
    currentHighlight = highlight;
    screen.draw({
      name,
      score,
      rank,
      accentColor: accentHex,
      statusText,
      highlight,
    });
  };

  const update: ContestantPodiumHandle['update'] = (time, dt) => {
    avatar.update(time, dt, currentReaction, index * 1.17);

    // Update podium neon & buzzer glow based on live game state
    if (currentHighlight === 'bomb') {
      const pulse = 0.5 + 0.5 * Math.sin(time * 18);
      neonMat.color.setHex(0xef4444);
      neonMat.emissive.setHex(0xef4444);
      neonMat.emissiveIntensity = 1.2 + pulse * 2.2;
      buzzerMat.emissiveIntensity = 1.5 + pulse * 2.0;
    } else if (currentHighlight === 'correct' || currentHighlight === 'leader') {
      neonMat.color.setHex(currentHighlight === 'correct' ? 0x22c55e : 0xffcb62);
      neonMat.emissive.setHex(currentHighlight === 'correct' ? 0x22c55e : 0xf5a623);
      neonMat.emissiveIntensity = 1.8 + Math.sin(time * 7) * 0.4;
      buzzerMat.emissiveIntensity = 0.7;
    } else if (currentHighlight === 'buzzed') {
      neonMat.color.setHex(0xfacc15);
      neonMat.emissive.setHex(0xfacc15);
      neonMat.emissiveIntensity = 2.4;
      buzzerDome.position.y = 1.21; // depressed!
      buzzerMat.emissive.setHex(0xfef08a);
      buzzerMat.emissiveIntensity = 2.6;
      return;
    } else if (currentHighlight === 'wrong') {
      neonMat.color.setHex(0x475569);
      neonMat.emissive.setHex(0x1e293b);
      neonMat.emissiveIntensity = 0.35;
      buzzerMat.emissiveIntensity = 0.2;
    } else {
      neonMat.color.setHex(accentColor);
      neonMat.emissive.setHex(accentColor);
      neonMat.emissiveIntensity = 1.1 + Math.sin(time * 2.4 + index) * 0.2;
      buzzerMat.emissive.setHex(0x991b1b);
      buzzerMat.emissiveIntensity = 0.65;
    }

    buzzerDome.position.y = currentReaction === 'locked' ? 1.22 : 1.24;
  };

  return {
    group,
    avatarId,
    screen,
    setDisplay,
    update,
    dispose: () => {
      screen.dispose();
    },
  };
}
