// Draws numbered call-outs with arrows on top of the running page, so README screenshots explain themselves.
// It only adds a temporary overlay to the page (nothing in the app changes) and is used by `scripts/e2e.mjs --shots`.
//
// A note looks like:
//   { n: 1, text: 'Total balance', target: '.hero-total', at: [760, 330] }
//     n       number shown in the badge (it matches the numbered list under the image in the README)
//     text    short label (keep it under ~7 words)
//     target  CSS selector, or an array of selectors (their combined area is outlined)
//     has     optional text the target element must contain (to pick one of several matches)
//     nth     optional index when several elements match
//     at      [x, y] centre of the label, in page pixels
//     end     where the arrow touches the outline: 'auto' (default), 'top', 'bottom', 'left', 'right' or 'center'
//     pad     extra space around the outline (default 6)
//     bend    curve of the arrow, -0.4 to 0.4 (default 0.1, 0 = straight)
//     width   maximum label width in pixels (default 300)

export async function annotate(page, notes) {
  const problems = await page.evaluate((notes) => {
    const NS = 'http://www.w3.org/2000/svg';
    const COLOR = '#ffd60a';
    const INK = '#15110a';
    const W = window.innerWidth;
    const H = window.innerHeight;
    const missing = [];
    document.getElementById('zf-notes')?.remove();

    const root = document.createElement('div');
    root.id = 'zf-notes';
    root.style.cssText = 'position:fixed;inset:0;z-index:2147483000;pointer-events:none;';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('width', String(W));
    svg.setAttribute('height', String(H));
    svg.style.cssText = 'position:absolute;left:0;top:0;overflow:visible';
    svg.innerHTML = `<defs><marker id="zf-head" viewBox="0 0 18 18" refX="16" refY="9" markerWidth="18" markerHeight="18" markerUnits="userSpaceOnUse" orient="auto"><path d="M1 1 L17 9 L1 17 L5 9 Z" fill="${COLOR}" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/></marker></defs>`;
    root.append(svg);
    document.body.append(root); // must be in the page before labels are measured

    const find = (n) => {
      const sels = Array.isArray(n.target) ? n.target : [n.target];
      const rects = [];
      let radius = 10;
      for (const sel of sels) {
        let list = [...document.querySelectorAll(sel)].filter((e) => {
          const r = e.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        });
        if (n.has) list = list.filter((e) => e.textContent.includes(n.has));
        const el = list[n.nth ?? 0];
        if (!el) return null;
        rects.push(el.getBoundingClientRect());
        radius = Math.max(radius, parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0);
      }
      const left = Math.min(...rects.map((r) => r.left));
      const top = Math.min(...rects.map((r) => r.top));
      const right = Math.max(...rects.map((r) => r.right));
      const bottom = Math.max(...rects.map((r) => r.bottom));
      return { left, top, right, bottom, radius };
    };

    const outlines = [];
    const arrows = [];
    const labels = [];

    for (const n of notes) {
      const t = find(n);
      if (!t) {
        missing.push(n.target);
        continue;
      }
      const pad = n.pad ?? 6;
      const box = { x: t.left - pad, y: t.top - pad, w: t.right - t.left + pad * 2, h: t.bottom - t.top + pad * 2 };

      const outline = document.createElementNS(NS, 'rect');
      outline.setAttribute('x', String(box.x));
      outline.setAttribute('y', String(box.y));
      outline.setAttribute('width', String(box.w));
      outline.setAttribute('height', String(box.h));
      outline.setAttribute('rx', String(Math.min(t.radius + pad, 22)));
      outline.setAttribute('fill', 'rgba(255,214,10,0.08)');
      outline.setAttribute('stroke', COLOR);
      outline.setAttribute('stroke-width', '3');
      outline.style.filter = 'drop-shadow(0 0 7px rgba(255,214,10,0.55))';
      svg.append(outline);

      const label = document.createElement('div');
      label.style.cssText = `position:absolute;left:0;top:0;display:flex;align-items:center;gap:10px;width:max-content;max-width:${n.width ?? 300}px;padding:7px 14px 7px 7px;border-radius:18px;background:${COLOR};color:${INK};font:700 17px/1.22 Inter,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,0.55),0 0 0 2px ${INK};`;
      const badge = document.createElement('span');
      badge.textContent = String(n.n);
      badge.style.cssText = `flex:none;display:grid;place-items:center;width:26px;height:26px;border-radius:50%;background:${INK};color:${COLOR};font:800 15px/1 Inter,system-ui,sans-serif;`;
      const text = document.createElement('span');
      text.textContent = n.text;
      label.append(badge, text);
      root.append(label);

      const lw = label.offsetWidth;
      const lh = label.offsetHeight;
      let cx = n.at[0];
      let cy = n.at[1];
      cx = Math.min(Math.max(cx, lw / 2 + 8), W - lw / 2 - 8);
      cy = Math.min(Math.max(cy, lh / 2 + 8), H - lh / 2 - 8);
      label.style.transform = `translate(${cx - lw / 2}px, ${cy - lh / 2}px)`;
      labels.push({ n, cx, cy, lw, lh, box });
    }

    for (const { n, cx, cy, lw, lh, box } of labels) {
      // where the arrow lands on the outline
      const mid = (a, b) => (a + b) / 2;
      let ex;
      let ey;
      const end = n.end ?? 'auto';
      if (end === 'top') [ex, ey] = [mid(box.x, box.x + box.w), box.y];
      else if (end === 'bottom') [ex, ey] = [mid(box.x, box.x + box.w), box.y + box.h];
      else if (end === 'left') [ex, ey] = [box.x, mid(box.y, box.y + box.h)];
      else if (end === 'right') [ex, ey] = [box.x + box.w, mid(box.y, box.y + box.h)];
      else if (end === 'center') [ex, ey] = [mid(box.x, box.x + box.w), mid(box.y, box.y + box.h)];
      else [ex, ey] = [Math.min(Math.max(cx, box.x), box.x + box.w), Math.min(Math.max(cy, box.y), box.y + box.h)];

      const inside = cx > box.x && cx < box.x + box.w && cy > box.y && cy < box.y + box.h;
      if (inside) continue; // the label sits on its own target: no arrow needed

      // start on the label border, on the line towards the end point
      const dx = ex - cx;
      const dy = ey - cy;
      const k = Math.min(lw / 2 / (Math.abs(dx) || 1e-6), lh / 2 / (Math.abs(dy) || 1e-6));
      const sx = cx + dx * k;
      const sy = cy + dy * k;
      const len = Math.hypot(ex - sx, ey - sy);
      if (len < 6) continue;

      const bend = (n.bend ?? 0.1) * (len < 70 ? 0 : 1);
      const qx = mid(sx, ex) - (ey - sy) * bend;
      const qy = mid(sy, ey) + (ex - sx) * bend;
      const d = `M${sx.toFixed(1)} ${sy.toFixed(1)} Q${qx.toFixed(1)} ${qy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`;

      const under = document.createElementNS(NS, 'path');
      under.setAttribute('d', d);
      under.setAttribute('fill', 'none');
      under.setAttribute('stroke', INK);
      under.setAttribute('stroke-width', '8');
      under.setAttribute('stroke-linecap', 'round');
      under.setAttribute('opacity', '0.7');
      const line = document.createElementNS(NS, 'path');
      line.setAttribute('d', d);
      line.setAttribute('fill', 'none');
      line.setAttribute('stroke', COLOR);
      line.setAttribute('stroke-width', '4');
      line.setAttribute('stroke-linecap', 'round');
      line.setAttribute('marker-end', 'url(#zf-head)');
      svg.append(under, line);
    }

    return missing;
  }, notes);
  if (problems.length) throw new Error(`annotate: no element found for ${problems.join(', ')}`);
}

export async function clearNotes(page) {
  await page.evaluate(() => document.getElementById('zf-notes')?.remove());
}
