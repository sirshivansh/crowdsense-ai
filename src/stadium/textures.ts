import * as THREE from 'three';

/**
 * Generates a realistic manicured football pitch CanvasTexture with alternating
 * mowing stripes and razor-sharp regulation chalk markings.
 */
export function createPitchTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 680;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0e4d2d';
  ctx.fillRect(0, 0, w, h);

  const stripeCount = 16;
  const stripeW = w / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#146039' : '#0f502e';
    ctx.fillRect(i * stripeW, 0, stripeW, h);
  }

  // Subtle broadcast mower cross-band sheen
  const bandH = h / 8;
  for (let j = 0; j < 8; j++) {
    ctx.fillStyle = j % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.03)';
    ctx.fillRect(0, j * bandH, w, bandH);
  }

  const padX = 56;
  const padY = 44;
  const pw = w - padX * 2;
  const ph = h - padY * 2;
  ctx.strokeStyle = 'rgba(244, 248, 252, 0.94)';
  ctx.lineWidth = 4;

  ctx.strokeRect(padX, padY, pw, ph);

  ctx.beginPath();
  ctx.moveTo(w / 2, padY);
  ctx.lineTo(w / 2, h - padY);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(w / 2, h / 2, 74, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, 5, 0, Math.PI * 2);
  ctx.fill();

  // Penalty boxes
  const boxW = 132;
  const boxH = 310;
  ctx.strokeRect(padX, h / 2 - boxH / 2, boxW, boxH);
  ctx.strokeRect(w - padX - boxW, h / 2 - boxH / 2, boxW, boxH);

  // 6-yard boxes
  const goalW = 48;
  const goalH = 148;
  ctx.strokeRect(padX, h / 2 - goalH / 2, goalW, goalH);
  ctx.strokeRect(w - padX - goalW, h / 2 - goalH / 2, goalW, goalH);

  // Penalty arcs & spots
  ctx.beginPath();
  ctx.arc(padX + 94, h / 2, 66, -0.68, 0.68);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(w - padX - 94, h / 2, 66, Math.PI - 0.68, Math.PI + 0.68);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(padX + 94, h / 2, 4, 0, Math.PI * 2);
  ctx.arc(w - padX - 94, h / 2, 4, 0, Math.PI * 2);
  ctx.fill();

  // Corner arcs
  const cr = 18;
  ctx.beginPath(); ctx.arc(padX, padY, cr, 0, Math.PI / 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(w - padX, padY, cr, Math.PI / 2, Math.PI); ctx.stroke();
  ctx.beginPath(); ctx.arc(padX, h - padY, cr, -Math.PI / 2, 0); ctx.stroke();
  ctx.beginPath(); ctx.arc(w - padX, h - padY, cr, Math.PI, Math.PI * 1.5); ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Generates high-DPI crisp RetroFusion stadium fascia / wayfinding signage texture.
 * Double resolution prevents pixelation during close architectural camera sweeps.
 */
export function createSignTexture(
  label: string,
  sublabel?: string,
  accentHex = '#2ce0e8',
  bgHex = '#0a101b'
): THREE.CanvasTexture {
  const w = 1024;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, w, h);

  // Subtle horizontal brushed-metal lines
  ctx.fillStyle = 'rgba(255,255,255,0.02)';
  for (let y = 0; y < h; y += 8) {
    ctx.fillRect(0, y, w, 2);
  }

  // Hairline aerospace top/bottom trim
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, w, 8);
  ctx.fillRect(0, h - 8, w, 8);

  // Corner calibration brackets
  ctx.fillStyle = accentHex;
  ctx.fillRect(28, 28, 24, 4);
  ctx.fillRect(28, 28, 4, 24);
  ctx.fillRect(w - 52, h - 32, 24, 4);
  ctx.fillRect(w - 32, h - 52, 4, 24);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#edf2f8';
  ctx.font = sublabel
    ? '700 84px "Chakra Petch", system-ui, sans-serif'
    : '700 108px "Chakra Petch", system-ui, sans-serif';
  ctx.fillText(label, w / 2, sublabel ? 104 : 132);

  if (sublabel) {
    ctx.fillStyle = accentHex;
    ctx.font = '600 34px "JetBrains Mono", monospace';
    ctx.fillText(sublabel, w / 2, 184);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Generates precision concrete seating riser striping so bowl tiers read with crisp architectural steps.
 */
export function createTierRiserTexture(isDark: boolean): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = isDark ? '#182131' : '#bcc7d6';
  ctx.fillRect(0, 0, w, h);

  // Concentric stepped seating rows
  const rows = 12;
  const rowH = h / rows;
  for (let r = 0; r < rows; r++) {
    ctx.fillStyle = r % 2 === 0
      ? (isDark ? '#1e293d' : '#c6d1df')
      : (isDark ? '#141c2b' : '#b2bfd0');
    ctx.fillRect(0, r * rowH, w, rowH);
    ctx.fillStyle = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.08)';
    ctx.fillRect(0, r * rowH, w, 1.5);
  }

  // Radial concrete aisle stairs
  ctx.fillStyle = isDark ? '#2f3d56' : '#dfe6ef';
  for (let x = 0; x < w; x += 128) {
    ctx.fillRect(x, 0, 8, h);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(6, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Generates subtle aerospace blueprint plaza grid ground texture.
 */
export function createPlazaGridTexture(isDark: boolean): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = isDark ? '#090e18' : '#d8e0ea';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.06)' : 'rgba(15, 23, 42, 0.07)';
  ctx.lineWidth = 1.5;
  const step = 64;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(size, i); ctx.stroke();
  }

  // Major cross-hair ticks
  ctx.strokeStyle = isDark ? 'rgba(44, 224, 232, 0.14)' : 'rgba(8, 145, 178, 0.18)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(24, 0); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 24); ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(18, 18);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates crisp perimeter LED ribbon board texture.
 */
export function createRibbonTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#071526';
  ctx.fillRect(0, 0, 1024, 64);

  ctx.fillStyle = '#2ce0e8';
  ctx.fillRect(0, 0, 1024, 3);
  ctx.fillStyle = '#f5a623';
  ctx.fillRect(0, 61, 1024, 3);

  ctx.fillStyle = '#edf2f8';
  ctx.font = '600 24px "JetBrains Mono", monospace';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  const labels = ['CROWDSENSE AI', 'TELEMETRY TWIN', 'PREDICT · PROTECT', 'LIVE OPS'];
  labels.forEach((lbl, idx) => {
    ctx.fillText(lbl, 128 + idx * 256, 33);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(3, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
