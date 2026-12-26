import * as THREE from 'three';

/**
 * Procedural texture generators for a rich, reflective AAA TV broadcast studio.
 */

export function createStudioFloorTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 40, size / 2, size / 2, size / 2);
  grad.addColorStop(0, '#1d376c');
  grad.addColorStop(0.45, '#0f2044');
  grad.addColorStop(0.85, '#071126');
  grad.addColorStop(1, '#040915');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;
  const ringRadii = [110, 190, 275, 360, 445, 495];
  ringRadii.forEach((r, idx) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = idx % 2 === 0 ? 'rgba(255, 203, 98, 0.42)' : 'rgba(96, 165, 250, 0.28)';
    ctx.lineWidth = idx === 2 || idx === 4 ? 5 : 2;
    ctx.stroke();
  });

  for (let i = 0; i < 24; i += 1) {
    const angle = (i / 24) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * 110, cy + Math.sin(angle) * 110);
    ctx.lineTo(cx + Math.cos(angle) * 495, cy + Math.sin(angle) * 495);
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(147, 197, 253, 0.18)' : 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = i % 3 === 0 ? 2 : 1;
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createBeamTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
  grad.addColorStop(0.25, 'rgba(255, 255, 255, 0.36)');
  grad.addColorStop(0.75, 'rgba(255, 255, 255, 0.08)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 512);

  ctx.globalCompositeOperation = 'destination-in';
  const hGrad = ctx.createLinearGradient(0, 0, 128, 0);
  hGrad.addColorStop(0, 'rgba(0,0,0,0)');
  hGrad.addColorStop(0.25, 'rgba(0,0,0,0.85)');
  hGrad.addColorStop(0.5, 'rgba(0,0,0,1)');
  hGrad.addColorStop(0.75, 'rgba(0,0,0,0.85)');
  hGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 0, 128, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSoftGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.28, 'rgba(255,245,215,0.75)');
  g.addColorStop(0.6, 'rgba(255,210,130,0.22)');
  g.addColorStop(1, 'rgba(255,210,130,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface LedWallController {
  texture: THREE.CanvasTexture;
  update: (time: number, primaryHex: string, accentHex: string, energy: number, title: string) => void;
  dispose: () => void;
}

export function createAnimatedLedWall(): LedWallController {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 384;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  // Flip horizontally because CylinderGeometry with THREE.BackSide views the inside face!
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.x = -1;
  texture.offset.x = 1;

  let lastDraw = -1;

  const update = (
    time: number,
    primaryHex: string,
    accentHex: string,
    energy: number,
    title: string,
  ) => {
    if (lastDraw >= 0 && time - lastDraw < 0.042) return;
    lastDraw = time;

    const w = canvas.width;
    const h = canvas.height;

    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#071128');
    bg.addColorStop(0.55, primaryHex);
    bg.addColorStop(1, '#040a18');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Sweeping diagonal broadcast light ribbons
    ctx.save();
    for (let i = 0; i < 6; i += 1) {
      const offset = ((time * (0.28 + energy * 0.35) + i * 0.19) % 1.4) - 0.2;
      const x = offset * w;
      const ribbon = ctx.createLinearGradient(x - 70, 0, x + 70, 0);
      ribbon.addColorStop(0, 'rgba(255,255,255,0)');
      ribbon.addColorStop(0.5, i % 2 === 0 ? `${accentHex}44` : 'rgba(255,255,255,0.14)');
      ribbon.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = ribbon;
      ctx.beginPath();
      ctx.moveTo(x - 50, 0);
      ctx.lineTo(x + 70, 0);
      ctx.lineTo(x - 40, h);
      ctx.lineTo(x - 160, h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Animated broadcast equalizer columns
    const barCount = 48;
    const barW = w / barCount;
    for (let i = 0; i < barCount; i += 1) {
      const distCenter = Math.abs(i - barCount / 2) / (barCount / 2);
      const wave =
        0.5 +
        0.5 *
          Math.sin(time * (3.2 + energy * 3.0) + i * 0.55) *
          Math.cos(time * 1.8 - i * 0.27);
      const barH = (22 + wave * (85 + energy * 90)) * (1.15 - distCenter * 0.55);
      const grad = ctx.createLinearGradient(0, h, 0, h - barH);
      grad.addColorStop(0, `${accentHex}bb`);
      grad.addColorStop(1, '#ffffffcc');
      ctx.fillStyle = grad;
      ctx.fillRect(i * barW + 4, h - barH, barW - 8, barH);
    }

    // Subtle LED scanlines
    ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
    for (let y = 0; y < h; y += 8) {
      ctx.fillRect(0, y, w, 2);
    }

    // Crisp forward-reading show branding banner
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 52px system-ui, -apple-system, sans-serif';
    ctx.shadowColor = accentHex;
    ctx.shadowBlur = 22;
    ctx.fillStyle = 'rgba(255, 253, 247, 0.94)';
    ctx.fillText(title || 'KNOWLEDGE CLASH', w / 2, h * 0.3);

    ctx.font = '800 18px system-ui, -apple-system, sans-serif';
    ctx.shadowBlur = 8;
    ctx.fillStyle = accentHex;
    ctx.fillText('● LIVE FROM STUDIO ONE ●', w / 2, h * 0.49);
    ctx.restore();

    texture.needsUpdate = true;
  };

  return {
    texture,
    update,
    dispose: () => texture.dispose(),
  };
}

export interface PodiumScreenController {
  texture: THREE.CanvasTexture;
  draw: (opts: {
    name: string;
    score: number;
    rank: number;
    accentColor: string;
    statusText?: string;
    highlight?: 'normal' | 'correct' | 'wrong' | 'bomb' | 'buzzed' | 'leader';
  }) => void;
  dispose: () => void;
}

export function createPodiumScreen(): PodiumScreenController {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  let lastKey = '';

  const draw: PodiumScreenController['draw'] = ({
    name,
    score,
    rank,
    accentColor,
    statusText = '',
    highlight = 'normal',
  }) => {
    const key = `${name}|${score}|${rank}|${accentColor}|${statusText}|${highlight}`;
    if (key === lastKey) return;
    lastKey = key;

    const w = canvas.width;
    const h = canvas.height;

    const bgTop =
      highlight === 'bomb'
        ? '#7f1d1d'
        : highlight === 'correct'
          ? '#065f46'
          : highlight === 'buzzed'
            ? '#92400e'
            : highlight === 'wrong'
              ? '#4c0519'
              : '#0b1834';

    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, bgTop);
    bg.addColorStop(1, '#040916');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle =
      highlight === 'bomb'
        ? '#ef4444'
        : highlight === 'correct'
          ? '#22c55e'
          : highlight === 'buzzed'
            ? '#facc15'
            : accentColor;
    ctx.fillRect(0, 0, w, 16);
    ctx.fillRect(0, h - 10, w, 10);

    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, w - 6, h - 6);

    ctx.fillStyle = rank === 1 ? '#f5a623' : 'rgba(255,255,255,0.16)';
    ctx.beginPath();
    ctx.roundRect(w / 2 - 38, 28, 76, 30, 15);
    ctx.fill();
    ctx.fillStyle = rank === 1 ? '#0b162c' : '#f8f5ed';
    ctx.font = '900 18px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`#${rank}`, w / 2, 44);

    ctx.fillStyle = '#fffdf7';
    ctx.font = '900 30px system-ui, sans-serif';
    const trimmed = name.length > 10 ? `${name.slice(0, 9)}…` : name;
    ctx.fillText(trimmed.toUpperCase(), w / 2, 104);

    ctx.fillStyle = highlight === 'bomb' ? '#fca5a5' : '#ffcb62';
    ctx.font = '900 44px system-ui, sans-serif';
    ctx.fillText(score.toLocaleString(), w / 2, 162);

    if (statusText) {
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.font = '800 20px system-ui, sans-serif';
      ctx.fillText(statusText.toUpperCase(), w / 2, 214);
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.font = '700 16px system-ui, sans-serif';
      ctx.fillText('PTS', w / 2, 210);
    }

    texture.needsUpdate = true;
  };

  return {
    texture,
    draw,
    dispose: () => texture.dispose(),
  };
}

export function createLecternSignTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  const bg = ctx.createLinearGradient(0, 0, 512, 192);
  bg.addColorStop(0, '#0a1836');
  bg.addColorStop(0.5, '#193569');
  bg.addColorStop(1, '#0a1836');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 192);

  ctx.strokeStyle = '#ffcb62';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 176);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 44px system-ui, sans-serif';
  ctx.fillStyle = '#ffcb62';
  ctx.shadowColor = '#f5a623';
  ctx.shadowBlur = 14;
  ctx.fillText('KNOWLEDGE', 256, 72);
  ctx.fillStyle = '#fffdf7';
  ctx.fillText('CLASH', 256, 126);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface CategoryDoorScreen {
  texture: THREE.CanvasTexture;
  draw: (doorNum: number, label: string, colorHex: string, votes: number) => void;
  dispose: () => void;
}

export function createCategoryDoorScreen(): CategoryDoorScreen {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  let lastKey = '';

  const draw = (doorNum: number, label: string, colorHex: string, votes: number) => {
    const key = `${doorNum}|${label}|${colorHex}|${votes}`;
    if (key === lastKey) return;
    lastKey = key;

    const w = canvas.width;
    const h = canvas.height;

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#0b1630');
    grad.addColorStop(0.32, colorHex);
    grad.addColorStop(1, '#081226');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Architectural door panel grooves
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 6;
    ctx.strokeRect(18, 18, w - 36, h - 36);
    ctx.strokeStyle = 'rgba(255, 203, 98, 0.6)';
    ctx.lineWidth = 3;
    ctx.strokeRect(30, 30, w - 60, h - 60);

    // Subtle glass diagonal reflection
    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.beginPath();
    ctx.moveTo(30, 30);
    ctx.lineTo(w - 30, 30);
    ctx.lineTo(30, 250);
    ctx.closePath();
    ctx.fill();

    // Door Number badge
    ctx.fillStyle = 'rgba(11, 22, 44, 0.72)';
    ctx.beginPath();
    ctx.roundRect(w / 2 - 44, 56, 88, 44, 22);
    ctx.fill();
    ctx.fillStyle = '#ffcb62';
    ctx.font = '900 24px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`0${doorNum}`, w / 2, 78);

    // Bold category title wrapped nicely on 3D door
    ctx.fillStyle = '#fffdf7';
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 12;
    ctx.font = '900 34px system-ui, sans-serif';
    const words = label.split(' ');
    const lines: string[] = [];
    let current = '';
    for (const word of words) {
      if ((current + ' ' + word).trim().length <= 12) {
        current = (current + ' ' + word).trim();
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);

    const startY = 230 - ((lines.length - 1) * 40) / 2;
    lines.forEach((ln, idx) => {
      ctx.fillText(ln.toUpperCase(), w / 2, startY + idx * 42);
    });
    ctx.shadowBlur = 0;

    // Live Vote Counter pill at door base
    ctx.fillStyle = votes > 0 ? '#ffcb62' : 'rgba(11, 22, 44, 0.75)';
    ctx.beginPath();
    ctx.roundRect(w / 2 - 76, 385, 152, 54, 27);
    ctx.fill();
    ctx.fillStyle = votes > 0 ? '#0b162c' : '#cbd5e1';
    ctx.font = '900 24px system-ui, sans-serif';
    ctx.fillText(`${votes} ${votes === 1 ? 'VOTE' : 'VOTES'}`, w / 2, 412);

    texture.needsUpdate = true;
  };

  return { texture, draw, dispose: () => texture.dispose() };
}

export function createPedestalTexture(place: 1 | 2 | 3): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;

  const palette =
    place === 1
      ? ['#ffe484', '#e59a16', '#78350f']
      : place === 2
        ? ['#f1f5f9', '#94a3b8', '#334155']
        : ['#fdba74', '#c2410c', '#431407'];

  const grad = ctx.createLinearGradient(0, 0, 0, 320);
  grad.addColorStop(0, palette[0]);
  grad.addColorStop(0.55, palette[1]);
  grad.addColorStop(1, palette[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 320);

  // Glossy metallic frame
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 236, 300);

  // Number medallion
  ctx.fillStyle = 'rgba(11, 22, 44, 0.75)';
  ctx.beginPath();
  ctx.arc(128, 132, 66, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fffdf7';
  ctx.lineWidth = 5;
  ctx.stroke();

  ctx.fillStyle = '#fffdf7';
  ctx.font = '900 72px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${place}`, 128, 134);

  ctx.font = '900 26px system-ui, sans-serif';
  ctx.fillStyle = '#0b162c';
  ctx.fillText(place === 1 ? 'CHAMPION' : place === 2 ? '2ND PLACE' : '3RD PLACE', 128, 248);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createGoldCoinTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 18, size / 2, size / 2, size / 2);
  grad.addColorStop(0, '#fff7cc');
  grad.addColorStop(0.55, '#f5b727');
  grad.addColorStop(1, '#b45309');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 108, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#78350f';
  ctx.font = '900 120px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('★', size / 2, size / 2 + 8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
