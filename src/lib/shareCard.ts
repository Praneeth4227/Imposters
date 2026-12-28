import { colorOf } from '../../shared/cosmetics';
import { getStage } from './stage';
import { toast } from './store';

export interface ShareCardInput {
  caught: boolean;
  headline: string;
  subline: string;
  mode: 'Online' | 'Offline';
  category?: string | null;
  topPlayers: { name: string; color: string; score: number }[];
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function drawSparkle(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.quadraticCurveTo(cx, cy, cx + r, cy);
  ctx.quadraticCurveTo(cx, cy, cx, cy + r);
  ctx.quadraticCurveTo(cx, cy, cx - r, cy);
  ctx.quadraticCurveTo(cx, cy, cx, cy - r);
  ctx.fill();
  ctx.restore();
}

function drawConfetti(ctx: CanvasRenderingContext2D, W: number, H: number) {
  const pieces: [number, number, number, number, number, string][] = [
    [92, 265, 18, 9, 0.4, '#ffd23f'],
    [186, 330, 14, 8, -0.6, '#ff5a9e'],
    [972, 285, 18, 9, -0.45, '#3ef0a0'],
    [894, 360, 14, 8, 0.55, '#38b6ff'],
    [72, 540, 16, 8, 0.8, '#ff8c42'],
    [1005, 560, 16, 8, -0.7, '#ffd23f'],
    [125, 730, 14, 8, -0.35, '#ff5a9e'],
    [955, 720, 15, 8, 0.4, '#3ef0a0'],
  ];
  for (const [x, y, w, h, rot, col] of pieces) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = col;
    roundRect(ctx, -w / 2, -h / 2, w, h, 3);
    ctx.fill();
    ctx.restore();
  }
}

function drawMiniGuy(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale: number, hex: string) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  const INK = '#2b1b4e';

  ctx.fillStyle = hex;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.roundRect(-20, -24, 40, 48, [20, 20, 16, 16]);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#fff7e8';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.ellipse(0, -3, 13, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(-4.5, -4, 2.3, 0, Math.PI * 2);
  ctx.arc(4.5, -4, 2.3, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, -1, 4.5, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  ctx.restore();
}

function drawStageCover(
  ctx: CanvasRenderingContext2D,
  snap: HTMLCanvasElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  focusY = 0.44,
) {
  const sw = snap.width;
  const sh = snap.height;
  const srcAspect = sw / sh;
  const dstAspect = dw / dh;
  let sx = 0;
  let sy = 0;
  let cw = sw;
  let ch = sh;
  if (srcAspect > dstAspect) {
    cw = sh * dstAspect;
    sx = (sw - cw) * 0.5;
  } else {
    ch = sw / dstAspect;
    sy = Math.max(0, Math.min(sh - ch, (sh - ch) * focusY));
  }
  ctx.drawImage(snap, sx, sy, cw, ch, dx, dy, dw, dh);
}

async function renderCardBlob(input: ShareCardInput): Promise<Blob | null> {
  // Capture the live 3D WebGL stage synchronously before any async font wait
  const stageSnap = getStage()?.captureSnapshot() ?? null;
  try { await document.fonts?.ready; } catch { /* ignore */ }

  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const INK = '#2b1b4e';
  const DISPLAY = "'Titan One', 'Arial Rounded MT Bold', system-ui, sans-serif";
  const BODY = "'Nunito Variable', 'Nunito', system-ui, sans-serif";

  // 1. Base deep-violet poster backdrop
  const baseBg = ctx.createLinearGradient(0, 0, 0, H);
  baseBg.addColorStop(0, '#3a8cff');
  baseBg.addColorStop(0.55, '#47257e');
  baseBg.addColorStop(1, '#261447');
  ctx.fillStyle = baseBg;
  ctx.fillRect(0, 0, W, H);

  // 2. Live 3D Stage Snapshot hero (upper 70% of poster) or fallback rainbow sky
  const stageH = 920;
  if (stageSnap) {
    drawStageCover(ctx, stageSnap, 0, 0, W, stageH, 0.42);
  } else {
    const sky = ctx.createLinearGradient(0, 0, 0, stageH);
    sky.addColorStop(0, '#4ca8ff');
    sky.addColorStop(0.65, '#b6e4ff');
    sky.addColorStop(1, '#ffcce8');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, stageH);
    const rainbow = ['#ff5a9e', '#ffb347', '#ffd23f', '#3ddc97', '#38b6ff'];
    rainbow.forEach((col, idx) => {
      ctx.beginPath();
      ctx.arc(W / 2, 540, 440 - idx * 24, Math.PI, 0);
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.28;
      ctx.lineWidth = 22;
      ctx.stroke();
    });
    ctx.globalAlpha = 1;
  }

  // Top contrast scrim for poster typography
  const topScrim = ctx.createLinearGradient(0, 0, 0, 290);
  topScrim.addColorStop(0, 'rgba(26, 12, 54, 0.72)');
  topScrim.addColorStop(0.65, 'rgba(26, 12, 54, 0.34)');
  topScrim.addColorStop(1, 'rgba(26, 12, 54, 0)');
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, 0, W, 290);

  // Bottom blend scrim melting the 3D stage into the poster base
  const bottomScrim = ctx.createLinearGradient(0, 680, 0, stageH);
  bottomScrim.addColorStop(0, 'rgba(38, 20, 71, 0)');
  bottomScrim.addColorStop(1, '#2b1b4e');
  ctx.fillStyle = bottomScrim;
  ctx.fillRect(0, 680, W, stageH - 680);

  // 3. Sparkles & confetti accents
  drawConfetti(ctx, W, H);
  drawSparkle(ctx, 98, 175, 22, '#ffd23f');
  drawSparkle(ctx, 982, 165, 24, '#ffffff');
  drawSparkle(ctx, 88, 665, 16, '#ffffff');
  drawSparkle(ctx, 992, 650, 18, '#ffd23f');

  // 4. Top Bar: Brand pill (left) + Mode/Category pill (right)
  ctx.save();
  ctx.fillStyle = 'rgba(255, 253, 248, 0.96)';
  roundRect(ctx, 56, 42, 340, 58, 29);
  ctx.fill();
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = INK;
  ctx.stroke();
  drawMiniGuy(ctx, 96, 71, 0.62, '#ff4f9a');
  ctx.fillStyle = INK;
  ctx.font = `900 25px ${DISPLAY}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('IMPOSTER GUYS', 128, 73);
  ctx.restore();

  const pillText = input.category ? `${input.mode.toUpperCase()} · ${input.category.toUpperCase()}` : input.mode.toUpperCase();
  ctx.font = `900 22px ${BODY}`;
  const pillW = Math.min(440, ctx.measureText(pillText).width + 52);
  const pillX = W - 56 - pillW;
  ctx.fillStyle = '#ffd23f';
  roundRect(ctx, pillX, 44, pillW, 54, 27);
  ctx.fill();
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(pillText, pillX + pillW / 2, 72);

  // 5. Bold 3D-extruded Poster Headline + Subline
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.font = `900 78px ${DISPLAY}`;
  // Hard 3D shadow
  ctx.lineWidth = 18;
  ctx.strokeStyle = INK;
  ctx.strokeText(input.headline, W / 2, 168, W - 96);
  ctx.fillStyle = INK;
  ctx.fillText(input.headline, W / 2, 168, W - 96);
  // Crisp outline + vibrant fill
  ctx.lineWidth = 15;
  ctx.strokeStyle = INK;
  ctx.strokeText(input.headline, W / 2, 158, W - 96);
  ctx.fillStyle = input.caught ? '#3ef0a0' : '#ff5a9e';
  ctx.fillText(input.headline, W / 2, 158, W - 96);

  // Subline pill
  ctx.font = `800 28px ${BODY}`;
  const subW = Math.min(W - 120, ctx.measureText(input.subline).width + 64);
  ctx.fillStyle = 'rgba(43, 27, 78, 0.86)';
  roundRect(ctx, W / 2 - subW / 2, 214, subW, 48, 24);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(input.subline, W / 2, 239, W - 150);

  // 6. Scoreboard Card docked at bottom over stage fade
  const cardX = 56;
  const cardY = 772;
  const cardW = W - 112;
  const rows = input.topPlayers.slice(0, 4);
  const extraCount = Math.max(0, input.topPlayers.length - rows.length);
  const cardH = 446;

  // Card hard 3D shadow
  ctx.fillStyle = '#170c2e';
  roundRect(ctx, cardX, cardY + 12, cardW, cardH, 40);
  ctx.fill();

  const cardGrad = ctx.createLinearGradient(0, cardY, 0, cardY + cardH);
  cardGrad.addColorStop(0, '#fffdf9');
  cardGrad.addColorStop(1, '#fff4e3');
  ctx.fillStyle = cardGrad;
  roundRect(ctx, cardX, cardY, cardW, cardH, 40);
  ctx.fill();
  ctx.lineWidth = 6.5;
  ctx.strokeStyle = INK;
  ctx.stroke();

  const rowX = cardX + 28;
  const rowW = cardW - 56;
  const rowH = extraCount > 0 ? 84 : 92;
  const gap = 12;
  const startY = cardY + 26;
  const rankColors = ['#ffd23f', '#dfe6f2', '#ffb37a', '#e9e1fb'];

  rows.forEach((p, i) => {
    const ry = startY + i * (rowH + gap);

    ctx.fillStyle = INK;
    roundRect(ctx, rowX, ry + 4, rowW, rowH, 24);
    ctx.fill();

    ctx.fillStyle = i === 0 ? '#fff3bf' : '#ffffff';
    roundRect(ctx, rowX, ry, rowW, rowH, 24);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = INK;
    ctx.stroke();

    // Rank circle
    ctx.fillStyle = rankColors[i] ?? '#e9e1fb';
    ctx.beginPath();
    ctx.arc(rowX + 44, ry + rowH / 2, 23, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.font = `900 24px ${DISPLAY}`;
    ctx.textAlign = 'center';
    ctx.fillText(i === 0 ? '👑' : String(i + 1), rowX + 44, ry + rowH / 2 + 2);

    // Mini 2D Guy avatar
    drawMiniGuy(ctx, rowX + 104, ry + rowH / 2, 0.72, colorOf(p.color).hex);

    // Player name
    ctx.textAlign = 'left';
    ctx.fillStyle = INK;
    ctx.font = `900 32px ${BODY}`;
    ctx.fillText(p.name, rowX + 144, ry + rowH / 2 + 2, rowW - 290);

    // Score
    ctx.textAlign = 'right';
    ctx.font = `900 34px ${DISPLAY}`;
    ctx.fillStyle = i === 0 ? '#d92a78' : INK;
    ctx.fillText(`${p.score} pts`, rowX + rowW - 24, ry + rowH / 2 + 2);
  });

  if (extraCount > 0) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#6f5c9c';
    ctx.font = `800 22px ${BODY}`;
    ctx.fillText(`+ ${extraCount} more player${extraCount === 1 ? '' : 's'}`, W / 2, cardY + cardH - 22);
  }

  // 7. Glossy 3D Footer CTA pill
  const ctaW = 680;
  const ctaH = 74;
  const ctaX = W / 2 - ctaW / 2;
  const ctaY = 1244;
  ctx.fillStyle = '#120826';
  roundRect(ctx, ctaX, ctaY + 8, ctaW, ctaH, 37);
  ctx.fill();
  ctx.fillStyle = '#3ef0a0';
  roundRect(ctx, ctaX, ctaY, ctaW, ctaH, 37);
  ctx.fill();
  ctx.lineWidth = 5.5;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.font = `900 31px ${DISPLAY}`;
  ctx.fillText('PLAY FREE · IMPOSTERGUYS.COM', W / 2, ctaY + ctaH / 2 + 2);

  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'));
}

export async function shareResultCard(input: ShareCardInput): Promise<void> {
  const blob = await renderCardBlob(input);
  const shareText = `${input.headline} — ${input.subline} Play free at ${location.origin}/`;
  if (!blob) {
    try { await navigator.clipboard.writeText(shareText); toast('Result copied!', 'good'); } catch { /* ignore */ }
    return;
  }

  const file = new File([blob], 'imposter-guys-result.png', { type: 'image/png' });
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: 'IMPOSTER GUYS', text: shareText });
      return;
    }
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') return;
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'imposter-guys-result.png';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast('Result photo saved! Ready to post.', 'good');
}
