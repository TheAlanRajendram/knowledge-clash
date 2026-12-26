import * as THREE from 'three';
import type { HostMood } from '../data/voiceManifest';
import type { VisemeState } from '../utils/voiceDirector';
import { createLecternSignTexture } from './studioMaterials';

export interface HostRig {
  group: THREE.Group;
  update: (
    time: number,
    dt: number,
    mood: HostMood,
    voiceLevel: number,
    lookTargetX?: number,
    viseme?: VisemeState,
  ) => void;
  dispose: () => void;
}

/**
 * Builds "Rex Sterling" — charismatic PlayStation Buzz! / Knowledge is Power
 * stylized 3D game show host with cleanly sculpted warm face, high swept showman
 * pompadour hair (no forehead overlap), expressive blinking eyes, articulated
 * eyebrows, smooth audio-driven lip-sync mouth, tailored gold-lapel tuxedo,
 * handheld chrome mic, and glowing broadcast lectern.
 */
export function createHostCharacter(): HostRig {
  const root = new THREE.Group();

  // === GLOWING HOST LECTERN ===
  const lecternGroup = new THREE.Group();
  lecternGroup.position.set(0, 0, 0.72);
  root.add(lecternGroup);

  const darkMetal = new THREE.MeshStandardMaterial({
    color: 0x0d1b38,
    metalness: 0.72,
    roughness: 0.28,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xffc845,
    metalness: 0.85,
    roughness: 0.22,
    emissive: 0x553300,
    emissiveIntensity: 0.28,
  });
  const neonGoldMat = new THREE.MeshStandardMaterial({
    color: 0xffdf7a,
    emissive: 0xffb320,
    emissiveIntensity: 1.25,
    roughness: 0.18,
  });

  const lecternBase = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.85, 0.14, 24), darkMetal);
  lecternBase.position.y = 0.07;
  lecternBase.castShadow = true;
  lecternBase.receiveShadow = true;
  lecternGroup.add(lecternBase);

  const lecternRing = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.025, 10, 32), neonGoldMat);
  lecternRing.rotation.x = Math.PI / 2;
  lecternRing.position.y = 0.15;
  lecternGroup.add(lecternRing);

  const lecternBody = new THREE.Mesh(new THREE.BoxGeometry(1.18, 1.02, 0.42), darkMetal);
  lecternBody.position.set(0, 0.66, 0);
  lecternBody.castShadow = true;
  lecternGroup.add(lecternBody);

  for (const sx of [-0.6, 0.6]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.05, 0.46), goldMat);
    rail.position.set(sx, 0.66, 0);
    lecternGroup.add(rail);
  }

  const signTex = createLecternSignTexture();
  const signMat = new THREE.MeshStandardMaterial({
    map: signTex,
    emissive: 0xffffff,
    emissiveMap: signTex,
    emissiveIntensity: 0.52,
    roughness: 0.22,
  });
  const signPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.04, 0.44), signMat);
  signPlane.position.set(0, 0.76, 0.22);
  lecternGroup.add(signPlane);

  const desk = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.08, 0.64), darkMetal);
  desk.position.set(0, 1.19, -0.02);
  desk.rotation.x = -0.14;
  lecternGroup.add(desk);

  const deskLip = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.04, 0.04), neonGoldMat);
  deskLip.position.set(0, 1.21, 0.3);
  lecternGroup.add(deskLip);

  // === REX STERLING CHARACTER RIG ===
  const charRoot = new THREE.Group();
  charRoot.position.set(0, 0, 0);
  root.add(charRoot);

  const suitMat = new THREE.MeshStandardMaterial({
    color: 0x192a56,
    metalness: 0.25,
    roughness: 0.48,
  });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: 0xfffdf7,
    roughness: 0.65,
  });
  // Warm matte Pixar-style skin so studio spotlights never blow out his face
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xeeb58b,
    roughness: 0.78,
    metalness: 0.02,
  });
  const cheekMat = new THREE.MeshStandardMaterial({
    color: 0xe8967c,
    roughness: 0.82,
    metalness: 0.0,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x4a2c18,
    roughness: 0.48,
    metalness: 0.12,
  });
  const hairHighlightMat = new THREE.MeshStandardMaterial({
    color: 0x6b3e20,
    roughness: 0.42,
    metalness: 0.18,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: 0x0b0f19,
    metalness: 0.55,
    roughness: 0.25,
  });

  // Legs & polished shoes
  for (const sx of [-0.18, 0.18]) {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.62, 6, 12), suitMat);
    leg.position.set(sx, 0.45, 0);
    leg.castShadow = true;
    charRoot.add(leg);

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.32), shoeMat);
    shoe.position.set(sx, 0.06, 0.06);
    charRoot.add(shoe);
  }

  // Torso pivot
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.92, 0);
  charRoot.add(torsoGroup);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.29, 0.78, 20), suitMat);
  torso.position.y = 0.39;
  torso.scale.set(1, 1, 0.72);
  torso.castShadow = true;
  torsoGroup.add(torso);

  const shirtFront = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.44, 4), shirtMat);
  shirtFront.position.set(0, 0.56, 0.21);
  shirtFront.rotation.z = Math.PI;
  shirtFront.rotation.y = Math.PI / 4;
  shirtFront.scale.set(1, 1, 0.35);
  torsoGroup.add(shirtFront);

  for (const sx of [-1, 1]) {
    const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.46, 0.055), goldMat);
    lapel.position.set(sx * 0.14, 0.56, 0.24);
    lapel.rotation.z = sx * 0.3;
    torsoGroup.add(lapel);
  }

  const pocketSquare = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, 0.02), neonGoldMat);
  pocketSquare.position.set(0.22, 0.54, 0.26);
  pocketSquare.rotation.z = -0.25;
  torsoGroup.add(pocketSquare);

  // Glowing golden bowtie
  const bowtieGroup = new THREE.Group();
  bowtieGroup.position.set(0, 0.74, 0.25);
  torsoGroup.add(bowtieGroup);
  const bowL = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.13, 4), neonGoldMat);
  bowL.rotation.z = -Math.PI / 2;
  bowL.position.x = -0.06;
  const bowR = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.13, 4), neonGoldMat);
  bowR.rotation.z = Math.PI / 2;
  bowR.position.x = 0.06;
  const bowKnot = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 10), goldMat);
  bowtieGroup.add(bowL, bowR, bowKnot);

  // Neck
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.18, 14), skinMat);
  neck.position.set(0, 0.84, 0);
  torsoGroup.add(neck);

  // === HANDSOME SCULPTED ARTICULATED HEAD ===
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.15, 0.02);
  torsoGroup.add(headGroup);

  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.29, 28, 24), skinMat);
  headMesh.scale.set(0.92, 1.07, 0.94);
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  // Warm sculpted cheeks for friendly charismatic charm
  for (const sx of [-1, 1]) {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), cheekMat);
    cheek.position.set(sx * 0.155, -0.04, 0.2);
    cheek.scale.set(1.1, 0.65, 0.45);
    headGroup.add(cheek);

    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.062, 12, 10), skinMat);
    ear.position.set(sx * 0.265, 0.0, -0.02);
    ear.scale.set(0.5, 1.0, 0.72);
    headGroup.add(ear);
  }

  // Smooth charismatic chin
  const chin = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 12), skinMat);
  chin.position.set(0, -0.21, 0.12);
  chin.scale.set(1.05, 0.68, 0.75);
  headGroup.add(chin);

  // Rounded friendly nose
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 10), skinMat);
  nose.position.set(0, -0.015, 0.275);
  nose.scale.set(0.95, 1.1, 1.2);
  headGroup.add(nose);

  // === STYLISH HIGH-SWEPT SHOWMAN HAIR (CLEANLY ABOVE FOREHEAD!) ===
  // Back/top crown sits behind and high above the brow so forehead & eyes are 100% clear
  const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.285, 22, 18), hairMat);
  hairBack.position.set(0, 0.08, -0.085);
  hairBack.scale.set(0.95, 0.96, 0.92);
  headGroup.add(hairBack);

  // Classic Buzz! swept golden-brown showman pompadour wave on top!
  const pompMain = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.24, 10, 16), hairHighlightMat);
  pompMain.position.set(0.02, 0.305, 0.07);
  pompMain.rotation.z = Math.PI / 2 - 0.16;
  pompMain.rotation.y = 0.1;
  pompMain.scale.set(0.95, 1.12, 0.92);
  headGroup.add(pompMain);

  const pompCrest = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), hairHighlightMat);
  pompCrest.position.set(-0.08, 0.31, 0.11);
  pompCrest.scale.set(1.3, 0.78, 0.95);
  headGroup.add(pompCrest);

  // Neat tapered temples / sideburns on sides (behind eye line)
  for (const sx of [-1, 1]) {
    const temple = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.12, 6, 10), hairMat);
    temple.position.set(sx * 0.245, 0.12, -0.01);
    headGroup.add(temple);
  }

  // === EXPRESSIVE BLINKING EYES & ARTICULATED EYEBROWS ===
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 });
  const irisMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.2 });
  const pupilMat = new THREE.MeshStandardMaterial({ color: 0x0b1120, roughness: 0.1 });

  const eyelids: THREE.Mesh[] = [];
  const eyebrows: THREE.Mesh[] = [];

  for (const sx of [-1, 1]) {
    const eg = new THREE.Group();
    eg.position.set(sx * 0.1, 0.055, 0.235);
    headGroup.add(eg);

    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.052, 16, 14), whiteMat);
    sclera.scale.set(1.05, 1.12, 0.62);
    eg.add(sclera);

    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.031, 14, 12), irisMat);
    iris.position.set(0, 0, 0.025);
    iris.scale.set(1, 1.08, 0.5);
    eg.add(iris);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.017, 10, 10), pupilMat);
    pupil.position.set(0, 0, 0.036);
    eg.add(pupil);

    const catchlight = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 8), whiteMat);
    catchlight.position.set(0.013, 0.014, 0.045);
    eg.add(catchlight);

    // Subtle upper eyelid matching warm skin tone (sits tucked above eye when open)
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.056, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), skinMat);
    lid.scale.set(1.06, 1.14, 0.72);
    lid.rotation.x = -1.1; // cleanly open!
    eg.add(lid);
    eyelids.push(lid);

    // Sleek sculpted eyebrow cleanly above eye on forehead
    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.075, 6, 10), hairMat);
    brow.rotation.z = Math.PI / 2;
    brow.position.set(sx * 0.105, 0.145, 0.245);
    headGroup.add(brow);
    eyebrows.push(brow);
  }

  // === SMOOTH CHARISMATIC LIP-SYNC MOUTH ===
  const mouthGroup = new THREE.Group();
  mouthGroup.position.set(0, -0.11, 0.242);
  headGroup.add(mouthGroup);

  const mouthInteriorMat = new THREE.MeshStandardMaterial({ color: 0x6b1424, roughness: 0.7 });
  const teethMat = new THREE.MeshStandardMaterial({ color: 0xfffdf9, roughness: 0.25 });
  const lipMat = new THREE.MeshStandardMaterial({ color: 0xd17c67, roughness: 0.65 });

  const mouthCavity = new THREE.Mesh(new THREE.SphereGeometry(0.068, 16, 12), mouthInteriorMat);
  mouthCavity.scale.set(1.3, 0.35, 0.4);
  mouthGroup.add(mouthCavity);

  // Smooth curved smile teeth (capsule instead of blocky grid!)
  const upperTeeth = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.088, 6, 12), teethMat);
  upperTeeth.rotation.z = Math.PI / 2;
  upperTeeth.position.set(0, 0.016, 0.018);
  mouthGroup.add(upperTeeth);

  const lowerLip = new THREE.Mesh(new THREE.CapsuleGeometry(0.015, 0.085, 6, 10), lipMat);
  lowerLip.rotation.z = Math.PI / 2;
  lowerLip.position.set(0, -0.022, 0.024);
  mouthGroup.add(lowerLip);

  // === ARTICULATED ARMS + CHROME HANDHELD MICROPHONE ===
  const leftShoulder = new THREE.Group();
  leftShoulder.position.set(-0.42, 0.68, 0);
  torsoGroup.add(leftShoulder);

  const leftUpperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.34, 6, 12), suitMat);
  leftUpperArm.position.set(0, -0.18, 0);
  leftShoulder.add(leftUpperArm);

  const leftElbow = new THREE.Group();
  leftElbow.position.set(0, -0.38, 0);
  leftShoulder.add(leftElbow);

  const leftForearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.3, 6, 12), suitMat);
  leftForearm.position.set(0, -0.15, 0);
  leftElbow.add(leftForearm);

  const leftCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.05, 12), shirtMat);
  leftCuff.position.set(0, -0.28, 0);
  leftElbow.add(leftCuff);

  const leftHand = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), skinMat);
  leftHand.position.set(0, -0.34, 0.02);
  leftElbow.add(leftHand);

  const rightShoulder = new THREE.Group();
  rightShoulder.position.set(0.42, 0.68, 0);
  torsoGroup.add(rightShoulder);

  const rightUpperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.34, 6, 12), suitMat);
  rightUpperArm.position.set(0, -0.18, 0);
  rightShoulder.add(rightUpperArm);

  const rightElbow = new THREE.Group();
  rightElbow.position.set(0, -0.38, 0);
  rightShoulder.add(rightElbow);

  const rightForearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.3, 6, 12), suitMat);
  rightForearm.position.set(0, -0.15, 0);
  rightElbow.add(rightForearm);

  const rightCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.05, 12), shirtMat);
  rightCuff.position.set(0, -0.28, 0);
  rightElbow.add(rightCuff);

  const rightHand = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), skinMat);
  rightHand.position.set(0, -0.34, 0.02);
  rightElbow.add(rightHand);

  // Broadcast Chrome Microphone
  const micGroup = new THREE.Group();
  micGroup.position.set(0, -0.36, 0.08);
  micGroup.rotation.x = -0.6;
  rightElbow.add(micGroup);

  const micHandle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024, 0.018, 0.24, 12),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.85, roughness: 0.2 }),
  );
  micGroup.add(micHandle);

  const micHead = new THREE.Mesh(
    new THREE.SphereGeometry(0.048, 14, 12),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 }),
  );
  micHead.position.y = 0.145;
  micGroup.add(micHead);

  const micRing = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.008, 8, 20), neonGoldMat);
  micRing.rotation.x = Math.PI / 2;
  micRing.position.y = 0.145;
  micGroup.add(micRing);

  let nextBlinkAt = 2.0;
  let blinkAmount = 0;
  let smoothVoice = 0;
  let smoothOpen = 0;
  let smoothWidth = 0;
  let smoothLookX = 0;

  const update: HostRig['update'] = (time, dt, mood, voiceLevel, lookTargetX = 0, viseme) => {
    const safeDt = Math.min(dt, 0.08);
    const vEnergy = viseme ? viseme.energy : voiceLevel;
    const vOpen = viseme ? viseme.openness : voiceLevel;
    const vWidth = viseme ? viseme.width : voiceLevel * 0.4;

    const kLip = 1 - Math.exp(-safeDt * 28);
    smoothVoice = THREE.MathUtils.lerp(smoothVoice, Math.min(1, vEnergy), kLip);
    smoothOpen = THREE.MathUtils.lerp(smoothOpen, Math.min(1, vOpen), kLip);
    smoothWidth = THREE.MathUtils.lerp(smoothWidth, Math.min(1, vWidth), kLip);
    smoothLookX = THREE.MathUtils.lerp(smoothLookX, lookTargetX, 1 - Math.exp(-safeDt * 5));

    // Natural blinking
    if (time > nextBlinkAt) {
      const blinkProgress = (time - nextBlinkAt) / 0.15;
      if (blinkProgress >= 1) {
        blinkAmount = 0;
        nextBlinkAt = time + 2.5 + Math.random() * 2.8;
      } else {
        blinkAmount = Math.sin(blinkProgress * Math.PI);
      }
    }
    for (const lid of eyelids) {
      lid.rotation.x = THREE.MathUtils.lerp(-1.1, 0.25, blinkAmount);
    }

    // Multi-band FFT viseme lip-sync: A/O opens jaw vertically; E/I/S widens mouth horizontally!
    const jawOpen = Math.min(1, smoothOpen * 1.25);
    const lipStretch = 1.15 + smoothWidth * 0.55 - jawOpen * 0.14;
    mouthCavity.scale.set(lipStretch, 0.2 + jawOpen * 1.15, 0.42);
    lowerLip.position.y = -0.02 - jawOpen * 0.052;
    lowerLip.scale.x = 0.95 + smoothWidth * 0.25;
    upperTeeth.position.y = 0.016 + jawOpen * 0.01;
    upperTeeth.scale.x = 0.96 + smoothWidth * 0.18;

    const bounceSpeed = mood === 'celebrate' || mood === 'finale' || mood === 'hype' ? 5.0 : 2.2;
    const bounceAmp = mood === 'celebrate' || mood === 'finale' ? 0.055 : 0.02;
    charRoot.position.y = Math.abs(Math.sin(time * bounceSpeed)) * bounceAmp;

    let targetTorsoX = 0.02;
    let targetTorsoZ = Math.sin(time * 1.4) * 0.03;
    let targetHeadX = -0.02 + smoothVoice * 0.05 * Math.sin(time * 12);
    let targetHeadY = smoothLookX * 0.35 + Math.sin(time * 1.1) * 0.08;
    let targetHeadZ = Math.sin(time * 1.6) * 0.035;

    let lShX = -0.35;
    let lShZ = 0.22;
    let lElX = -0.65;

    let rShX = -0.85;
    let rShZ = -0.22;
    let rElX = -1.15;

    let browLeftY = 0.145;
    let browRightY = 0.145;
    let browLeftZ = Math.PI / 2;
    let browRightZ = Math.PI / 2;

    if (mood === 'welcome') {
      lShX = -1.65;
      lShZ = -0.82 + Math.sin(time * 6.0) * 0.22; // flared wide left waving!
      lElX = -0.35;
      rShX = -0.95;
      rShZ = 0.22;
      rElX = -1.15;
      browLeftY = 0.156;
      browRightY = 0.156;
    } else if (mood === 'hype') {
      lShX = -1.25 + Math.sin(time * 6.8) * 0.22;
      lShZ = -0.68;
      lElX = -0.75;
      rShX = -1.0 + Math.cos(time * 6.8) * 0.12;
      rShZ = 0.26;
      rElX = -1.18;
      browLeftY = 0.16;
      browRightY = 0.16;
    } else if (mood === 'celebrate' || mood === 'finale') {
      // Wide open triumphant V-pose — face & eyes 100% unobstructed!
      lShX = -1.85 + Math.sin(time * 7.2) * 0.14;
      lShZ = -0.92;
      lElX = -0.22;
      rShX = -1.7 + Math.cos(time * 7.2) * 0.14;
      rShZ = 0.88;
      rElX = -0.28;
      targetHeadX = -0.06;
      browLeftY = 0.162;
      browRightY = 0.162;
    } else if (mood === 'suspense') {
      targetTorsoX = 0.12;
      lShX = -0.85;
      lShZ = -0.25;
      lElX = -1.25;
      rShX = -1.0;
      rShZ = 0.18;
      rElX = -1.25;
      browLeftZ = Math.PI / 2 - 0.16;
      browRightZ = Math.PI / 2 + 0.16;
    } else if (mood === 'roast') {
      targetHeadZ = 0.14;
      lShX = -0.9;
      lShZ = -0.78;
      lElX = -0.68;
      rShX = -0.92;
      rShZ = 0.48;
      rElX = -0.95;
      browLeftY = 0.168;
      browRightY = 0.138;
      browLeftZ = Math.PI / 2 + 0.15;
      browRightZ = Math.PI / 2 + 0.1;
    } else if (mood === 'shock' || mood === 'bomb') {
      targetTorsoX = -0.08;
      lShX = -1.35 + Math.sin(time * 13) * 0.1;
      lShZ = -0.88;
      lElX = -0.48;
      rShX = -1.25 + Math.cos(time * 13) * 0.1;
      rShZ = 0.84;
      rElX = -0.58;
      browLeftY = 0.17;
      browRightY = 0.17;
    } else if (mood === 'steal') {
      targetTorsoX = 0.08;
      lShX = -1.35;
      lShZ = -0.45 + smoothLookX * 0.3;
      lElX = -0.18;
      rShX = -1.0;
      rShZ = 0.2;
      rElX = -1.2;
      browLeftZ = Math.PI / 2 - 0.14;
      browRightZ = Math.PI / 2 + 0.14;
    }

    if (smoothVoice > 0.08) {
      lShX += Math.sin(time * 9.5) * 0.16 * smoothVoice;
      lElX += Math.cos(time * 8.2) * 0.18 * smoothVoice;
      rShX += Math.sin(time * 6.5) * 0.08 * smoothVoice;
    }

    const k = 1 - Math.exp(-safeDt * 9);
    torsoGroup.rotation.x = THREE.MathUtils.lerp(torsoGroup.rotation.x, targetTorsoX, k);
    torsoGroup.rotation.z = THREE.MathUtils.lerp(torsoGroup.rotation.z, targetTorsoZ, k);
    headGroup.rotation.x = THREE.MathUtils.lerp(headGroup.rotation.x, targetHeadX, k);
    headGroup.rotation.y = THREE.MathUtils.lerp(headGroup.rotation.y, targetHeadY, k);
    headGroup.rotation.z = THREE.MathUtils.lerp(headGroup.rotation.z, targetHeadZ, k);

    leftShoulder.rotation.x = THREE.MathUtils.lerp(leftShoulder.rotation.x, lShX, k);
    leftShoulder.rotation.z = THREE.MathUtils.lerp(leftShoulder.rotation.z, lShZ, k);
    leftElbow.rotation.x = THREE.MathUtils.lerp(leftElbow.rotation.x, lElX, k);

    rightShoulder.rotation.x = THREE.MathUtils.lerp(rightShoulder.rotation.x, rShX, k);
    rightShoulder.rotation.z = THREE.MathUtils.lerp(rightShoulder.rotation.z, rShZ, k);
    rightElbow.rotation.x = THREE.MathUtils.lerp(rightElbow.rotation.x, rElX, k);

    eyebrows[0].position.y = THREE.MathUtils.lerp(eyebrows[0].position.y, browLeftY, k);
    eyebrows[1].position.y = THREE.MathUtils.lerp(eyebrows[1].position.y, browRightY, k);
    eyebrows[0].rotation.z = THREE.MathUtils.lerp(eyebrows[0].rotation.z, browLeftZ, k);
    eyebrows[1].rotation.z = THREE.MathUtils.lerp(eyebrows[1].rotation.z, browRightZ, k);

    neonGoldMat.emissiveIntensity = 1.15 + smoothVoice * 1.15 + Math.sin(time * 3) * 0.18;
  };

  return {
    group: root,
    update,
    dispose: () => {
      signTex.dispose();
    },
  };
}
