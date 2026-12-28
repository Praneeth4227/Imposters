import { colorOf } from '../../shared/cosmetics';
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

function drawMiniGuy(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale: number, hex: string) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  const INK = '#2b1b4e';

  // Body
  ctx.fillStyle = hex;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.roundRect(-20, -24, 40, 48, [20, 20, 16, 16]);
  ctx.fill();
  ctx.stroke();

  // Visor face
  ctx.fillStyle = '#fff7e8';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.ellipse(0, -3, 13, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Eyes + smile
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

async function renderCardBlob(input: ShareCardInput): Promise<Blob | null> {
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

  // 1. Vibrant sky-to-candy gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#4ca8ff');
  bg.addColorStop(0.45, '#b6e4ff');
  bg.addColorStop(1, '#ffcce8');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // 2. Subtle rainbow arc behind header
  const rainbow = ['#ff5a9e', '#ffb347', '#ffd23f', '#3ddc97', '#38b6ff'];
  rainbow.forEach((col, idx) => {
    ctx.beginPath();
    ctx.arc(W / 2, 340, 440 - idx * 24, Math.PI, 0);
    ctx.strokeStyle = col;
    ctx.globalAlpha = 0.24;
    ctx.lineWidth = 22;
    ctx.stroke();
  });
  ctx.globalAlpha = 1;

  // 3. Soft clouds + sparkles
  ctx.fillStyle = 'rgba(255, 255, 255, 0.58)';
  for (const [cx, cy, r] of [
    [130, 140, 92], [220, 160, 68], [910, 175, 104], [995, 200, 72],
    [115, 1185, 115], [965, 1155, 95],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  drawSparkle(ctx, 175, 265, 20, '#ffd23f');
  drawSparkle(ctx, 905, 245, 24, '#ffffff');
  drawSparkle(ctx, 110, 890, 18, '#ffffff');
  drawSparkle(ctx, 965, 940, 20, '#ffd23f');

  // 4. Brand Header with Bean-O mascot
  ctx.save();
  ctx.translate(W / 2, 138);
  ctx.rotate(-0.045);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';

  // "IMP [guy] STER"
  ctx.font = `900 66px ${DISPLAY}`;
  ctx.lineWidth = 15;
  ctx.strokeStyle = INK;
  ctx.strokeText('IMP   STER', 0, -34);
  ctx.fillStyle = '#ffffff';
  ctx.fillText('IMP   STER', 0, -34);
  drawMiniGuy(ctx, -20, -37, 0.92, '#ff4f9a');

  // "GUYS"
  ctx.font = `900 94px ${DISPLAY}`;
  ctx.lineWidth = 18;
  ctx.strokeStyle = INK;
  ctx.strokeText('GUYS', 0, 50);
  ctx.fillStyle = '#ffd23f';
  ctx.fillText('GUYS', 0, 50);
  ctx.restore();

  // 5. Main Cream Card with hard cartoon shadow + inner sheen
  const cardX = 72;
  const cardY = 262;
  const cardW = W - 144;
  const cardH = 930;

  ctx.fillStyle = INK;
  roundRect(ctx, cardX, cardY + 16, cardW, cardH, 48);
  ctx.fill();

  const cardGrad = ctx.createLinearGradient(0, cardY, 0, cardY + cardH);
  cardGrad.addColorStop(0, '#fffdf7');
  cardGrad.addColorStop(1, '#fff5e4');
  ctx.fillStyle = cardGrad;
  roundRect(ctx, cardX, cardY, cardW, cardH, 48);
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // Mode + Category pill
  const pillText = input.category ? `${input.mode.toUpperCase()} · ${input.category.toUpperCase()}` : input.mode.toUpperCase();
  ctx.font = `900 26px ${BODY}`;
  const pillW = Math.min(cardW - 80, ctx.measureText(pillText).width + 64);
  const pillX = W / 2 - pillW / 2;
  const pillY = cardY + 42;
  ctx.fillStyle = '#ffd23f';
  roundRect(ctx, pillX, pillY, pillW, 50, 25);
  ctx.fill();
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(pillText, W / 2, pillY + 26);

  // Outcome headline
  ctx.font = `900 66px ${DISPLAY}`;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 13;
  ctx.strokeStyle = INK;
  ctx.strokeText(input.headline, W / 2, cardY + 164, cardW - 76);
  ctx.fillStyle = input.caught ? '#2ed68e' : '#ff4f9a';
  ctx.fillText(input.headline, W / 2, cardY + 164, cardW - 76);

  // Subline
  ctx.font = `800 32px ${BODY}`;
  ctx.fillStyle = '#5b4a86';
  ctx.fillText(input.subline, W / 2, cardY + 230, cardW - 80);

  // Divider label
  ctx.font = `900 22px ${BODY}`;
  ctx.fillStyle = '#8e7cb8';
  ctx.fillText('STANDINGS', W / 2, cardY + 286);

  // Standings rows with cute mini-Guy avatars
  const rows = input.topPlayers.slice(0, 4);
  const rowX = cardX + 44;
  const rowW = cardW - 88;
  const rowH = 118;
  const startY = cardY + 322;
  const rankColors = ['#ffd23f', '#dfe6f2', '#ffb37a', '#e9e1fb'];

  rows.forEach((p, i) => {
    const ry = startY + i * (rowH + 18);

    // Row shadow
    ctx.fillStyle = INK;
    roundRect(ctx, rowX, ry + 6, rowW, rowH, 30);
    ctx.fill();

    // Row background (highlight #1 in warm gold)
    ctx.fillStyle = i === 0 ? '#fff6d1' : '#ffffff';
    roundRect(ctx, rowX, ry, rowW, rowH, 30);
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = INK;
    ctx.stroke();

    // Rank badge
    ctx.fillStyle = rankColors[i] ?? '#e9e1fb';
    ctx.beginPath();
    ctx.arc(rowX + 54, ry + rowH / 2, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.font = `900 28px ${DISPLAY}`;
    ctx.textAlign = 'center';
    ctx.fillText(i === 0 ? '👑' : String(i + 1), rowX + 54, ry + rowH / 2 + 2);

    // Mini 2D Guy avatar
    drawMiniGuy(ctx, rowX + 126, ry + rowH / 2, 0.88, colorOf(p.color).hex);

    // Player name
    ctx.textAlign = 'left';
    ctx.fillStyle = INK;
    ctx.font = `900 35px ${BODY}`;
    ctx.fillText(p.name, rowX + 174, ry + rowH / 2 + 2, rowW - 330);

    // Score pill
    ctx.textAlign = 'right';
    ctx.font = `900 38px ${DISPLAY}`;
    ctx.fillStyle = i === 0 ? '#d92a78' : INK;
    ctx.fillText(`${p.score} pts`, rowX + rowW - 30, ry + rowH / 2 + 2);
  });

  // 6. Glossy 3D Footer CTA pill
  const ctaW = 670;
  const ctaH = 76;
  const ctaX = W / 2 - ctaW / 2;
  const ctaY = 1230;
  ctx.fillStyle = INK;
  roundRect(ctx, ctaX, ctaY + 8, ctaW, ctaH, 38);
  ctx.fill();
  ctx.fillStyle = '#3ddc97';
  roundRect(ctx, ctaX, ctaY, ctaW, ctaH, 38);
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.font = `900 32px ${DISPLAY}`;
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
