// The HUD: glass panels over the 3D view, updated from the sim state every
// frame. Altitude, speed and heading are always visible; the minimap shows
// the islands, the rings and the plane from above.

import { ISLANDS, LEGS } from './config.js';
import { headingFromDir, wrapAngleDeg } from './rng.js';

export function createHud() {
  const el = (id) => document.getElementById(id);
  const minimap = el('minimap');
  const mapCtx = minimap.getContext('2d');
  return {
    setText(id, text) {
      const node = el(id);
      if (node && node.textContent !== text) node.textContent = text;
    },
    setBar(id, fraction) {
      const node = el(id);
      if (node) node.style.width = `${Math.max(0, Math.min(100, fraction * 100))}%`;
    },
    show(id, visible) {
      const node = el(id);
      if (node) node.style.display = visible ? '' : 'none';
    },
    // Main per-frame update. state: { plane, mission, wind, storm, now }.
    update(state) {
      const { plane, mission, wind } = state;
      const altFt = Math.max(0, Math.round(plane.pos.y * 3.28084));
      const speedKt = Math.round(plane.speed * 1.94384);
      const vsiFpm = Math.round(plane.verticalSpeed * 196.85);
      const heading = Math.round((plane.headingDeg + 360) % 360);
      this.setText('hud-alt', String(altFt));
      this.setText('hud-spd', String(speedKt));
      this.setText('hud-hdg', String(heading).padStart(3, '0'));
      this.setText('hud-vsi', (vsiFpm >= 0 ? '+' : '') + vsiFpm);
      this.setText('hud-score', String(mission.score));
      const mins = Math.floor(mission.totalTime / 60);
      const secs = Math.floor(mission.totalTime % 60).toString().padStart(2, '0');
      this.setText('hud-time', `${mins}:${secs}`);
      this.setText('hud-thr', `${Math.round(plane.throttle * 100)}%`);
      this.setBar('fuel-fill', plane.fuel / 100);
      this.setBar('thr-fill', plane.throttle);
      this.setBar('dmg-fill', plane.damage / 100);
      this.setText('hud-fuel-num', `${Math.round(plane.fuel)}%`);
      const leg = LEGS[mission.legIndex];
      this.setText('hud-leg', leg ? leg.name : 'Route complete');
      this.setText('hud-rings', `${mission.ringIndex}/${leg ? leg.rings.length : 0}`);
      // Warnings.
      const warnings = [];
      if (plane.airborne && plane.speed < 46) warnings.push('STALL');
      if (plane.fuel < 20) warnings.push('LOW FUEL');
      if (wind.storm > 0.5) warnings.push('STORM');
      if (plane.damage > 60) warnings.push('DAMAGE');
      const warnNode = el('hud-warn');
      if (warnNode) {
        warnNode.textContent = warnings.join('  •  ');
        warnNode.style.display = warnings.length ? '' : 'none';
      }
      // Compass strip: ticks every 30 degrees around the heading.
      const strip = el('compass-strip');
      if (strip) {
        let html = '';
        for (let d = -60; d <= 60; d += 15) {
          const h = Math.round((heading + d + 360) % 360);
          const label = h === 0 ? 'N' : h === 90 ? 'E' : h === 180 ? 'S' : h === 270 ? 'W' : d % 30 === 0 ? String(h).padStart(3, '0') : '·';
          html += `<span class="tick${d === 0 ? ' centre' : ''}">${label}</span>`;
        }
        if (strip.dataset.last !== html) {
          strip.innerHTML = html;
          strip.dataset.last = html;
        }
      }
      // Centre message.
      const msg = el('hud-msg');
      if (msg) {
        if (state.now < mission.messageUntil) {
          msg.textContent = mission.message;
          msg.style.display = '';
        } else {
          msg.style.display = 'none';
        }
      }
      // Objective arrow: rotate a needle toward the next ring/lagoon.
      const needle = el('obj-needle');
      const objLabel = el('obj-label');
      if (needle && state.objective) {
        const bearing = headingFromDir(state.objective.x - plane.pos.x, state.objective.z - plane.pos.z);
        const rel = wrapAngleDeg(bearing - plane.headingDeg);
        needle.style.transform = `rotate(${rel}deg)`;
        const dist = Math.round(Math.hypot(state.objective.x - plane.pos.x, state.objective.z - plane.pos.z));
        if (objLabel) objLabel.textContent = `${state.objective.label} — ${dist}m`;
      }
      this.drawMinimap(state, mapCtx, minimap);
    },
    drawMinimap(state, ctx, canvas) {
      const { plane, mission } = state;
      const W = canvas.width;
      const H = canvas.height;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(6, 42, 60, 0.85)';
      ctx.fillRect(0, 0, W, H);
      const scale = W / 5200; // world -2600..2600
      const toMap = (x, z) => [W / 2 + x * scale, H / 2 + z * scale];
      // Sea tint + islands.
      for (const island of ISLANDS) {
        const [mx, my] = toMap(island.x, island.z);
        const r = Math.max(2, island.radius * scale);
        ctx.beginPath();
        ctx.arc(mx, my, r, 0, Math.PI * 2);
        ctx.fillStyle = island.home ? '#f2e3b3' : '#2f7d4f';
        ctx.fill();
      }
      // Remaining rings of the current leg.
      const leg = LEGS[mission.legIndex];
      if (leg) {
        ctx.strokeStyle = '#ffc53d';
        ctx.lineWidth = 1.5;
        for (let i = mission.ringIndex; i < leg.rings.length; i += 1) {
          const [mx, my] = toMap(leg.rings[i].x, leg.rings[i].z);
          ctx.beginPath();
          ctx.arc(mx, my, 4, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      // Storm front.
      ctx.fillStyle = 'rgba(120, 130, 160, 0.5)';
      ctx.fillRect(W / 2 - 900 * scale, H / 2 - 1510 * scale, 1800 * scale, 520 * scale);
      // Plane: a small triangle pointing along the heading.
      const [px, py] = toMap(plane.pos.x, plane.pos.z);
      const h = (plane.headingDeg * Math.PI) / 180;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(h);
      ctx.beginPath();
      ctx.moveTo(0, -7);
      ctx.lineTo(5, 6);
      ctx.lineTo(0, 3);
      ctx.lineTo(-5, 6);
      ctx.closePath();
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.strokeRect(0.5, 0.5, W - 1, H - 1);
    },
  };
}
