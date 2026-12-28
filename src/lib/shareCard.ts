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

function drawGlowOrb(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string) {
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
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

  const DISPLAY = "'Titan One', 'Nunito Variable', 'Nunito', system-ui, sans-serif";
  const BODY = "'Nunito Variable', 'Nunito', -apple-system, BlinkMacSystemFont, system-ui, sans-serif";
  const accent = input.caught ? '#4ef2a8' : '#ff5c93';
  const accentSoft = input.caught ? 'rgba(78, 242, 168, 0.20)' : 'rgba(255, 92, 147, 0.22)';

  // 1. Deep midnight-indigo editorial background
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#120b24');
  bg.addColorStop(0.5, '#1b1138');
  bg.addColorStop(1, '#26144a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle ambient glow orbs
  drawGlowOrb(ctx, 180, 140, 420, accentSoft);
  drawGlowOrb(ctx, 920, 440, 460, 'rgba(255, 212, 71, 0.16)');
  drawGlowOrb(ctx, 220, 1120, 440, 'rgba(92, 140, 255, 0.16)');

  // Subtle decorative rings
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(W - 80, 120, 260, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(W - 80, 120, 360, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // 2. Top metadata bar
  const padX = 72;
  ctx.textBaseline = 'middle';

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = `400 30px ${DISPLAY}`;
  ctx.fillText('IMPOSTER GUYS', padX, 82);

  const pillText = input.category ? `${input.mode.toUpperCase()}  ·  ${input.category.toUpperCase()}` : input.mode.toUpperCase();
  ctx.font = `800 22px ${BODY}`;
  const pillW = Math.min(460, ctx.measureText(pillText).width + 48);
  const pillX = W - padX - pillW;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
  roundRect(ctx, pillX, 56, pillW, 50, 25);
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.stroke();
  ctx.fillStyle = '#e7e0ff';
  ctx.textAlign = 'center';
  ctx.fillText(pillText, pillX + pillW / 2, 82);

  // Subtle divider
  ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.fillRect(padX, 134, W - padX * 2, 2);

  // 3. Crisp Outcome Headline & Subline
  ctx.textAlign = 'left';
  ctx.font = `400 66px ${DISPLAY}`;
  ctx.fillStyle = accent;
  ctx.fillText(input.headline, padX, 206, W - padX * 2);

  ctx.font = `700 30px ${BODY}`;
  ctx.fillStyle = '#cfc6ea';
  ctx.fillText(input.subline, padX, 266, W - padX * 2);

  // 4. Ranked Standings (tie-aware ranks, numbers-first aesthetic)
  const players = input.topPlayers;
  const maxShown = 6;
  const shown = players.slice(0, maxShown);
  const extraCount = Math.max(0, players.length - shown.length);

  // Compute tie-aware rank for each player
  const rankOf = (idx: number) => players.findIndex((p) => p.score === players[idx].score) + 1;

  const leader = shown[0];
  let nextY = 328;

  if (leader) {
    // Hero #1 Winner Card
    const heroH = 196;
    const heroW = W - padX * 2;
    const heroGrad = ctx.createLinearGradient(padX, nextY, padX + heroW, nextY + heroH);
    heroGrad.addColorStop(0, 'rgba(255, 212, 71, 0.20)');
    heroGrad.addColorStop(1, 'rgba(255, 168, 76, 0.10)');
    ctx.fillStyle = heroGrad;
    roundRect(ctx, padX, nextY, heroW, heroH, 32);
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(255, 212, 71, 0.65)';
    ctx.stroke();

    // Giant #1 rank number
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd447';
    ctx.font = `800 22px ${BODY}`;
    ctx.fillText('WINNER', padX + 36, nextY + 46);
    ctx.font = `400 72px ${DISPLAY}`;
    ctx.fillText('#1', padX + 34, nextY + 120);

    // Color accent bar
    ctx.fillStyle = colorOf(leader.color).hex;
    roundRect(ctx, padX + 168, nextY + 44, 10, heroH - 88, 5);
    ctx.fill();

    // Winner Name
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 44px ${BODY}`;
    ctx.fillText(leader.name, padX + 202, nextY + heroH / 2 + 2, heroW - 430);

    // Giant Score Number on right
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffd447';
    ctx.font = `400 76px ${DISPLAY}`;
    ctx.fillText(String(leader.score), padX + heroW - 36, nextY + 86);
    ctx.fillStyle = '#ffe999';
    ctx.font = `800 22px ${BODY}`;
    ctx.fillText(leader.score === 1 ? 'POINT' : 'POINTS', padX + heroW - 38, nextY + 146);

    nextY += heroH + 24;
  }

  // Remaining Rows (#2 - #6)
  const rest = shown.slice(1);
  const rowW = W - padX * 2;
  const rowH = 104;
  const rowGap = 16;

  rest.forEach((p, i) => {
    const idx = i + 1;
    const rank = rankOf(idx);
    const ry = nextY + i * (rowH + rowGap);

    // Glass row
    ctx.fillStyle = 'rgba(255, 255, 255, 0.065)';
    roundRect(ctx, padX, ry, rowW, rowH, 24);
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.13)';
    ctx.stroke();

    // Bold Rank Number
    ctx.textAlign = 'center';
    ctx.fillStyle = rank === 1 ? '#ffd447' : '#a99bd1';
    ctx.font = `800 32px ${BODY}`;
    ctx.fillText(`#${rank}`, padX + 54, ry + rowH / 2 + 1);

    // Player Color Dot
    ctx.fillStyle = colorOf(p.color).hex;
    ctx.beginPath();
    ctx.arc(padX + 118, ry + rowH / 2, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.stroke();

    // Player Name
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 34px ${BODY}`;
    ctx.fillText(p.name, padX + 154, ry + rowH / 2 + 1, rowW - 350);

    // Score Pill
    const scoreStr = `${p.score} pts`;
    ctx.font = `800 30px ${BODY}`;
    const sW = Math.max(126, ctx.measureText(scoreStr).width + 40);
    const sX = padX + rowW - 24 - sW;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.11)';
    roundRect(ctx, sX, ry + 21, sW, rowH - 42, 18);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.fillText(scoreStr, sX + sW / 2, ry + rowH / 2 + 1);
  });

  if (extraCount > 0) {
    const moreY = nextY + rest.length * (rowH + rowGap) + 22;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#a99bd1';
    ctx.font = `700 24px ${BODY}`;
    ctx.fillText(`+ ${extraCount} more player${extraCount === 1 ? '' : 's'}`, W / 2, moreY);
  }

  // 5. Sleek Footer CTA
  const ctaW = 620;
  const ctaH = 72;
  const ctaX = W / 2 - ctaW / 2;
  const ctaY = 1228;
  ctx.fillStyle = accent;
  roundRect(ctx, ctaX, ctaY, ctaW, ctaH, 36);
  ctx.fill();
  ctx.fillStyle = '#120b24';
  ctx.textAlign = 'center';
  ctx.font = `800 28px ${BODY}`;
  ctx.fillText('PLAY FREE  ·  IMPOSTERGUYS.COM', W / 2, ctaY + ctaH / 2 + 1);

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
