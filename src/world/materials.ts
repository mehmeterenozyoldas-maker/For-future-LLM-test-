import * as THREE from 'three';

export interface ProceduralTextures {
  snowBump: THREE.CanvasTexture;
  windowEmissive: THREE.CanvasTexture;
  turbinePanelBump: THREE.CanvasTexture;
  bladeCmfMap: THREE.CanvasTexture;
  glowSprite: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextures {
  // 1. Snow micro-relief & wind-drift bump/roughness map (grayscale linear)
  const snowCanvas = document.createElement('canvas');
  snowCanvas.width = 256;
  snowCanvas.height = 256;
  const sCtx = snowCanvas.getContext('2d')!;
  sCtx.fillStyle = '#888888';
  sCtx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 2) {
    const wave = Math.sin(y * 0.14) * 18 + Math.cos(y * 0.05) * 12;
    const shade = Math.round(135 + wave);
    sCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
    sCtx.fillRect(0, y, 256, 2);
  }
  for (let i = 0; i < 3200; i++) {
    const x = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    const y = (Math.sin(i * 78.233) * 19341.123) % 1;
    const px = Math.abs(x) * 256;
    const py = Math.abs(y) * 256;
    const v = i % 3 === 0 ? 225 : 105;
    sCtx.fillStyle = `rgba(${v},${v},${v},0.35)`;
    sCtx.fillRect(px, py, 2, 2);
  }

  const snowBump = new THREE.CanvasTexture(snowCanvas);
  snowBump.wrapS = THREE.RepeatWrapping;
  snowBump.wrapT = THREE.RepeatWrapping;
  snowBump.repeat.set(14, 14);
  snowBump.colorSpace = THREE.NoColorSpace;
  snowBump.anisotropy = maxAnisotropy;

  // 2. Scandinavian City Building Window Matrix (SRGB)
  const winCanvas = document.createElement('canvas');
  winCanvas.width = 128;
  winCanvas.height = 256;
  const wCtx = winCanvas.getContext('2d')!;
  wCtx.fillStyle = '#070f1d';
  wCtx.fillRect(0, 0, 128, 256);

  for (let row = 8; row < 248; row += 14) {
    for (let col = 8; col < 120; col += 16) {
      const seed = Math.abs(Math.sin(row * 19.3 + col * 7.1));
      if (seed > 0.28) {
        wCtx.fillStyle =
          seed > 0.78
            ? '#7dd3fc'
            : seed > 0.5
              ? '#fcd34d'
              : '#bae6fd';
        wCtx.fillRect(col, row, 9, 7);
      }
    }
  }

  const windowEmissive = new THREE.CanvasTexture(winCanvas);
  windowEmissive.wrapS = THREE.RepeatWrapping;
  windowEmissive.wrapT = THREE.RepeatWrapping;
  windowEmissive.colorSpace = THREE.SRGBColorSpace;
  windowEmissive.anisotropy = maxAnisotropy;

  // 3. Industrial Turbine Mast Panel Seams & Brushed Steel Micro-Relief (linear)
  const panelCanvas = document.createElement('canvas');
  panelCanvas.width = 128;
  panelCanvas.height = 256;
  const pCtx = panelCanvas.getContext('2d')!;
  pCtx.fillStyle = '#808080';
  pCtx.fillRect(0, 0, 128, 256);

  // Subtle vertical brushed sheen
  for (let x = 0; x < 128; x += 2) {
    const shade = 124 + Math.round(Math.sin(x * 0.65) * 6);
    pCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
    pCtx.fillRect(x, 0, 1, 256);
  }
  // Circumferential weld seams across tower sections
  [64, 128, 192].forEach((seamY) => {
    pCtx.fillStyle = '#3c3c3c';
    pCtx.fillRect(0, seamY, 128, 3);
    pCtx.fillStyle = '#b4b4b4';
    pCtx.fillRect(0, seamY + 3, 128, 1);
  });

  const turbinePanelBump = new THREE.CanvasTexture(panelCanvas);
  turbinePanelBump.wrapS = THREE.RepeatWrapping;
  turbinePanelBump.wrapT = THREE.RepeatWrapping;
  turbinePanelBump.colorSpace = THREE.NoColorSpace;
  turbinePanelBump.anisotropy = maxAnisotropy;

  // 4. Lofted Airfoil Blade CMF Map: Composite Frost White + Arctic Signal-Red Tip Stripe (SRGB)
  const bladeCanvas = document.createElement('canvas');
  bladeCanvas.width = 64;
  bladeCanvas.height = 256;
  const bCtx = bladeCanvas.getContext('2d')!;
  // Base Satin Frost Composite (v = 0..1 along blade span)
  bCtx.fillStyle = '#f1f6fc';
  bCtx.fillRect(0, 0, 64, 256);
  // Subtle structural spar shading along root-to-mid chord
  bCtx.fillStyle = '#e2ecf7';
  bCtx.fillRect(0, 180, 64, 76);
  // High-visibility Arctic Signal Red-Orange safety tip (top ~18% of blade span, uv.y near 1 -> canvas top y=0..46)
  bCtx.fillStyle = '#ef4444';
  bCtx.fillRect(0, 0, 64, 44);
  // Thin crisp white/dark demarcation pinstripe
  bCtx.fillStyle = '#1e293b';
  bCtx.fillRect(0, 44, 64, 4);

  const bladeCmfMap = new THREE.CanvasTexture(bladeCanvas);
  bladeCmfMap.colorSpace = THREE.SRGBColorSpace;
  bladeCmfMap.anisotropy = maxAnisotropy;

  // 5. Soft radial glow sprite for electric particles
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = 64;
  glowCanvas.height = 64;
  const gCtx = glowCanvas.getContext('2d')!;
  const grad = gCtx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.22, 'rgba(210, 248, 255, 0.92)');
  grad.addColorStop(0.55, 'rgba(56, 189, 248, 0.35)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  gCtx.fillStyle = grad;
  gCtx.fillRect(0, 0, 64, 64);

  const glowSprite = new THREE.CanvasTexture(glowCanvas);
  glowSprite.colorSpace = THREE.SRGBColorSpace;

  // 6. Radial contact shadow disc
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 64;
  shadowCanvas.height = 64;
  const shCtx = shadowCanvas.getContext('2d')!;
  const shGrad = shCtx.createRadialGradient(32, 32, 4, 32, 32, 32);
  shGrad.addColorStop(0.0, 'rgba(6, 16, 36, 0.72)');
  shGrad.addColorStop(0.55, 'rgba(8, 20, 44, 0.28)');
  shGrad.addColorStop(1.0, 'rgba(8, 20, 44, 0.0)');
  shCtx.fillStyle = shGrad;
  shCtx.fillRect(0, 0, 64, 64);

  const contactShadow = new THREE.CanvasTexture(shadowCanvas);
  contactShadow.colorSpace = THREE.SRGBColorSpace;

  return {
    snowBump,
    windowEmissive,
    turbinePanelBump,
    bladeCmfMap,
    glowSprite,
    contactShadow,
    dispose: () => {
      snowBump.dispose();
      windowEmissive.dispose();
      turbinePanelBump.dispose();
      bladeCmfMap.dispose();
      glowSprite.dispose();
      contactShadow.dispose();
    },
  };
}
