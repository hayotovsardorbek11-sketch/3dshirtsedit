import { EMBLEM_MAP } from '../data/emblems';
import type { GarmentDesignState } from '../types/studio';

const thumbCache = new Map<string, string>();

/**
 * Generates crisp, studio-lit 2D rendered thumbnail data URLs for any
 * GarmentDesignState so every card in the 4x2 grid, Home page, and Marketplace
 * matches the exact garment silhouette, colors, patterns, stripes, and emblems.
 */
export function renderGarmentThumbnail(design: GarmentDesignState): string {
  const key = JSON.stringify({
    id: design.id,
    cat: design.category,
    b: design.parts.body.color,
    bp: design.parts.body.pattern,
    bpc: design.parts.body.patternColor,
    s: design.parts.sleeves.color,
    h: design.parts.hood.color,
    t: design.parts.trim.color,
    p: design.parts.pockets.color,
    st: design.parts.stripe.color,
    hw: design.parts.hardware.color,
    in: design.parts.inner.color,
    tail: [
      design.tailoring.upperStyle,
      design.tailoring.collarStyle,
      design.tailoring.closureStyle,
      design.tailoring.pocketStyle,
      design.tailoring.showStripes,
      design.tailoring.showButtons,
      design.tailoring.showShoulderAccent,
      design.tailoring.hatStyle,
      design.tailoring.pantsStyle,
      design.tailoring.accessorySubtype,
      design.tailoring.width,
      design.tailoring.length,
    ],
    dec: design.decals
      .filter((d) => d.visible && d.zone === 'front')
      .map((d) => [d.kind, d.emblemId, d.text, d.color, d.x, d.y, d.scale]),
  });

  const existing = thumbCache.get(key);
  if (existing) return existing;
  if (typeof document === 'undefined') return '';

  const w = 180;
  const h = 180;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Subtle dark studio card backdrop with ambient violet falloff
  const bg = ctx.createRadialGradient(w * 0.5, h * 0.42, 8, w * 0.5, h * 0.5, w * 0.72);
  bg.addColorStop(0, '#2B2446');
  bg.addColorStop(0.65, '#1D1831');
  bg.addColorStop(1, '#141123');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Soft floor shadow
  const sh = ctx.createRadialGradient(w * 0.5, h * 0.87, 4, w * 0.5, h * 0.87, 56);
  sh.addColorStop(0, 'rgba(0,0,0,0.62)');
  sh.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sh;
  ctx.fillRect(20, h * 0.74, w - 40, 42);

  const bodyC = design.parts.body.color;
  const sleeveC = design.parts.sleeves.color;
  const hoodC = design.parts.hood.color;
  const trimC = design.parts.trim.color;
  const pocketC = design.parts.pockets.color;
  const stripeC = design.parts.stripe.color;
  const hwC = design.parts.hardware.color;

  const shadeOverlay = (x: number, y: number, rw: number, rh: number) => {
    const g = ctx.createLinearGradient(x, y, x + rw, y + rh * 0.2);
    g.addColorStop(0, 'rgba(255,255,255,0.16)');
    g.addColorStop(0.28, 'rgba(255,255,255,0.04)');
    g.addColorStop(0.7, 'rgba(0,0,0,0.08)');
    g.addColorStop(1, 'rgba(0,0,0,0.28)');
    return g;
  };

  const drawPatternClipped = () => {
    const pat = design.parts.body.pattern;
    if (pat === 'lightning') {
      ctx.strokeStyle = design.parts.body.patternColor;
      ctx.lineCap = 'round';
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        const sx = 54 + i * 24;
        ctx.moveTo(sx, 42);
        ctx.lineTo(sx - 10, 74);
        ctx.lineTo(sx + 8, 98);
        ctx.lineTo(sx - 6, 138);
        ctx.globalAlpha = 0.45;
        ctx.lineWidth = 6;
        ctx.stroke();
        ctx.globalAlpha = 0.95;
        ctx.lineWidth = 1.8;
        ctx.strokeStyle = '#E9D5FF';
        ctx.stroke();
        ctx.strokeStyle = design.parts.body.patternColor;
      }
      ctx.globalAlpha = 1;
    } else if (pat === 'carbon') {
      ctx.fillStyle = design.parts.body.patternColor;
      ctx.globalAlpha = 0.28;
      for (let py = 30; py < 155; py += 8) {
        for (let px = 20; px < 160; px += 8) {
          if (((px + py) / 8) % 2 === 0) ctx.fillRect(px, py, 4, 4);
        }
      }
      ctx.globalAlpha = 1;
    } else if (pat === 'checkered') {
      ctx.fillStyle = design.parts.body.patternColor;
      ctx.globalAlpha = 0.55;
      for (let py = 30; py < 155; py += 14) {
        for (let px = 20; px < 160; px += 14) {
          if (((px / 14 + py / 14) | 0) % 2 === 0) ctx.fillRect(px, py, 14, 14);
        }
      }
      ctx.globalAlpha = 1;
    } else if (pat === 'camo') {
      ctx.fillStyle = design.parts.body.patternColor;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.ellipse(68, 76, 16, 10, 0.3, 0, Math.PI * 2);
      ctx.ellipse(106, 92, 18, 11, -0.4, 0, Math.PI * 2);
      ctx.ellipse(82, 122, 15, 9, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  };

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (design.category === 'jacket' || design.category === 'hoodie' || design.category === 'tshirt') {
    const isTee = design.category === 'tshirt';
    const upperStyle =
      design.tailoring.upperStyle ??
      (isTee
        ? design.tailoring.width >= 1.08
          ? 'oversized'
          : 'regular'
        : design.category === 'hoodie'
          ? 'hoodie'
          : design.tailoring.collarStyle === 'open'
            ? 'denim'
            : design.tailoring.collarStyle === 'stand' && !design.tailoring.showButtons
              ? 'bomber'
              : 'moto');
    const isOversizedTee = isTee && upperStyle === 'oversized';
    const isRegularTee = isTee && upperStyle === 'regular';
    const isDenim = upperStyle === 'denim';
    const isBomber = upperStyle === 'bomber';
    const isMoto = upperStyle === 'moto';
    const hasHood = design.tailoring.collarStyle === 'hood';

    // Back hood or collar
    if (hasHood) {
      ctx.fillStyle = hoodC;
      ctx.beginPath();
      ctx.moveTo(64, 52);
      ctx.quadraticCurveTo(60, 22, 90, 20);
      ctx.quadraticCurveTo(120, 22, 116, 52);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath();
      ctx.ellipse(90, 42, 17, 13, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (isDenim || isMoto || design.tailoring.collarStyle === 'open') {
      // Pointed denim / moto fold-over collar
      ctx.fillStyle = hoodC;
      ctx.beginPath();
      ctx.moveTo(66, 40);
      ctx.lineTo(114, 40);
      ctx.lineTo(120, 56);
      ctx.lineTo(100, 62);
      ctx.lineTo(90, 50);
      ctx.lineTo(80, 62);
      ctx.lineTo(60, 56);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.38)';
      ctx.beginPath();
      ctx.ellipse(90, 42, 14, 5, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (design.tailoring.collarStyle === 'stand' || design.tailoring.collarStyle === 'mock') {
      ctx.fillStyle = hoodC;
      ctx.beginPath();
      ctx.roundRect(70, 32, 40, 20, 6);
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.38)';
      ctx.beginPath();
      ctx.ellipse(90, 36, 15, 5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Left & Right Sleeves
    const drawSleeve = (dir: -1 | 1) => {
      ctx.save();
      ctx.translate(90, 0);
      ctx.scale(dir, 1);
      ctx.fillStyle = sleeveC;
      ctx.beginPath();
      if (isRegularTee) {
        ctx.moveTo(29, 48);
        ctx.lineTo(56, 66);
        ctx.lineTo(48, 86);
        ctx.lineTo(31, 78);
      } else if (isOversizedTee) {
        ctx.moveTo(35, 49);
        ctx.lineTo(72, 78);
        ctx.lineTo(59, 105);
        ctx.lineTo(38, 89);
      } else if (isBomber) {
        ctx.moveTo(33, 49);
        ctx.quadraticCurveTo(56, 58, 66, 94);
        ctx.lineTo(72, 134);
        ctx.lineTo(54, 140);
        ctx.lineTo(43, 100);
        ctx.lineTo(36, 86);
      } else {
        ctx.moveTo(32, 49);
        ctx.quadraticCurveTo(50, 56, 62, 95);
        ctx.lineTo(71, 136);
        ctx.lineTo(52, 141);
        ctx.lineTo(40, 102);
        ctx.lineTo(35, 86);
      }
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.clip();
      drawPatternClipped();
      ctx.fillStyle = shadeOverlay(30, 48, 44, 95);
      ctx.fill();
      if (design.tailoring.showShoulderAccent && !isTee) {
        ctx.strokeStyle = stripeC;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(36, 50);
        ctx.lineTo(66, 136);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(41, 51);
        ctx.lineTo(70, 134);
        ctx.stroke();
      }
      if (isBomber && dir === -1) {
        // Bomber utility sleeve pocket
        ctx.fillStyle = pocketC;
        ctx.fillRect(46, 76, 12, 18);
        ctx.fillStyle = stripeC;
        ctx.fillRect(47, 79, 4, 11);
      }
      ctx.restore();

      if (!isTee) {
        // Cuff
        ctx.fillStyle = isDenim ? sleeveC : trimC;
        ctx.beginPath();
        ctx.moveTo(52, 136);
        ctx.lineTo(70, 131);
        ctx.lineTo(72, 142);
        ctx.lineTo(54, 147);
        ctx.closePath();
        ctx.fill();
        if (design.tailoring.showStripes) {
          ctx.strokeStyle = stripeC;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(53, 140);
          ctx.lineTo(71, 135);
          ctx.moveTo(54, 144);
          ctx.lineTo(72, 139);
          ctx.stroke();
        }
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    };
    drawSleeve(-1);
    drawSleeve(1);

    // Main Torso
    const topHalf = isRegularTee ? 31 : isOversizedTee ? 39 : 36;
    const hemHalf = isRegularTee ? 31 : isOversizedTee ? 40 : isBomber || isDenim ? 35 : 36;
    const hemY = isDenim ? 136 : 142;

    ctx.fillStyle = bodyC;
    ctx.beginPath();
    ctx.moveTo(64, 46);
    ctx.quadraticCurveTo(90, 56, 116, 46);
    ctx.lineTo(90 + topHalf, 52);
    ctx.lineTo(90 + hemHalf, hemY);
    ctx.quadraticCurveTo(90, hemY + 6, 90 - hemHalf, hemY);
    ctx.lineTo(90 - topHalf, 52);
    ctx.closePath();
    ctx.fill();

    ctx.save();
    ctx.clip();
    drawPatternClipped();
    ctx.fillStyle = shadeOverlay(50, 46, 80, 102);
    ctx.fill();

    // Inner tee & jacket opening
    if (design.category === 'jacket' && design.tailoring.showInnerLayer) {
      ctx.fillStyle = design.parts.inner.color;
      ctx.fillRect(82, 48, 16, 98);
      ctx.strokeStyle = stripeC;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(81, 48);
      ctx.lineTo(81, 146);
      ctx.moveTo(99, 48);
      ctx.lineTo(99, 146);
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else if (isMoto && design.tailoring.closureStyle === 'zipper') {
      // Diagonal moto zip
      ctx.strokeStyle = hwC;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(98, 52);
      ctx.lineTo(93, 138);
      ctx.stroke();
    } else if (design.tailoring.closureStyle === 'zipper') {
      ctx.strokeStyle = hwC;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(90, 48);
      ctx.lineTo(90, hemY + 2);
      ctx.stroke();
    }

    // Denim jacket front V-pleats & yoke
    if (isDenim) {
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(54, 66);
      ctx.lineTo(126, 66);
      ctx.moveTo(76, 66);
      ctx.lineTo(79, hemY);
      ctx.moveTo(104, 66);
      ctx.lineTo(101, hemY);
      ctx.stroke();
    }

    // Snap / Tack buttons
    if (design.tailoring.showButtons) {
      ctx.fillStyle = hwC;
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.arc(design.tailoring.showInnerLayer ? 96 : 90, 62 + i * 16, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Pockets
    if (design.tailoring.pocketStyle === 'kangaroo') {
      ctx.fillStyle = pocketC;
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(69, 106);
      ctx.lineTo(111, 106);
      ctx.lineTo(116, 134);
      ctx.lineTo(64, 134);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (design.tailoring.pocketStyle === 'welt') {
      ctx.strokeStyle = pocketC;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(68, 112);
      ctx.lineTo(61, 131);
      ctx.moveTo(112, 112);
      ctx.lineTo(119, 131);
      ctx.stroke();
    } else if (design.tailoring.pocketStyle === 'chest') {
      ctx.fillStyle = pocketC;
      ctx.fillRect(62, 68, 16, 14);
      ctx.fillRect(102, 68, 16, 14);
      if (isDenim) {
        ctx.fillStyle = hwC;
        ctx.beginPath();
        ctx.arc(70, 72, 1.5, 0, Math.PI * 2);
        ctx.arc(110, 72, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Drawstrings
    if (design.tailoring.showDrawstrings && hasHood) {
      ctx.strokeStyle = design.parts.body.color === '#EFEFF4' || design.parts.body.color === '#F1F0F5' ? '#C7C6D4' : '#E5E7EB';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(83, 52);
      ctx.lineTo(82, 76);
      ctx.moveTo(97, 52);
      ctx.lineTo(98, 76);
      ctx.stroke();
    }

    // Front emblems / text
    for (const d of design.decals) {
      if (!d.visible || d.zone !== 'front') continue;
      const dx = 90 + d.x * 28;
      const dy = 92 - d.y * 34;
      const ds = 36 * d.scale;
      ctx.save();
      ctx.translate(dx, dy);
      ctx.rotate((d.rotation * Math.PI) / 180);
      if (d.kind === 'emblem' && d.emblemId && EMBLEM_MAP[d.emblemId]) {
        const tmp = document.createElement('canvas');
        tmp.width = 96;
        tmp.height = 96;
        const tc = tmp.getContext('2d');
        if (tc) {
          EMBLEM_MAP[d.emblemId].draw(tc, 96, d.color, d.accentColor ?? EMBLEM_MAP[d.emblemId].defaultAccent);
          ctx.drawImage(tmp, -ds / 2, -ds / 2, ds, ds);
        }
      } else if (d.kind === 'text' && d.text) {
        ctx.fillStyle = d.color;
        ctx.font = `700 ${Math.max(8, Math.round(ds * 0.42))}px "${d.fontFamily ?? 'Outfit'}", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(d.text, 0, 0);
      }
      ctx.restore();
    }

    // Ribbed bottom hem
    if (!isTee) {
      ctx.fillStyle = isDenim ? bodyC : trimC;
      ctx.fillRect(90 - hemHalf, hemY - 6, hemHalf * 2, 13);
      if (design.tailoring.showStripes) {
        ctx.fillStyle = stripeC;
        ctx.fillRect(90 - hemHalf, hemY - 2.5, hemHalf * 2, 2);
        ctx.fillRect(90 - hemHalf, hemY + 1.5, hemHalf * 2, 2);
      }
    }
    ctx.restore();

    // Crew collar rim
    if (isTee || design.tailoring.collarStyle === 'crew') {
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath();
      ctx.ellipse(90, 47, isRegularTee ? 16 : 18, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = trimC;
      ctx.lineWidth = isOversizedTee ? 4.5 : 3.5;
      ctx.beginPath();
      ctx.arc(90, 45, isRegularTee ? 16 : 18, 0.12 * Math.PI, 0.88 * Math.PI);
      ctx.stroke();
    }

    // Outer subtle rim highlight
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(64, 46);
    ctx.lineTo(90 + topHalf, 52);
    ctx.lineTo(90 + hemHalf, hemY);
    ctx.lineTo(90 - hemHalf, hemY);
    ctx.lineTo(90 - topHalf, 52);
    ctx.closePath();
    ctx.stroke();
  } else if (design.category === 'pants') {
    const pStyle = design.tailoring.pantsStyle ?? 'cargo';
    const legOut = pStyle === 'cargo' ? 127 : pStyle === 'jeans' ? 121 : 117;
    const legOutL = 180 - legOut;
    ctx.fillStyle = bodyC;
    ctx.beginPath();
    ctx.moveTo(60, 34);
    ctx.lineTo(120, 34);
    ctx.lineTo(legOut, 148);
    ctx.lineTo(98, 148);
    ctx.lineTo(90, 82);
    ctx.lineTo(82, 148);
    ctx.lineTo(legOutL, 148);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = shadeOverlay(54, 34, 72, 114);
    ctx.fill();
    // Waistband
    ctx.fillStyle = trimC;
    ctx.fillRect(59, 32, 62, 11);
    if (pStyle === 'jeans') {
      // Jeans fly placket, copper rivet button & front curved scoop pockets
      ctx.strokeStyle = design.parts.stitching?.color || '#D97706';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(90, 43);
      ctx.lineTo(90, 68);
      ctx.arc(88, 68, 3, 0, Math.PI * 0.5);
      ctx.moveTo(60, 50);
      ctx.quadraticCurveTo(72, 50, 74, 43);
      ctx.moveTo(120, 50);
      ctx.quadraticCurveTo(108, 50, 106, 43);
      ctx.stroke();
      ctx.fillStyle = hwC;
      ctx.beginPath();
      ctx.arc(90, 38, 2.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (pStyle === 'joggers') {
      // Jogger drawstrings & ribbed ankle cuffs
      ctx.strokeStyle = '#E5E7EB';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(86, 42);
      ctx.lineTo(84, 58);
      ctx.moveTo(94, 42);
      ctx.lineTo(96, 58);
      ctx.stroke();
      ctx.fillStyle = trimC;
      ctx.fillRect(legOutL, 140, 82 - legOutL, 9);
      ctx.fillRect(98, 140, legOut - 98, 9);
    } else {
      // Cargo bellows pockets
      ctx.fillStyle = pocketC;
      ctx.fillRect(52, 78, 14, 24);
      ctx.fillRect(114, 78, 14, 24);
    }
    // Stripe detail
    if (design.tailoring.showStripes) {
      ctx.fillStyle = stripeC;
      ctx.fillRect(57, 44, 3, 102);
      ctx.fillRect(120, 44, 3, 102);
    }
  } else if (design.category === 'shorts') {
    ctx.fillStyle = bodyC;
    ctx.beginPath();
    ctx.moveTo(54, 46);
    ctx.lineTo(126, 46);
    ctx.lineTo(136, 128);
    ctx.lineTo(98, 128);
    ctx.lineTo(90, 96);
    ctx.lineTo(82, 128);
    ctx.lineTo(44, 128);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = shadeOverlay(44, 46, 92, 82);
    ctx.fill();
    ctx.fillStyle = trimC;
    ctx.fillRect(54, 44, 72, 14);
    if (design.tailoring.showStripes) {
      ctx.fillStyle = stripeC;
      ctx.fillRect(46, 120, 36, 4);
      ctx.fillRect(98, 120, 36, 4);
    }
    // Drawstrings
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(85, 56);
    ctx.lineTo(82, 78);
    ctx.moveTo(95, 56);
    ctx.lineTo(98, 78);
    ctx.stroke();
  } else if (design.category === 'shoes') {
    // High-top sneaker side profile
    ctx.fillStyle = bodyC;
    ctx.beginPath();
    ctx.moveTo(40, 124);
    ctx.lineTo(44, 62);
    ctx.lineTo(78, 56);
    ctx.lineTo(96, 86);
    ctx.quadraticCurveTo(136, 90, 144, 118);
    ctx.lineTo(144, 128);
    ctx.closePath();
    ctx.fill();
    // Accent collar & panel
    ctx.fillStyle = sleeveC;
    ctx.fillRect(44, 60, 34, 16);
    ctx.fillStyle = stripeC;
    ctx.beginPath();
    ctx.moveTo(64, 108);
    ctx.quadraticCurveTo(96, 110, 126, 96);
    ctx.lineTo(120, 109);
    ctx.quadraticCurveTo(92, 118, 60, 116);
    ctx.closePath();
    ctx.fill();
    // Rubber midsole
    ctx.fillStyle = trimC;
    ctx.beginPath();
    ctx.roundRect(38, 122, 108, 17, 6);
    ctx.fill();
    ctx.fillStyle = stripeC;
    ctx.fillRect(40, 134, 104, 5);
  } else if (design.category === 'hat') {
    if (design.tailoring.hatStyle === 'bucket') {
      ctx.fillStyle = bodyC;
      ctx.beginPath();
      ctx.moveTo(56, 96);
      ctx.lineTo(66, 56);
      ctx.lineTo(114, 56);
      ctx.lineTo(124, 96);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = trimC;
      ctx.fillRect(58, 88, 64, 8);
      ctx.fillStyle = sleeveC;
      ctx.beginPath();
      ctx.ellipse(90, 102, 54, 18, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (design.tailoring.hatStyle === 'beanie') {
      ctx.fillStyle = bodyC;
      ctx.beginPath();
      ctx.arc(90, 96, 38, Math.PI, 0);
      ctx.lineTo(128, 114);
      ctx.lineTo(52, 114);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 1.6;
      for (let rx = 60; rx <= 120; rx += 10) {
        ctx.beginPath();
        ctx.moveTo(rx, 64);
        ctx.lineTo(rx, 110);
        ctx.stroke();
      }
      ctx.fillStyle = trimC;
      ctx.beginPath();
      ctx.roundRect(48, 102, 84, 24, 9);
      ctx.fill();
      ctx.fillStyle = stripeC;
      ctx.fillRect(80, 108, 20, 10);
    } else {
      // Snapback cap
      ctx.fillStyle = bodyC;
      ctx.beginPath();
      ctx.arc(88, 98, 42, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      // Visor brim
      ctx.fillStyle = sleeveC;
      ctx.beginPath();
      ctx.moveTo(50, 98);
      ctx.quadraticCurveTo(106, 94, 146, 108);
      ctx.quadraticCurveTo(110, 118, 52, 106);
      ctx.closePath();
      ctx.fill();
      // Top button
      ctx.fillStyle = trimC;
      ctx.beginPath();
      ctx.arc(88, 55, 5, 0, Math.PI * 2);
      ctx.fill();
      // Front crown icon
      const tmp = document.createElement('canvas');
      tmp.width = 48;
      tmp.height = 48;
      const tc = tmp.getContext('2d');
      if (tc) {
        EMBLEM_MAP.crown.draw(tc, 48, '#FFFFFF');
        ctx.drawImage(tmp, 74, 66, 26, 26);
      }
    }
  } else if (design.category === 'gloves') {
    for (const ox of [-26, 26]) {
      ctx.save();
      ctx.translate(90 + ox, 92);
      ctx.fillStyle = bodyC;
      ctx.beginPath();
      ctx.roundRect(-18, -16, 36, 48, 8);
      ctx.fill();
      // Fingers
      for (let f = 0; f < 4; f++) {
        ctx.beginPath();
        ctx.roundRect(-17 + f * 9.2, -38, 7.6, 26, 4);
        ctx.fill();
      }
      // Knuckle guard
      ctx.fillStyle = trimC;
      ctx.beginPath();
      ctx.roundRect(-17, -14, 34, 9, 4);
      ctx.fill();
      // Wrist strap
      ctx.fillStyle = sleeveC;
      ctx.fillRect(-16, 24, 32, 10);
      ctx.restore();
    }
  } else {
    const sub = design.tailoring.accessorySubtype ?? 'bag';
    if (sub === 'glasses') {
      ctx.fillStyle = bodyC;
      ctx.beginPath();
      ctx.roundRect(30, 74, 120, 38, 12);
      ctx.fill();
      const lg = ctx.createLinearGradient(36, 78, 144, 108);
      lg.addColorStop(0, '#782BFF');
      lg.addColorStop(0.5, '#C084FC');
      lg.addColorStop(1, '#38BDF8');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.roundRect(36, 80, 108, 26, 8);
      ctx.fill();
    } else if (sub === 'chain') {
      ctx.strokeStyle = bodyC;
      ctx.lineWidth = 10;
      ctx.setLineDash([12, 5]);
      ctx.beginPath();
      ctx.arc(90, 82, 42, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = hoodC;
      ctx.beginPath();
      ctx.moveTo(90, 114);
      ctx.lineTo(104, 130);
      ctx.lineTo(90, 146);
      ctx.lineTo(76, 130);
      ctx.closePath();
      ctx.fill();
    } else if (sub === 'backpack') {
      ctx.fillStyle = bodyC;
      ctx.beginPath();
      ctx.roundRect(50, 44, 80, 100, 18);
      ctx.fill();
      ctx.fillStyle = pocketC;
      ctx.beginPath();
      ctx.roundRect(60, 92, 60, 42, 10);
      ctx.fill();
      ctx.fillStyle = trimC;
      ctx.fillRect(58, 76, 64, 5);
    } else {
      // Crossbody bag
      ctx.strokeStyle = sleeveC;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(46, 54);
      ctx.lineTo(136, 134);
      ctx.stroke();
      ctx.fillStyle = bodyC;
      ctx.beginPath();
      ctx.roundRect(52, 62, 76, 56, 12);
      ctx.fill();
      ctx.fillStyle = trimC;
      ctx.fillRect(58, 86, 64, 4);
      ctx.fillStyle = hwC;
      ctx.fillRect(84, 82, 12, 12);
    }
  }

  ctx.restore();
  const url = canvas.toDataURL('image/png');
  if (thumbCache.size > 100) {
    const first = thumbCache.keys().next().value;
    if (first) thumbCache.delete(first);
  }
  thumbCache.set(key, url);
  return url;
}
