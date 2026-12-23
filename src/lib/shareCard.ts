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

  // Sky-to-pink background gradient
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#58b4ff');
  bg.addColorStop(0.55, '#bfe6ff');
  bg.addColorStop(1, '#ffd6ec');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Soft decorative clouds
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  for (const [cx, cy, r] of [[160, 150, 95], [240, 165, 70], [880, 210, 110], [950, 235, 75], [140, 1180, 120], [930, 1140, 90]]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Brand header
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.font = `900 72px ${DISPLAY}`;
  ctx.lineWidth = 16;
  ctx.strokeStyle = INK;
  ctx.strokeText('IMPOSTER', W / 2, 115);
  ctx.fillStyle = '#ffffff';
  ctx.fillText('IMPOSTER', W / 2, 115);

  ctx.font = `900 94px ${DISPLAY}`;
  ctx.lineWidth = 18;
  ctx.strokeText('GUYS', W / 2, 200);
  ctx.fillStyle = '#ffd23f';
  ctx.fillText('GUYS', W / 2, 200);

  // Main card with hard drop shadow
  const cardX = 76;
  const cardY = 275;
  const cardW = W - 152;
  const cardH = 910;

  ctx.fillStyle = INK;
  roundRect(ctx, cardX, cardY + 14, cardW, cardH, 46);
  ctx.fill();

  ctx.fillStyle = '#fff9ee';
  roundRect(ctx, cardX, cardY, cardW, cardH, 46);
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // Mode + Category pill
  const pillText = input.category ? `${input.mode.toUpperCase()} · ${input.category.toUpperCase()}` : input.mode.toUpperCase();
  ctx.font = `900 28px ${BODY}`;
  const pillW = Math.min(cardW - 80, ctx.measureText(pillText).width + 64);
  const pillX = W / 2 - pillW / 2;
  const pillY = cardY + 48;
  ctx.fillStyle = '#ffd23f';
  roundRect(ctx, pillX, pillY, pillW, 54, 27);
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.fillText(pillText, W / 2, pillY + 28);

  // Outcome headline
  ctx.font = `900 68px ${DISPLAY}`;
  ctx.lineWidth = 12;
  ctx.strokeStyle = INK;
  ctx.strokeText(input.headline, W / 2, cardY + 175, cardW - 72);
  ctx.fillStyle = input.caught ? '#1fae6f' : '#ff4f9a';
  ctx.fillText(input.headline, W / 2, cardY + 175, cardW - 72);

  // Subline
  ctx.font = `800 34px ${BODY}`;
  ctx.fillStyle = '#5b4a86';
  ctx.fillText(input.subline, W / 2, cardY + 245, cardW - 80);

  // Standings rows
  const rows = input.topPlayers.slice(0, 4);
  const rowX = cardX + 46;
  const rowW = cardW - 92;
  const rowH = 112;
  const startY = cardY + 310;
  const rankColors = ['#ffd23f', '#dfe6f2', '#ffb37a', '#e9e1fb'];

  rows.forEach((p, i) => {
    const ry = startY + i * (rowH + 18);
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, rowX, ry, rowW, rowH, 28);
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = INK;
    ctx.stroke();

    // Rank circle
    ctx.fillStyle = rankColors[i] ?? '#e9e1fb';
    ctx.beginPath();
    ctx.arc(rowX + 54, ry + rowH / 2, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.font = `900 30px ${DISPLAY}`;
    ctx.fillText(String(i + 1), rowX + 54, ry + rowH / 2 + 2);

    // Guy color dot
    ctx.fillStyle = colorOf(p.color).hex;
    ctx.beginPath();
    ctx.arc(rowX + 122, ry + rowH / 2, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.stroke();

    // Player name
    ctx.textAlign = 'left';
    ctx.fillStyle = INK;
    ctx.font = `900 36px ${BODY}`;
    ctx.fillText(p.name, rowX + 166, ry + rowH / 2 + 2, rowW - 310);

    // Score
    ctx.textAlign = 'right';
    ctx.font = `900 40px ${DISPLAY}`;
    ctx.fillText(`${p.score} pts`, rowX + rowW - 32, ry + rowH / 2 + 2);
    ctx.textAlign = 'center';
  });

  // Footer CTA pill
  const ctaW = 640;
  const ctaH = 74;
  const ctaX = W / 2 - ctaW / 2;
  const ctaY = 1226;
  ctx.fillStyle = INK;
  roundRect(ctx, ctaX, ctaY + 6, ctaW, ctaH, 37);
  ctx.fill();
  ctx.fillStyle = '#3ddc97';
  roundRect(ctx, ctaX, ctaY, ctaW, ctaH, 37);
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = INK;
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

  // Desktop / fallback: download the PNG card so the user can post it anywhere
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
