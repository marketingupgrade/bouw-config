// A drawn living room so the lamp page works before anyone uploads a photo.
// Its eye level (horizon) sits at 45% from the top, which matches SAMPLE_VIEW.

type Ctx = CanvasRenderingContext2D;

function radial(c: Ctx, x: number, y: number, r: number, sy: number, stops: [number, string][]) {
  c.save();
  c.translate(x, y);
  c.scale(1, sy);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
  for (const [o, col] of stops) g.addColorStop(o, col);
  c.fillStyle = g;
  c.fillRect(-r, -r, r * 2, r * 2);
  c.restore();
}

function rr(c: Ctx, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}

export function makeSampleRoom(): HTMLCanvasElement {
  const w = 1600;
  const h = 1050;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d")!;
  const floorY = h * 0.7;

  // wall
  let g = x.createLinearGradient(0, 0, 0, floorY);
  g.addColorStop(0, "#c4c9bf");
  g.addColorStop(1, "#aeb3a8");
  x.fillStyle = g;
  x.fillRect(0, 0, w, floorY);
  radial(x, w * 0.2, h * 0.32, w * 0.65, 1, [[0, "rgba(255,255,248,.38)"], [1, "rgba(255,255,248,0)"]]);
  g = x.createLinearGradient(0, 0, 0, h * 0.12);
  g.addColorStop(0, "rgba(0,0,0,.10)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, w, h * 0.12);

  // wooden floor in perspective
  g = x.createLinearGradient(0, floorY, 0, h);
  g.addColorStop(0, "#6e523b");
  g.addColorStop(1, "#9a7552");
  x.fillStyle = g;
  x.fillRect(0, floorY, w, h - floorY);
  const vpx = w * 0.52;
  const vpy = h * 0.45;
  const k = (floorY - vpy) / (h - vpy);
  x.lineWidth = 2;
  x.strokeStyle = "rgba(40,25,14,.22)";
  for (let i = -40; i <= 56; i++) {
    const xb = (i * w) / 15;
    const xt = vpx + (xb - vpx) * k;
    x.beginPath();
    x.moveTo(xt, floorY);
    x.lineTo(xb, h);
    x.stroke();
  }
  x.strokeStyle = "rgba(40,25,14,.16)";
  for (let r = 0; r < 9; r++) {
    const t = (r + 1) / 10;
    const yy = floorY + (h - floorY) * t * t;
    const kk = (yy - vpy) / (h - vpy);
    for (let i = -40; i <= 56; i += 3) {
      const j = i + (r % 3);
      const xb = (j * w) / 15;
      const xb2 = ((j + 1) * w) / 15;
      x.beginPath();
      x.moveTo(vpx + (xb - vpx) * kk, yy);
      x.lineTo(vpx + (xb2 - vpx) * kk, yy);
      x.stroke();
    }
  }
  radial(x, w * 0.22, h * 0.86, w * 0.32, 0.35, [[0, "rgba(255,244,226,.22)"], [1, "rgba(255,244,226,0)"]]);

  // skirting board
  x.fillStyle = "#e4e2da";
  x.fillRect(0, floorY - 18, w, 18);
  x.fillStyle = "rgba(0,0,0,.14)";
  x.fillRect(0, floorY, w, 3);

  // window
  const wx = w * 0.07;
  const wy = h * 0.1;
  const ww = w * 0.22;
  const wh = h * 0.48;
  x.fillStyle = "#efeee8";
  x.fillRect(wx - 16, wy - 16, ww + 32, wh + 32);
  g = x.createLinearGradient(0, wy, 0, wy + wh);
  g.addColorStop(0, "#b7cfdd");
  g.addColorStop(0.65, "#e2ebe8");
  g.addColorStop(1, "#d4dfd0");
  x.fillStyle = g;
  x.fillRect(wx, wy, ww, wh);
  x.fillStyle = "rgba(105,138,110,.55)";
  for (let i = 0; i < 7; i++) {
    x.beginPath();
    x.ellipse(wx + ww * (i / 6), wy + wh * 0.86, ww * 0.12, wh * 0.14, 0, 0, Math.PI * 2);
    x.fill();
  }
  x.fillStyle = "rgba(80,110,90,.5)";
  x.fillRect(wx, wy + wh * 0.9, ww, wh * 0.1);
  x.fillStyle = "#efeee8";
  x.fillRect(wx + ww / 2 - 6, wy, 12, wh);
  x.fillRect(wx, wy + wh * 0.4, ww, 12);
  x.fillStyle = "#e8e7e1";
  x.fillRect(wx - 30, wy + wh + 16, ww + 60, 14);
  x.fillStyle = "rgba(0,0,0,.12)";
  x.fillRect(wx - 30, wy + wh + 30, ww + 60, 6);

  // curtain and rod
  const cx0 = wx + ww + 26;
  const cwid = w * 0.065;
  const cTop = wy - 44;
  g = x.createLinearGradient(cx0, 0, cx0 + cwid, 0);
  const folds = ["#e6dfd1", "#cfc6b4", "#e9e2d5", "#d2c9b8", "#e4ddcf", "#c9c0ae"];
  folds.forEach((col, i) => g.addColorStop(i / (folds.length - 1), col));
  x.fillStyle = g;
  x.fillRect(cx0, cTop, cwid, floorY - cTop - 6);
  x.fillStyle = "#2f2f31";
  x.fillRect(wx - 46, cTop - 8, ww + 46 + 26 + cwid + 30, 7);

  // framed print
  const ax = w * 0.6;
  const ay = h * 0.15;
  const aw = w * 0.17;
  const ah = h * 0.25;
  x.save();
  x.shadowColor = "rgba(0,0,0,.28)";
  x.shadowBlur = 24;
  x.shadowOffsetY = 10;
  x.fillStyle = "#2b2622";
  x.fillRect(ax, ay, aw, ah);
  x.restore();
  x.fillStyle = "#f3f1ea";
  x.fillRect(ax + 12, ay + 12, aw - 24, ah - 24);
  x.fillStyle = "#e4dccd";
  x.fillRect(ax + 34, ay + 34, aw - 68, ah - 68);
  x.fillStyle = "#c4703f";
  x.beginPath();
  x.arc(ax + aw * 0.42, ay + ah * 0.5, ah * 0.17, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = "#2f4757";
  x.fillRect(ax + aw * 0.5, ay + ah * 0.3, aw * 0.24, ah * 0.44);
  x.fillStyle = "#d9a84a";
  x.fillRect(ax + aw * 0.3, ay + ah * 0.64, aw * 0.44, ah * 0.05);

  // rug
  x.fillStyle = "#d6c9b3";
  x.beginPath();
  x.ellipse(w * 0.62, h * 0.87, w * 0.34, h * 0.085, 0, 0, Math.PI * 2);
  x.fill();
  x.strokeStyle = "rgba(120,96,70,.45)";
  x.lineWidth = 5;
  x.beginPath();
  x.ellipse(w * 0.62, h * 0.87, w * 0.31, h * 0.07, 0, 0, Math.PI * 2);
  x.stroke();

  // sofa
  const s0 = w * 0.48;
  const s1 = w * 0.94;
  const bTop = h * 0.46;
  const seat = h * 0.6;
  const sBot = h * 0.755;
  radial(x, (s0 + s1) / 2, sBot + 6, (s1 - s0) * 0.6, 0.1, [[0, "rgba(0,0,0,.5)"], [1, "rgba(0,0,0,0)"]]);
  x.fillStyle = "#2a2420";
  [s0 + 40, s1 - 52, s0 + 140, s1 - 152].forEach((lx) => x.fillRect(lx, sBot - 6, 12, 22));
  g = x.createLinearGradient(0, bTop, 0, seat + 40);
  g.addColorStop(0, "#62748a");
  g.addColorStop(1, "#4b5a6c");
  x.fillStyle = g;
  rr(x, s0 + 34, bTop, s1 - s0 - 68, seat - bTop + 40, 30);
  x.fill();
  for (let i = 0; i < 2; i++) {
    const cw0 = (s1 - s0 - 200) / 2;
    g = x.createLinearGradient(0, bTop + 24, 0, seat + 10);
    g.addColorStop(0, "#6c7f95");
    g.addColorStop(1, "#55667a");
    x.fillStyle = g;
    rr(x, s0 + 100 + i * (cw0 + 4), bTop + 24, cw0 - 4, seat - bTop + 4, 22);
    x.fill();
  }
  g = x.createLinearGradient(0, seat, 0, sBot);
  g.addColorStop(0, "#6a7d93");
  g.addColorStop(0.35, "#56677b");
  g.addColorStop(1, "#3f4b59");
  x.fillStyle = g;
  rr(x, s0 + 60, seat + 10, s1 - s0 - 120, sBot - seat - 12, 18);
  x.fill();
  x.strokeStyle = "rgba(0,0,0,.18)";
  x.lineWidth = 3;
  x.beginPath();
  x.moveTo((s0 + s1) / 2, seat + 16);
  x.lineTo((s0 + s1) / 2, seat + 52);
  x.stroke();
  [s0, s1 - 96].forEach((ax0) => {
    g = x.createLinearGradient(ax0, 0, ax0 + 96, 0);
    g.addColorStop(0, "#5a6b80");
    g.addColorStop(0.5, "#687b91");
    g.addColorStop(1, "#4c5b6d");
    x.fillStyle = g;
    rr(x, ax0, bTop + 84, 96, sBot - bTop - 86, 28);
    x.fill();
  });
  x.save();
  x.translate(s0 + 150, seat - 22);
  x.rotate(-0.12);
  g = x.createLinearGradient(0, -60, 0, 60);
  g.addColorStop(0, "#d4a54a");
  g.addColorStop(1, "#a87b2c");
  x.fillStyle = g;
  rr(x, -70, -62, 140, 120, 26);
  x.fill();
  x.restore();

  // plant in the corner
  const px = w * 0.045;
  const py = h * 0.93;
  const leaves: [number, number][] = [
    [-0.9, 0.52], [-0.55, 0.62], [-0.2, 0.7], [0.15, 0.66], [0.5, 0.58], [0.85, 0.5], [-0.35, 0.5], [0.35, 0.48],
  ];
  leaves.forEach(([a, len], i) => {
    x.save();
    x.translate(px, py - 120);
    x.rotate(a * 0.9);
    x.fillStyle = i % 2 ? "#3d6e47" : "#2c5536";
    x.beginPath();
    x.ellipse(0, -h * len * 0.45, 26, h * len * 0.45, 0, 0, Math.PI * 2);
    x.fill();
    x.restore();
  });
  g = x.createLinearGradient(px - 70, 0, px + 70, 0);
  g.addColorStop(0, "#b7aa98");
  g.addColorStop(0.4, "#d8cdbc");
  g.addColorStop(1, "#9e9180");
  x.fillStyle = g;
  x.beginPath();
  x.moveTo(px - 72, py - 150);
  x.lineTo(px + 72, py - 150);
  x.lineTo(px + 58, py);
  x.lineTo(px - 58, py);
  x.closePath();
  x.fill();
  radial(x, px, py, 110, 0.18, [[0, "rgba(0,0,0,.45)"], [1, "rgba(0,0,0,0)"]]);

  // vignette and grain so it reads like a photo
  radial(x, w / 2, h / 2, w * 0.75, h / w, [[0.55, "rgba(0,0,0,0)"], [1, "rgba(0,0,0,.28)"]]);
  const id = x.getImageData(0, 0, w, h);
  const d = id.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * 9;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  x.putImageData(id, 0, 0);
  return c;
}
