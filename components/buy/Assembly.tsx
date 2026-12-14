"use client";

import { useEffect, useId, useRef } from "react";

export type AssemblyMode = "demo" | "wallet" | "submit" | "network" | "done";

const COBALT = "#3b82f6";
const SKY = "#60a5fa";
const CYAN = "#38bdf8";
const EMERALD = "#34d399";
const SLATE_LINE = "#253247";
const SLATE_BRIGHT = "#64748b";
const SLATE_INK = "#e2e8f0";
const PANEL_BG = "#0d131f";
const PANEL_INNER = "#090e18";

const CY = 256;
const WALLET = { x: 46, y: CY - 68, w: 148, h: 136, portX: 194, portY: CY };
const RELAY = { x: 292, y: CY, r: 24, outerR: 34 };
const BLADE = { x: 410, w: 184, h: 38, gap: 14 };
const STACK_H = BLADE.h * 4 + BLADE.gap * 3;
const STACK_TOP = CY - STACK_H / 2;

const DURATION = 1520;
const STAGGER = 340;
const FLOW = STAGGER * 3 + DURATION;
const REST = 640;
const HOLD = 1600;
const FADE = 620;
const CYCLE = REST + FLOW + HOLD + FADE;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
const easeInOutCubic = (t: number) =>
  t < 0.5 ? 4 * t ** 3 : 1 - ((-2 * t + 2) ** 3) / 2;

function mixHex(start: string, end: string, amount: number) {
  const t = clamp(amount, 0, 1);
  const channel = (hex: string, offset: number) =>
    Number.parseInt(hex.slice(offset, offset + 2), 16);
  const blend = (offset: number) =>
    Math.round(lerp(channel(start, offset), channel(end, offset), t));
  return `#${[1, 3, 5].map((o) => blend(o).toString(16).padStart(2, "0")).join("")}`;
}

/** Bottom-up blade center Y so index 0 is bottom blade, index 3 is top blade. */
const bladeY = (index: number) => STACK_TOP + (3 - index) * (BLADE.h + BLADE.gap);
const bladeCy = (index: number) => bladeY(index) + BLADE.h / 2;

function cubicPoint(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  p3: [number, number],
  t: number,
): [number, number] {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return [
    uuu * p0[0] + 3 * uu * t * p1[0] + 3 * u * tt * p2[0] + ttt * p3[0],
    uuu * p0[1] + 3 * uu * t * p1[1] + 3 * u * tt * p2[1] + ttt * p3[1],
  ];
}

function lanePoint(bladeIndex: number, progress: number): [number, number] {
  const p = clamp(progress, 0, 1);
  const inEnd = 0.34;
  if (p <= inEnd) {
    const t = easeInOutCubic(p / inEnd);
    return [lerp(WALLET.portX, RELAY.x - RELAY.r + 4, t), CY];
  }
  const t = easeInOutCubic((p - inEnd) / (1 - inEnd));
  const targetY = bladeCy(bladeIndex);
  return cubicPoint(
    [RELAY.x + RELAY.r - 4, CY],
    [RELAY.x + 68, CY],
    [BLADE.x - 46, targetY],
    [BLADE.x, targetY],
    t,
  );
}

type Packet = {
  bladeIndex: number;
  progress: number;
  opacity: number;
  tone: string;
};

type Scene = {
  fills: number[];
  packets: Packet[];
  walletPulse: number;
  walletRipple: number;
  relayAngle: number;
  relayEnergy: number;
  completeLevel: number;
  sweepY: number | null;
  activeLane: number[];
};

function sceneAt(mode: AssemblyMode, elapsed: number, reduce: boolean): Scene {
  if (reduce) {
    const full = mode === "done" || mode === "demo";
    return {
      fills: full ? [1, 1, 1, 1] : mode === "network" ? [0.92, 0.92, 0.92, 0.92] : [0.35, 0.2, 0, 0],
      packets: [],
      walletPulse: mode === "wallet" ? 1 : 0.45,
      walletRipple: 0,
      relayAngle: 0,
      relayEnergy: full ? 1 : 0.4,
      completeLevel: mode === "done" ? 1 : 0,
      sweepY: null,
      activeLane: full ? [0.8, 0.8, 0.8, 0.8] : [0.2, 0.2, 0.2, 0.2],
    };
  }

  const angle = (elapsed / 24) % 360;

  if (mode === "done") {
    const breathe = 0.86 + 0.14 * Math.sin(elapsed / 950);
    return {
      fills: [1, 1, 1, 1],
      packets: [],
      walletPulse: 0.45,
      walletRipple: 0,
      relayAngle: angle * 0.15,
      relayEnergy: breathe,
      completeLevel: 1,
      sweepY: null,
      activeLane: [0.65 * breathe, 0.65 * breathe, 0.65 * breathe, 0.65 * breathe],
    };
  }

  if (mode === "wallet") {
    const wave = (elapsed % 2100) / 2100;
    const pulse = 0.55 + 0.45 * Math.sin(elapsed / 420);
    return {
      fills: [0.06, 0.06, 0.06, 0.06],
      packets: [],
      walletPulse: pulse,
      walletRipple: wave,
      relayAngle: angle * 0.22,
      relayEnergy: 0.28 + 0.16 * pulse,
      completeLevel: 0,
      sweepY: null,
      activeLane: [0.12, 0.12, 0.12, 0.12],
    };
  }

  if (mode === "submit") {
    const period = 1350;
    const packets: Packet[] = [];
    const fills = [0, 1, 2, 3].map((idx) => {
      const phase = ((elapsed + idx * 330) % period) / period;
      const travel = clamp(phase / 0.78, 0, 1);
      const fadeIn = travel < 0.12 ? easeOutCubic(travel / 0.12) : 1;
      const fadeOut = travel > 0.82 ? easeOutCubic((travel - 0.82) / 0.18) : 0;
      const opacity = fadeIn * (1 - fadeOut);
      if (opacity > 0.04) {
        packets.push({ bladeIndex: idx, progress: travel, opacity, tone: CYAN });
      }
      return 0.42 + 0.48 * (0.5 + 0.5 * Math.sin((elapsed / 520) - idx * 0.75));
    });
    return {
      fills,
      packets,
      walletPulse: 0.85,
      walletRipple: (elapsed % 1600) / 1600,
      relayAngle: angle * 0.9,
      relayEnergy: 0.78 + 0.22 * Math.sin(elapsed / 260),
      completeLevel: 0,
      sweepY: null,
      activeLane: [0.65, 0.65, 0.65, 0.65],
    };
  }

  if (mode === "network") {
    const sweepProgress = (elapsed % 1900) / 1900;
    const sweepY = lerp(STACK_TOP + STACK_H + 16, STACK_TOP - 16, easeInOutCubic(sweepProgress));
    return {
      fills: [0.92, 0.92, 0.92, 0.92],
      packets: [],
      walletPulse: 0.5,
      walletRipple: 0,
      relayAngle: angle * 1.15,
      relayEnergy: 0.9,
      completeLevel: 0.35 + 0.25 * Math.sin(elapsed / 400),
      sweepY,
      activeLane: [0.75, 0.75, 0.75, 0.75],
    };
  }

  // "demo" — calm flagship hero cycle
  const t = elapsed % CYCLE;
  if (t < REST) {
    const p = t / REST;
    return {
      fills: [0, 0, 0, 0],
      packets: [],
      walletPulse: 0.45 + 0.55 * Math.sin(p * Math.PI),
      walletRipple: p,
      relayAngle: angle * 0.35,
      relayEnergy: 0.25 + 0.2 * p,
      completeLevel: 0,
      sweepY: null,
      activeLane: [0.1, 0.1, 0.1, 0.1],
    };
  }

  if (t >= REST + FLOW + HOLD) {
    const fade = easeOutCubic(clamp((t - REST - FLOW - HOLD) / FADE, 0, 1));
    const level = 1 - fade;
    return {
      fills: [level, level, level, level],
      packets: [],
      walletPulse: lerp(0.45, 0.7, fade),
      walletRipple: 0,
      relayAngle: angle * 0.35,
      relayEnergy: lerp(0.25, 0.95, level),
      completeLevel: level,
      sweepY: null,
      activeLane: [0.55 * level, 0.55 * level, 0.55 * level, 0.55 * level],
    };
  }

  if (t >= REST + FLOW) {
    const holdElapsed = t - (REST + FLOW);
    const completeIn = easeOutCubic(clamp(holdElapsed / 380, 0, 1));
    return {
      fills: [1, 1, 1, 1],
      packets: [],
      walletPulse: 0.45,
      walletRipple: 0,
      relayAngle: angle * 0.25,
      relayEnergy: 0.95,
      completeLevel: completeIn,
      sweepY: null,
      activeLane: [0.65, 0.65, 0.65, 0.65],
    };
  }

  const motion = t - REST;
  const packets: Packet[] = [];
  const activeLane: number[] = [];
  let relayHit = 0;

  const fills = [0, 1, 2, 3].map((index) => {
    const local = motion - index * STAGGER;
    if (local <= 0) {
      activeLane.push(0.1);
      return 0;
    }
    if (local >= DURATION) {
      activeLane.push(0.55);
      return 1;
    }
    const progress = local / DURATION;
    const travel = clamp(progress / 0.7, 0, 1);
    const fadeIn = travel < 0.1 ? easeOutCubic(travel / 0.1) : 1;
    const fadeOut = travel > 0.85 ? easeOutCubic((travel - 0.85) / 0.15) : 0;
    const opacity = fadeIn * (1 - fadeOut);
    if (opacity > 0.04 && progress < 0.72) {
      packets.push({ bladeIndex: index, progress: travel, opacity, tone: SKY });
    }
    const nearRelay = 1 - clamp(Math.abs(travel - 0.34) / 0.16, 0, 1);
    relayHit = Math.max(relayHit, nearRelay);
    const fill = easeOutCubic(clamp((progress - 0.56) / 0.42, 0, 1));
    activeLane.push(Math.max(0.12, fill * 0.55, opacity * 0.85));
    return fill;
  });

  const minFill = Math.min(...fills);
  return {
    fills,
    packets,
    walletPulse: 0.75 + 0.25 * Math.sin(motion / 240),
    walletRipple: (motion % 1200) / 1200,
    relayAngle: angle * 0.65,
    relayEnergy: clamp(0.4 + relayHit * 0.6, 0, 1),
    completeLevel: easeOutCubic(clamp((minFill - 0.88) / 0.12, 0, 1)),
    sweepY: null,
    activeLane,
  };
}

function lanePathD(bladeIndex: number) {
  const y = bladeCy(bladeIndex);
  return `M ${(RELAY.x + RELAY.r - 2).toFixed(1)} ${CY} C ${(RELAY.x + 68).toFixed(1)} ${CY}, ${(BLADE.x - 46).toFixed(1)} ${y.toFixed(1)}, ${BLADE.x} ${y.toFixed(1)}`;
}

function markup(scene: Scene, ids: { glow: string; barGrad: string; barDoneGrad: string; panelGrad: string }) {
  const parts: string[] = [];

  // Subtle ambient backlight behind validator rack
  const rackEnergy = Math.max(
    scene.completeLevel,
    scene.fills.reduce((sum, f) => sum + f, 0) / 4,
  );
  const rackTint = mixHex(COBALT, EMERALD, scene.completeLevel);
  if (rackEnergy > 0.04) {
    parts.push(
      `<rect x="${BLADE.x - 16}" y="${(STACK_TOP - 16).toFixed(1)}" width="${BLADE.w + 32}" height="${STACK_H + 32}" rx="32" fill="${rackTint}" opacity="${(rackEnergy * 0.2).toFixed(3)}" filter="url(#${ids.glow})"></rect>`,
    );
  }

  // Input conduit (Wallet -> Relay)
  const inOpacity = clamp(0.28 + scene.relayEnergy * 0.5, 0.28, 0.85);
  parts.push(
    `<line x1="${WALLET.portX}" y1="${CY}" x2="${RELAY.x - RELAY.r}" y2="${CY}" stroke="${SLATE_LINE}" stroke-width="2" stroke-linecap="round"></line>`,
    `<line x1="${WALLET.portX}" y1="${CY}" x2="${RELAY.x - RELAY.r}" y2="${CY}" stroke="${mixHex(COBALT, EMERALD, scene.completeLevel)}" stroke-width="1.5" stroke-linecap="round" opacity="${inOpacity.toFixed(3)}"></line>`,
  );

  // Curved optical distribution lanes (Relay -> 4 Validator Blades)
  for (let i = 0; i < 4; i += 1) {
    const d = lanePathD(i);
    const energy = scene.activeLane[i] ?? 0.1;
    const strokeColor = mixHex(COBALT, EMERALD, scene.completeLevel);
    parts.push(
      `<path d="${d}" fill="none" stroke="${SLATE_LINE}" stroke-width="1.8" stroke-linecap="round"></path>`,
      `<path d="${d}" fill="none" stroke="${strokeColor}" stroke-width="1.5" stroke-linecap="round" opacity="${clamp(energy, 0.08, 0.88).toFixed(3)}"></path>`,
    );
  }

  // Wallet ripple ring (approval waiting / emission cue)
  if (scene.walletRipple > 0.01 && scene.walletRipple < 0.99) {
    const r = lerp(10, 44, easeOutCubic(scene.walletRipple));
    const op = (1 - scene.walletRipple) * 0.42;
    parts.push(
      `<circle cx="${WALLET.portX}" cy="${WALLET.portY}" r="${r.toFixed(1)}" fill="none" stroke="${SKY}" stroke-width="1.25" opacity="${op.toFixed(3)}"></circle>`,
    );
  }

  // Left module: Wallet / Signer Card
  const walletBorder = mixHex("#1e293b", SKY, scene.walletPulse * 0.45);
  parts.push(
    `<rect x="${WALLET.x}" y="${WALLET.y}" width="${WALLET.w}" height="${WALLET.h}" rx="20" fill="url(#${ids.panelGrad})" stroke="${walletBorder}" stroke-width="1.25"></rect>`,
    `<line x1="${WALLET.x + 22}" y1="${WALLET.y + 0.75}" x2="${WALLET.x + WALLET.w - 22}" y2="${WALLET.y + 0.75}" stroke="#ffffff" stroke-opacity="0.14" stroke-width="1"></line>`,
    // Top micro status bar inside wallet card
    `<circle cx="${WALLET.x + 20}" cy="${WALLET.y + 20}" r="3" fill="${mixHex(COBALT, EMERALD, scene.completeLevel)}" opacity="${(0.55 + scene.walletPulse * 0.45).toFixed(3)}"></circle>`,
    `<rect x="${WALLET.x + 30}" y="${WALLET.y + 18}" width="38" height="4" rx="2" fill="#334155"></rect>`,
    `<rect x="${WALLET.x + WALLET.w - 34}" y="${WALLET.y + 18}" width="16" height="4" rx="2" fill="#1e293b"></rect>`,
    // Refined fine-line wallet icon (2.1x scale, hairline 1.65 stroke)
    `<g transform="translate(${WALLET.x + 48} ${WALLET.y + 42}) scale(2.15)" fill="none" stroke="${SLATE_INK}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"></path><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"></path></g>`,
    // Subtle wallet inner clasp accent dot
    `<circle cx="${WALLET.x + 87}" cy="${WALLET.y + 72}" r="2.4" fill="${mixHex(SKY, EMERALD, scene.completeLevel)}" opacity="${(0.55 + scene.walletPulse * 0.45).toFixed(3)}"></circle>`,
    // Bottom subtle divider bars inside wallet card
    `<rect x="${WALLET.x + 20}" y="${WALLET.y + WALLET.h - 24}" width="64" height="5" rx="2.5" fill="#1e293b"></rect>`,
    `<rect x="${WALLET.x + 20}" y="${WALLET.y + WALLET.h - 24}" width="${(26 + scene.walletPulse * 30).toFixed(1)}" height="5" rx="2.5" fill="${mixHex(COBALT, EMERALD, scene.completeLevel)}" opacity="0.85"></rect>`,
    // Output port node on wallet right edge
    `<circle cx="${WALLET.portX}" cy="${WALLET.portY}" r="5.5" fill="${PANEL_BG}" stroke="${mixHex(SKY, EMERALD, scene.completeLevel)}" stroke-width="1.6"></circle>`,
    `<circle cx="${WALLET.portX}" cy="${WALLET.portY}" r="2.2" fill="${mixHex(SKY, EMERALD, scene.completeLevel)}" opacity="${(0.5 + scene.walletPulse * 0.5).toFixed(3)}"></circle>`,
  );

  // Central Synchronizer / Relay Hub
  const relayTint = mixHex(SKY, EMERALD, scene.completeLevel);
  parts.push(
    `<circle cx="${RELAY.x}" cy="${RELAY.y}" r="${RELAY.outerR + 8}" fill="${relayTint}" opacity="${(scene.relayEnergy * 0.14).toFixed(3)}" filter="url(#${ids.glow})"></circle>`,
    `<g transform="rotate(${scene.relayAngle.toFixed(1)} ${RELAY.x} ${RELAY.y})">`,
    `<circle cx="${RELAY.x}" cy="${RELAY.y}" r="${RELAY.outerR}" fill="none" stroke="${SLATE_LINE}" stroke-width="1.25" stroke-dasharray="6 7"></circle>`,
    `<circle cx="${RELAY.x}" cy="${RELAY.y}" r="${RELAY.outerR}" fill="none" stroke="${relayTint}" stroke-width="1.35" stroke-dasharray="14 96" stroke-linecap="round" opacity="${(0.45 + scene.relayEnergy * 0.55).toFixed(3)}"></circle>`,
    `</g>`,
    `<circle cx="${RELAY.x}" cy="${RELAY.y}" r="${RELAY.r}" fill="${PANEL_BG}" stroke="${mixHex("#334155", relayTint, scene.relayEnergy * 0.7)}" stroke-width="1.5"></circle>`,
  );

  if (scene.completeLevel > 0.55) {
    const checkOp = clamp((scene.completeLevel - 0.55) / 0.45, 0, 1);
    parts.push(
      `<path d="M ${RELAY.x - 7.5} ${RELAY.y + 0.5} L ${RELAY.x - 2} ${RELAY.y + 6} L ${RELAY.x + 8.5} ${RELAY.y - 5.5}" fill="none" stroke="${EMERALD}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" opacity="${checkOp.toFixed(3)}"></path>`,
    );
  } else {
    parts.push(
      `<circle cx="${RELAY.x}" cy="${RELAY.y}" r="8.5" fill="none" stroke="${relayTint}" stroke-width="1.3" opacity="${(0.3 + scene.relayEnergy * 0.5).toFixed(3)}"></circle>`,
      `<circle cx="${RELAY.x}" cy="${RELAY.y}" r="3.6" fill="${relayTint}" opacity="${(0.55 + scene.relayEnergy * 0.45).toFixed(3)}"></circle>`,
    );
  }

  // Traveling luminous comet packets
  for (const packet of scene.packets) {
    const trailSteps = 6;
    const pts: string[] = [];
    for (let s = 0; s <= trailSteps; s += 1) {
      const sampleT = clamp(packet.progress - (s / trailSteps) * 0.11, 0, 1);
      const [px, py] = lanePoint(packet.bladeIndex, sampleT);
      pts.push(`${px.toFixed(1)},${py.toFixed(1)}`);
    }
    const [hx, hy] = lanePoint(packet.bladeIndex, packet.progress);
    parts.push(
      `<polyline points="${pts.join(" ")}" fill="none" stroke="${packet.tone}" stroke-width="4" stroke-linecap="round" opacity="${(packet.opacity * 0.35).toFixed(3)}"></polyline>`,
      `<polyline points="${pts.slice(0, 4).join(" ")}" fill="none" stroke="#e0f2fe" stroke-width="2" stroke-linecap="round" opacity="${(packet.opacity * 0.85).toFixed(3)}"></polyline>`,
      `<circle cx="${hx.toFixed(1)}" cy="${hy.toFixed(1)}" r="4.2" fill="${packet.tone}" opacity="${(packet.opacity * 0.45).toFixed(3)}"></circle>`,
      `<circle cx="${hx.toFixed(1)}" cy="${hy.toFixed(1)}" r="2.4" fill="#ffffff" opacity="${packet.opacity.toFixed(3)}"></circle>`,
    );
  }

  // Right module: 4 Validator Traffic Capacity Blades
  const trackX = BLADE.x + 30;
  const trackW = BLADE.w - 46;
  const trackH = 12;

  for (let i = 0; i < 4; i += 1) {
    const y = bladeY(i);
    const cy = bladeCy(i);
    const fill = clamp(scene.fills[i] ?? 0, 0, 1);
    const full = fill > 0.94;
    const ledColor =
      scene.completeLevel > 0.5 && full
        ? EMERALD
        : full
          ? SKY
          : fill > 0.08
            ? COBALT
            : SLATE_BRIGHT;
    const borderColor = mixHex(
      "#1e293b",
      mixHex(SKY, EMERALD, scene.completeLevel),
      fill * 0.55,
    );
    const barW = trackW * fill;
    const fillGrad = scene.completeLevel > 0.45 ? ids.barDoneGrad : ids.barGrad;

    // Blade chassis
    parts.push(
      `<rect x="${BLADE.x}" y="${y.toFixed(1)}" width="${BLADE.w}" height="${BLADE.h}" rx="10" fill="url(#${ids.panelGrad})" stroke="${borderColor}" stroke-width="1.25"></rect>`,
      // Input terminal notch
      `<circle cx="${BLADE.x}" cy="${cy.toFixed(1)}" r="3.2" fill="${PANEL_BG}" stroke="${fill > 0.05 ? mixHex(SKY, EMERALD, scene.completeLevel) : SLATE_LINE}" stroke-width="1.3"></circle>`,
      // Status LED
      `<circle cx="${BLADE.x + 16}" cy="${cy.toFixed(1)}" r="3" fill="${ledColor}" opacity="${fill > 0.08 ? "1" : "0.45"}"></circle>`,
      // Inner capacity track well
      `<rect x="${trackX}" y="${(cy - trackH / 2).toFixed(1)}" width="${trackW}" height="${trackH}" rx="4" fill="${PANEL_INNER}" stroke="#1e293b" stroke-width="0.9"></rect>`,
    );

    if (barW > 2) {
      parts.push(
        `<rect x="${trackX}" y="${(cy - trackH / 2).toFixed(1)}" width="${barW.toFixed(2)}" height="${trackH}" rx="4" fill="url(#${fillGrad})"></rect>`,
      );
      // Leading-edge specular highlight spark while charging
      if (fill > 0.08 && fill < 0.98) {
        parts.push(
          `<rect x="${(trackX + barW - 3).toFixed(1)}" y="${(cy - trackH / 2 + 1).toFixed(1)}" width="3" height="${trackH - 2}" rx="1.5" fill="#ffffff" opacity="0.7"></rect>`,
        );
      }
    }
  }

  // Network confirmation vertical scan wave across validator rack
  if (scene.sweepY !== null) {
    parts.push(
      `<line x1="${BLADE.x - 6}" y1="${scene.sweepY.toFixed(1)}" x2="${BLADE.x + BLADE.w + 6}" y2="${scene.sweepY.toFixed(1)}" stroke="${CYAN}" stroke-width="2" stroke-linecap="round" opacity="0.7"></line>`,
    );
  }

  return parts.join("");
}

export function Assembly({
  mode,
  frame = "app",
}: {
  mode: AssemblyMode;
  frame?: "app" | "hero";
}) {
  const baseId = useId().replace(/:/g, "");
  const ids = {
    glow: `${baseId}g`,
    barGrad: `${baseId}b`,
    barDoneGrad: `${baseId}d`,
    panelGrad: `${baseId}p`,
    grid: `${baseId}r`,
  };
  const layerRef = useRef<SVGGElement>(null);
  const modeRef = useRef(mode);
  const restartRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    modeRef.current = mode;
    restartRef.current?.();
  }, [mode]);

  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frameId = 0;
    let started = performance.now();
    const draw = (now: number) => {
      const scene = sceneAt(modeRef.current, now - started, reduce.matches);
      layer.innerHTML = markup(scene, ids);
      const live = !reduce.matches && modeRef.current !== "done";
      frameId = live ? requestAnimationFrame(draw) : 0;
    };
    const restart = () => {
      started = performance.now();
      if (!frameId) frameId = requestAnimationFrame(draw);
    };
    restartRef.current = restart;
    restart();
    reduce.addEventListener("change", restart);
    return () => {
      restartRef.current = null;
      reduce.removeEventListener("change", restart);
      if (frameId) cancelAnimationFrame(frameId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseId]);

  useEffect(() => {
    if (mode === "submit" || mode === "network" || mode === "wallet" || mode === "demo") {
      const layer = layerRef.current;
      if (layer) layer.dataset.mode = mode;
    }
  }, [mode]);

  const frameClass =
    frame === "hero"
      ? "aspect-[5/4] bg-transparent"
      : "aspect-[2/1] overflow-hidden rounded-xl border border-white/[0.08] bg-[#070b13] shadow-[inset_0_1px_0_rgb(255_255_255/0.05)]";

  return (
    <div className={`relative ${frameClass}`} aria-hidden="true">
      <svg className="block h-full w-full" viewBox="0 0 640 512" preserveAspectRatio="xMidYMid slice">
        <defs>
          <filter id={ids.glow} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="20" />
          </filter>
          <linearGradient id={ids.barGrad} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#2563eb" />
            <stop offset="65%" stopColor="#3b82f6" />
            <stop offset="100%" stopColor="#38bdf8" />
          </linearGradient>
          <linearGradient id={ids.barDoneGrad} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#2563eb" />
            <stop offset="55%" stopColor="#0ea5e9" />
            <stop offset="100%" stopColor="#34d399" />
          </linearGradient>
          <linearGradient id={ids.panelGrad} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#131c2c" />
            <stop offset="100%" stopColor="#0b101b" />
          </linearGradient>
          <pattern id={ids.grid} width="24" height="24" patternUnits="userSpaceOnUse">
            <circle cx="12" cy="12" r="0.9" fill="#94a3b8" fillOpacity="0.16" />
          </pattern>
        </defs>
        <rect x="0" y="0" width="640" height="512" fill={`url(#${ids.grid})`} opacity="0.65" />
        <g ref={layerRef} />
      </svg>
    </div>
  );
}
