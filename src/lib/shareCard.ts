import { colorOf } from '../../shared/cosmetics';
import { toast } from './store';

export interface ShareCardInput {
  caught: boolean;
  headline: string;
  subline: string;
  mode: 'Online' | 'Pass & Play';
  category?: string | null;
  topPlayers: { name: string; color: string; score: number }[];
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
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

  // 1. Bright sky-to-candy gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#59b2ff');
  bg.addColorStop(0.45, '#b6e4ff');
  bg.addColorStop(1, '#ffd0ea');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Soft clouds
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  for (const [cx, cy, r] of [
    [135, 135, 92], [220, 155, 68], [910, 180, 104], [990, 205, 70],
    [115, 1185, 115], [965, 1155, 95],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2. Brand Header
  ctx.save();
  ctx.translate(W / 2, 148);
  ctx.rotate(-0.04);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';

  ctx.font = `900 64px ${DISPLAY}`;
  ctx.lineWidth = 14;
  ctx.strokeStyle = INK;
  ctx.strokeText('IMPOSTER', 0, -40);
  ctx.fillStyle = '#ffffff';
  ctx.fillText('IMPOSTER', 0, -40);

  ctx.font = `900 88px ${DISPLAY}`;
  ctx.lineWidth = 17;
  ctx.strokeStyle = INK;
  ctx.strokeText('GUYS', 0, 42);
  ctx.fillStyle = '#ffd23f';
  ctx.fillText('GUYS', 0, 42);
  ctx.restore();

  // 3. Main Cream Card with hard cartoon shadow
  const cardX = 72;
  const cardY = 276;
  const cardW = W - 144;
  const cardH = 912;

  ctx.fillStyle = INK;
  roundRect(ctx, cardX, cardY + 14, cardW, cardH, 48);
  ctx.fill();

  ctx.fillStyle = '#fffcf5';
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
  const pillY = cardY + 46;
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
  ctx.strokeText(input.headline, W / 2, cardY + 170, cardW - 76);
  ctx.fillStyle = input.caught ? '#2ed68e' : '#ff4f9a';
  ctx.fillText(input.headline, W / 2, cardY + 170, cardW - 76);

  // Subline
  ctx.font = `800 32px ${BODY}`;
  ctx.fillStyle = '#5b4a86';
  ctx.fillText(input.subline, W / 2, cardY + 236, cardW - 80);

  // Standings rows (tie-aware ranks, clean color dots, no characters)
  const rows = input.topPlayers.slice(0, 4);
  const extraCount = Math.max(0, input.topPlayers.length - rows.length);
  const rowX = cardX + 44;
  const rowW = cardW - 88;
  const rowH = extraCount > 0 ? 112 : 122;
  const startY = cardY + 300;
  const rankColors = ['#ffd23f', '#dfe6f2', '#ffb37a', '#e9e1fb'];

  rows.forEach((p, i) => {
    const ry = startY + i * (rowH + 18);
    const rank = input.topPlayers.findIndex((other) => other.score === p.score) + 1;

    ctx.fillStyle = '#ffffff';
    roundRect(ctx, rowX, ry, rowW, rowH, 28);
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = INK;
    ctx.stroke();

    // Rank badge
    ctx.fillStyle = rankColors[rank - 1] ?? '#e9e1fb';
    ctx.beginPath();
    ctx.arc(rowX + 54, ry + rowH / 2, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.font = `900 28px ${DISPLAY}`;
    ctx.textAlign = 'center';
    ctx.fillText(String(rank), rowX + 54, ry + rowH / 2 + 2);

    // Player color dot
    ctx.fillStyle = colorOf(p.color).hex;
    ctx.beginPath();
    ctx.arc(rowX + 114, ry + rowH / 2, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.stroke();

    // Player name
    ctx.textAlign = 'left';
    ctx.fillStyle = INK;
    ctx.font = `900 35px ${BODY}`;
    ctx.fillText(p.name, rowX + 158, ry + rowH / 2 + 2, rowW - 315);

    // Score
    ctx.textAlign = 'right';
    ctx.font = `900 38px ${DISPLAY}`;
    ctx.fillText(`${p.score} pts`, rowX + rowW - 30, ry + rowH / 2 + 2);
  });

  if (extraCount > 0) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#6f5c9c';
    ctx.font = `800 24px ${BODY}`;
    ctx.fillText(`+ ${extraCount} more player${extraCount === 1 ? '' : 's'}`, W / 2, cardY + cardH - 34);
  }

  // 4. Footer CTA pill
  const ctaW = 640;
  const ctaH = 74;
  const ctaX = W / 2 - ctaW / 2;
  const ctaY = 1230;
  ctx.fillStyle = '#3ddc97';
  roundRect(ctx, ctaX, ctaY, ctaW, ctaH, 37);
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.font = `900 30px ${DISPLAY}`;
  ctx.fillText('PLAY FREE · IMPOSTERGUYS.COM', W / 2, ctaY + ctaH / 2 + 2);

  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'));
}

export async function shareResultCard(input: ShareCardInput): Promise<void> {
  const blob = await renderCardBlob(input);
  const gameUrl = `${location.origin}/`;
  const shareText = `Can you spot the imposter? 🕵️‍♂️ ${input.headline}\nPlay free: ${gameUrl}`;

  if (!blob) {
    try { await navigator.clipboard.writeText(shareText); toast('Result copied!', 'good'); } catch { /* ignore */ }
    return;
  }

  const isMobile = matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const file = new File([blob], 'imposter-guys-result.png', { type: 'image/png' });
  try {
    if (isMobile && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Imposter Guys', text: shareText });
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
  try { await navigator.clipboard.writeText(shareText); } catch { /* ignore */ }
  toast('Result photo saved & message copied!', 'good');
}
