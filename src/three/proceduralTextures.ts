import * as THREE from 'three';
import { EventType } from '../types/stadium';

function finalizeTexture(
  canvas: HTMLCanvasElement,
  maxAnisotropy: number,
  isColor = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

export function createFieldTexture(
  eventType: EventType,
  maxAnisotropy = 4
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 640;
  const ctx = canvas.getContext('2d')!;

  if (eventType === 'football') {
    // Mowed turf stripes
    const stripes = 14;
    const stripeW = canvas.width / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#1F6B36' : '#25793E';
      ctx.fillRect(i * stripeW, 0, stripeW + 1, canvas.height);
    }

    // Subtle grass grain noise
    ctx.fillStyle = 'rgba(255,255,255,0.025)';
    for (let i = 0; i < 1600; i++) {
      const gx = (i * 97) % canvas.width;
      const gy = (i * 53) % canvas.height;
      ctx.fillRect(gx, gy, 2, 2);
    }

    // Pitch chalk lines
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.92)';
    ctx.lineWidth = 4;

    const padX = 70;
    const padY = 58;
    const pw = canvas.width - padX * 2;
    const ph = canvas.height - padY * 2;

    // Outer boundary
    ctx.strokeRect(padX, padY, pw, ph);
    // Halfway line
    ctx.beginPath();
    ctx.moveTo(canvas.width / 2, padY);
    ctx.lineTo(canvas.width / 2, padY + ph);
    ctx.stroke();

    // Center circle
    ctx.beginPath();
    ctx.arc(canvas.width / 2, canvas.height / 2, 74, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(248, 250, 252, 0.95)';
    ctx.beginPath();
    ctx.arc(canvas.width / 2, canvas.height / 2, 5, 0, Math.PI * 2);
    ctx.fill();

    // Penalty areas
    const boxW = 132;
    const boxH = 290;
    const boxY = (canvas.height - boxH) / 2;
    ctx.strokeRect(padX, boxY, boxW, boxH);
    ctx.strokeRect(canvas.width - padX - boxW, boxY, boxW, boxH);

    // 6-yard boxes
    const sixW = 48;
    const sixH = 140;
    const sixY = (canvas.height - sixH) / 2;
    ctx.strokeRect(padX, sixY, sixW, sixH);
    ctx.strokeRect(canvas.width - padX - sixW, sixY, sixW, sixH);

    // Penalty arcs
    ctx.beginPath();
    ctx.arc(padX + 94, canvas.height / 2, 60, -0.68, 0.68);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(canvas.width - padX - 94, canvas.height / 2, 60, Math.PI - 0.68, Math.PI + 0.68);
    ctx.stroke();
  } else if (eventType === 'basketball') {
    // Hardwood court base
    ctx.fillStyle = '#C98F56';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Wood plank lines
    for (let y = 0; y < canvas.height; y += 16) {
      ctx.fillStyle = (y / 16) % 2 === 0 ? 'rgba(0,0,0,0.035)' : 'rgba(255,255,255,0.03)';
      ctx.fillRect(0, y, canvas.width, 16);
      ctx.strokeStyle = 'rgba(92, 54, 24, 0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }

    // Outer apron
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 36;
    ctx.strokeRect(18, 18, canvas.width - 36, canvas.height - 36);

    const padX = 64;
    const padY = 56;
    const cw = canvas.width - padX * 2;
    const ch = canvas.height - padY * 2;

    // Key paint
    ctx.fillStyle = '#1D4ED8';
    const keyW = 165;
    const keyH = 160;
    ctx.fillRect(padX, (canvas.height - keyH) / 2, keyW, keyH);
    ctx.fillRect(canvas.width - padX - keyW, (canvas.height - keyH) / 2, keyW, keyH);

    // Center circle
    ctx.beginPath();
    ctx.arc(canvas.width / 2, canvas.height / 2, 72, 0, Math.PI * 2);
    ctx.fillStyle = '#1E293B';
    ctx.fill();
    ctx.strokeStyle = '#F8FAFC';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Court boundary + midcourt line
    ctx.strokeRect(padX, padY, cw, ch);
    ctx.beginPath();
    ctx.moveTo(canvas.width / 2, padY);
    ctx.lineTo(canvas.width / 2, padY + ch);
    ctx.stroke();

    // Key outlines & 3-point arcs
    ctx.strokeRect(padX, (canvas.height - keyH) / 2, keyW, keyH);
    ctx.strokeRect(canvas.width - padX - keyW, (canvas.height - keyH) / 2, keyW, keyH);

    ctx.beginPath();
    ctx.arc(padX + 42, canvas.height / 2, 195, -Math.PI * 0.43, Math.PI * 0.43);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(canvas.width - padX - 42, canvas.height / 2, 195, Math.PI * 0.57, Math.PI * 1.43);
    ctx.stroke();
  } else if (eventType === 'concert') {
    // Acoustic arena floor + pit markings
    const grad = ctx.createRadialGradient(
      canvas.width / 2,
      canvas.height * 0.25,
      40,
      canvas.width / 2,
      canvas.height * 0.5,
      580
    );
    grad.addColorStop(0, '#1E293B');
    grad.addColorStop(1, '#0F172A');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle floor grid tiles
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= canvas.width; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }
    for (let y = 0; y <= canvas.height; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }

    // Golden Circle / VIP Pit demarcation lines
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
    ctx.lineWidth = 3;
    ctx.strokeRect(120, 90, canvas.width - 240, canvas.height - 180);
  } else if (eventType === 'cricket') {
    // Mowed concentric / radial cricket outfield
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    ctx.fillStyle = '#18542A';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Alternating mowed grass bands
    const stripes = 18;
    const sw = canvas.width / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#1F6C36' : '#257B3E';
      ctx.fillRect(i * sw, 0, sw + 1, canvas.height);
    }

    // Oval boundary rope
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.94)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 455, 275, 0, 0, Math.PI * 2);
    ctx.stroke();

    // 30-yard inner fielding restriction oval (dashed)
    ctx.save();
    ctx.setLineDash([14, 10]);
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.78)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 245, 155, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Central cricket square (adjacent pitch strips)
    ctx.fillStyle = '#338849';
    ctx.fillRect(cx - 88, cy - 64, 176, 128);
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1;
    for (let py = cy - 52; py <= cy + 52; py += 26) {
      ctx.beginPath();
      ctx.moveTo(cx - 88, py);
      ctx.lineTo(cx + 88, py);
      ctx.stroke();
    }

    // Main rolled clay batting pitch
    ctx.fillStyle = '#C9A875';
    ctx.fillRect(cx - 86, cy - 15, 172, 30);

    // Popping, bowling, and return creases
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.lineWidth = 2.5;
    [-1, 1].forEach((dir) => {
      const bx = cx + dir * 72;
      const px = cx + dir * 60;
      // Bowling crease
      ctx.beginPath();
      ctx.moveTo(bx, cy - 13);
      ctx.lineTo(bx, cy + 13);
      ctx.stroke();
      // Popping crease
      ctx.beginPath();
      ctx.moveTo(px, cy - 17);
      ctx.lineTo(px, cy + 17);
      ctx.stroke();
      // Return creases
      ctx.beginPath();
      ctx.moveTo(bx + dir * 8, cy - 13);
      ctx.lineTo(px, cy - 13);
      ctx.moveTo(bx + dir * 8, cy + 13);
      ctx.lineTo(px, cy + 13);
      ctx.stroke();
    });
  } else {
    // Baseball Diamond / Oval
    const grad = ctx.createRadialGradient(
      canvas.width / 2,
      canvas.height / 2,
      60,
      canvas.width / 2,
      canvas.height / 2,
      520
    );
    grad.addColorStop(0, '#277D40');
    grad.addColorStop(1, '#1A592C');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Infield clay circle/diamond
    ctx.fillStyle = '#A67249';
    ctx.beginPath();
    ctx.arc(canvas.width / 2, canvas.height / 2, 130, 0, Math.PI * 2);
    ctx.fill();

    // Inner grass diamond
    ctx.fillStyle = '#25793E';
    ctx.beginPath();
    ctx.moveTo(canvas.width / 2, canvas.height / 2 - 82);
    ctx.lineTo(canvas.width / 2 + 82, canvas.height / 2);
    ctx.lineTo(canvas.width / 2, canvas.height / 2 + 82);
    ctx.lineTo(canvas.width / 2 - 82, canvas.height / 2);
    ctx.closePath();
    ctx.fill();

    // Chalk foul lines
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(canvas.width / 2, canvas.height / 2, 270, 0, Math.PI * 2);
    ctx.stroke();
  }

  return finalizeTexture(canvas, maxAnisotropy, true);
}

export function createLedScreenTexture(title: string, maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 512, 192);
  grad.addColorStop(0, '#0F172A');
  grad.addColorStop(0.5, '#1E3A8A');
  grad.addColorStop(1, '#0F172A');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 192);

  // Subtle scanlines
  ctx.fillStyle = 'rgba(255,255,255,0.04)';
  for (let y = 0; y < 192; y += 4) {
    ctx.fillRect(0, y, 512, 1);
  }

  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = 3;
  ctx.strokeRect(8, 8, 496, 176);

  ctx.fillStyle = '#F8FAFC';
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const cleanTitle = (title || 'LIVE STADIUM').slice(0, 26).toUpperCase();
  ctx.fillText(cleanTitle, 256, 82);

  ctx.fillStyle = '#F59E0B';
  ctx.font = 'bold 16px monospace';
  ctx.fillText('LIVE 3D VIEW  ·  SELECT YOUR SEATS', 256, 126);

  return finalizeTexture(canvas, maxAnisotropy, true);
}

export function createPlazaGroundTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#121824';
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 512; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  return finalizeTexture(canvas, maxAnisotropy, true);
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 124);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.65)');
  grad.addColorStop(0.6, 'rgba(0, 0, 0, 0.28)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}
