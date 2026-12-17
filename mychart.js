
(function (global) {
  'use strict';
  const FONT = '12px sans-serif', GRID = '#e3e3e3', TXT = '#444';

  const fmtNum = v => {
    if (v === 0) return '0';
    const a = Math.abs(v);
    return (a >= 1e5 || a < 1e-3) ? v.toExponential(1) : String(+v.toPrecision(6));
  };
  const logLabel = v => {
    const e = Math.round(Math.log10(v));
    return (e >= -2 && e <= 3) ? String(v) : '1e' + e;
  };

  function niceTicks(min, max, n) {
    if (min === max) max = min + 1;
    const raw = (max - min) / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag;
    const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag;
    const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step, t = [];
    for (let v = lo; v <= hi + step / 2; v += step) t.push(+v.toPrecision(12));
    return t;
  }

  function makeScale(type, vmin, vmax, forceZero) {
    if (type === 'logarithmic') {
      const lo = Math.floor(Math.log10(vmin)); let hi = Math.ceil(Math.log10(vmax));
      if (hi === lo) hi = lo + 1;
      const ticks = []; for (let e = lo; e <= hi; e++) ticks.push(Math.pow(10, e));
      const a = lo, b = hi;
      return { log: true, ticks, map: v => (Math.log10(v) - a) / (b - a) };
    }
    if (forceZero) { vmin = Math.min(vmin, 0); vmax = Math.max(vmax, 0); }
    const ticks = niceTicks(vmin, vmax, 6), a = ticks[0], b = ticks[ticks.length - 1];
    return { log: false, ticks, map: v => (v - a) / (b - a) };
  }

  const range = (arr, log) => {
    let a = Infinity, b = -Infinity;
    arr.forEach(v => {
      if (v == null || !isFinite(v) || (log && v <= 0)) return;
      if (v < a) a = v; if (v > b) b = v;
    });
    if (a === Infinity) { a = log ? 1 : 0; b = log ? 10 : 1; }
    return [a, b];
  };

  function Chart(canvas, cfg) {
    this.canvas = canvas; this.cfg = cfg; this.ctx = canvas.getContext('2d');
    this.hits = []; this.active = null;
    canvas.style.width = '100%'; canvas.style.height = '100%'; canvas.style.display = 'block';
    this._move = e => {
      const r = canvas.getBoundingClientRect();
      this.active = { mx: e.clientX - r.left, my: e.clientY - r.top };
      this.draw();
    };
    this._leave = () => { this.active = null; this.draw(); };
    canvas.addEventListener('pointermove', this._move);
    canvas.addEventListener('pointerleave', this._leave);
    this._ro = new ResizeObserver(() => this.draw());
    this._ro.observe(canvas);
    this.draw();
  }

  

  Chart.prototype.draw = function () {
    const cv = this.canvas, rect = cv.getBoundingClientRect(), W = rect.width, H = rect.height;
    if (!W || !H) return;
    const dpr = global.devicePixelRatio || 1;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const c = this.ctx;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.font = FONT; c.textBaseline = 'middle';

    const cfg = this.cfg, o = cfg.options || {}, pl = o.plugins || {}, S = o.scales || {};
    const dss = cfg.data.datasets, isBar = cfg.type === 'bar', horiz = isBar && o.indexAxis === 'y';
    const labels = (cfg.data.labels || []).map(String);
    this.hits = [];

    const colorOf = (ds, k, i) => {
      const b = ds.backgroundColor;
      return Array.isArray(b) ? (b[i] || PAL[0]) : (b || PAL[k % PAL.length]);
    };

    // ---------- scales ----------
    let xs = null, ys = null;
    if (isBar) {
      const key = horiz ? 'x' : 'y', log = (S[key] || {}).type === 'logarithmic';
      const [a, b] = range(dss.flatMap(d => d.data), log);
      const sc = makeScale((S[key] || {}).type, a, b, true);
      if (horiz) xs = sc; else ys = sc;
    } else {
      const pts = dss.flatMap(d => d.data);
      const lx = (S.x || {}).type === 'logarithmic', ly = (S.y || {}).type === 'logarithmic';
      const [x0, x1] = range(pts.map(p => p.x), lx), [y0, y1] = range(pts.map(p => p.y), ly);
      xs = makeScale((S.x || {}).type, x0, x1, false);
      ys = makeScale((S.y || {}).type, y0, y1, false);
    }
    const tickText = s => s.ticks.map(s.log ? logLabel : fmtNum);
    const maxW = arr => Math.max(0, ...arr.map(s => c.measureText(s).width));

    // ---------- layout ----------
    const showLeg = !(pl.legend && pl.legend.display === false) && dss.some(d => d.label);
    const legH = showLeg ? 26 : 0;
    const xt = (S.x && S.x.title && S.x.title.display) ? S.x.title.text : '';
    const yt = (S.y && S.y.title && S.y.title.display) ? S.y.title.text : '';
    const titH = t => t ? 18 : 0;
    const right = 14, top = 8 + legH;
    let left, xLabH = 18, rot = false;
    if (ys) left = 8 + titH(yt) + maxW(tickText(ys)) + 8;
    else left = 8 + titH(yt) + maxW(labels) + 8;           // horizontal bar
    if (isBar && !horiz) {
      const band = (W - left - right) / Math.max(1, labels.length);
      rot = maxW(labels) > band * 0.9;
      if (rot) xLabH = maxW(labels) * 0.72 + 10;
    }
    const bottom = 6 + xLabH + titH(xt);
    const px0 = left, px1 = W - right, py0 = top, py1 = H - bottom;
    if (px1 - px0 < 20 || py1 - py0 < 20) return;
    this.plot = { px0, px1, py0, py1 };
    const X = v => px0 + xs.map(v) * (px1 - px0);
    const Y = v => py1 - ys.map(v) * (py1 - py0);

    // ---------- grid + tick labels ----------
    c.lineWidth = 1; c.fillStyle = TXT;
    if (ys) {
      c.textAlign = 'right';
      ys.ticks.forEach((t, i) => {
        const y = Y(t);
        c.strokeStyle = (!ys.log && t === 0) ? '#888' : GRID;
        c.beginPath(); c.moveTo(px0, y); c.lineTo(px1, y); c.stroke();
        c.fillText(tickText(ys)[i], px0 - 6, y);
      });
    }
    if (xs) {
      c.textAlign = 'center';
      xs.ticks.forEach((t, i) => {
        const x = X(t);
        c.strokeStyle = (!xs.log && t === 0) ? '#888' : GRID;
        c.beginPath(); c.moveTo(x, py0); c.lineTo(x, py1); c.stroke();
        c.fillText(tickText(xs)[i], x, py1 + 12);
      });
    }
    c.strokeStyle = '#999';
    c.beginPath(); c.moveTo(px0, py0); c.lineTo(px0, py1); c.lineTo(px1, py1); c.stroke();

    // ---------- bars ----------
    if (isBar) {
      const n = Math.max(1, labels.length), m = dss.length;
      const vs = horiz ? xs : ys;
      const base = vs.log ? 0 : vs.map(0);               // ตำแหน่งฐานของแท่ง (0..1)
      const pos = v => vs.map(v);
      if (!horiz) {
        const band = (px1 - px0) / n;
        c.fillStyle = TXT;
        labels.forEach((lb, i) => {
          const cx = px0 + band * (i + 0.5);
          if (rot) {
            c.save(); c.translate(cx, py1 + 8); c.rotate(-Math.PI / 4);
            c.textAlign = 'right'; c.fillText(lb, 0, 0); c.restore();
          } else { c.textAlign = 'center'; c.fillText(lb, cx, py1 + 12); }
        });
        dss.forEach((ds, k) => ds.data.forEach((v, i) => {
          if (v == null || !isFinite(v) || (vs.log && v <= 0)) return;
          const inner = band * 0.8, bw = inner / m, x = px0 + band * i + band * 0.1 + k * bw;
          const yA = py1 - base * (py1 - py0), yB = py1 - pos(v) * (py1 - py0);
          c.fillStyle = colorOf(ds, k, i);
          c.fillRect(x, Math.min(yA, yB), bw, Math.abs(yA - yB));
          this.hits.push({ kind: 'bar', x, y: Math.min(yA, yB), w: bw, h: Math.abs(yA - yB),
            ds, k, i, raw: v, label: labels[i], parsed: { x: i, y: v } });
        }));
      } else {
        const band = (py1 - py0) / n;
        c.fillStyle = TXT; c.textAlign = 'right';
        labels.forEach((lb, i) => c.fillText(lb, px0 - 6, py0 + band * (i + 0.5)));
        dss.forEach((ds, k) => ds.data.forEach((v, i) => {
          if (v == null || !isFinite(v) || (vs.log && v <= 0)) return;
          const inner = band * 0.8, bh = inner / m, y = py0 + band * i + band * 0.1 + k * bh;
          const xA = px0 + base * (px1 - px0), xB = px0 + pos(v) * (px1 - px0);
          c.fillStyle = colorOf(ds, k, i);
          c.fillRect(Math.min(xA, xB), y, Math.abs(xA - xB), bh);
          this.hits.push({ kind: 'bar', x: Math.min(xA, xB), y, w: Math.abs(xA - xB), h: bh,
            ds, k, i, raw: v, label: labels[i], parsed: { x: v, y: i } });
        }));
      }
    }

    // ---------- scatter / line ----------
    if (!isBar) {
      c.save(); c.beginPath(); c.rect(px0, py0, px1 - px0, py1 - py0); c.clip();
      dss.forEach((ds, k) => {
        if (ds.type === 'line') {
          c.strokeStyle = ds.borderColor || '#888'; c.lineWidth = ds.borderWidth || 1.5;
          c.setLineDash(ds.borderDash || []); c.beginPath();
          ds.data.forEach((p, i) => { const x = X(p.x), y = Y(p.y); i ? c.lineTo(x, y) : c.moveTo(x, y); });
          c.stroke(); c.setLineDash([]); return;
        }
        c.fillStyle = colorOf(ds, k, 0); c.globalAlpha = 0.8;
        ds.data.forEach((p, i) => {
          if ((xs.log && p.x <= 0) || (ys.log && p.y <= 0)) return;
          const x = X(p.x), y = Y(p.y);
          c.beginPath(); c.arc(x, y, 4, 0, Math.PI * 2); c.fill();
          this.hits.push({ kind: 'pt', x, y, ds, k, i, raw: p, label: '', parsed: { x: p.x, y: p.y } });
        });
        c.globalAlpha = 1;
      });
      c.restore();
    }

    // ---------- axis titles ----------
    c.fillStyle = TXT; c.textAlign = 'center';
    if (xt) c.fillText(xt, (px0 + px1) / 2, H - 9);
    if (yt) { c.save(); c.translate(12, (py0 + py1) / 2); c.rotate(-Math.PI / 2); c.fillText(yt, 0, 0); c.restore(); }

    // ---------- legend ----------
    if (showLeg) {
      const items = dss.filter(d => d.label);
      const wOf = d => 12 + 6 + c.measureText(d.label).width + 16;
      let x = (W - items.reduce((s, d) => s + wOf(d), 0)) / 2; const y = 8 + 10;
      c.textAlign = 'left';
      items.forEach(d => {
        const k = dss.indexOf(d);
        if (d.type === 'line') {
          c.strokeStyle = d.borderColor || '#888'; c.setLineDash(d.borderDash || []);
          c.beginPath(); c.moveTo(x, y); c.lineTo(x + 12, y); c.stroke(); c.setLineDash([]);
        } else { c.fillStyle = colorOf(d, k, 0); c.fillRect(x, y - 6, 12, 12); }
        c.fillStyle = TXT; c.fillText(d.label, x + 18, y);
        x += wOf(d);
      });
    }

    // ---------- tooltip ----------
    if (this.active) this._tooltip(c, W, H, pl, horiz);
  };

  Chart.prototype._tooltip = function (c, W, H, pl, horiz) {
    const { mx, my } = this.active, { px0, px1, py0, py1 } = this.plot;
    if (mx < px0 || mx > px1 || my < py0 || my > py1) return;
    let hit = null;
    if (this.cfg.type === 'bar') {
      hit = this.hits.find(h => horiz ? (my >= h.y && my <= h.y + h.h) : (mx >= h.x && mx <= h.x + h.w));
    } else {
      let best = 10;
      this.hits.forEach(h => { const d = Math.hypot(h.x - mx, h.y - my); if (d < best) { best = d; hit = h; } });
    }
    if (!hit) return;
    // ไฮไลต์
    c.strokeStyle = '#000'; c.lineWidth = 1.5;
    if (hit.kind === 'bar') c.strokeRect(hit.x, hit.y, hit.w, hit.h);
    else { c.beginPath(); c.arc(hit.x, hit.y, 5.5, 0, Math.PI * 2); c.stroke(); }

    const cb = pl.tooltip && pl.tooltip.callbacks && pl.tooltip.callbacks.label;
    const ctx2 = { dataset: hit.ds, datasetIndex: hit.k, dataIndex: hit.i, raw: hit.raw, label: hit.label, parsed: hit.parsed };
    let text = cb ? cb(ctx2)
      : hit.kind === 'bar' ? (hit.ds.label ? hit.ds.label + ': ' : '') + fmtNum(hit.raw)
      : '(' + fmtNum(hit.raw.x) + ', ' + fmtNum(hit.raw.y) + ')';
    if (!text) return;
    const lines = [hit.kind === 'bar' ? hit.label : '', text].filter(Boolean);
    c.font = FONT; c.textAlign = 'left';
    const tw = Math.max(...lines.map(s => c.measureText(s).width)) + 16, th = lines.length * 16 + 8;
    let x = mx + 12, y = my - th - 8;
    if (x + tw > W) x = mx - tw - 12;
    if (y < 0) y = my + 12;
    c.fillStyle = 'rgba(30,30,30,.9)'; c.fillRect(x, y, tw, th);
    c.fillStyle = '#fff';
    lines.forEach((s, i) => c.fillText(s, x + 8, y + 12 + i * 16));
  };

  global.Chart = Chart;
})(window);
