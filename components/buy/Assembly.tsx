"use client";

import { useEffect, useId, useRef } from "react";

export type AssemblyMode = "demo" | "wallet" | "submit" | "network" | "done";

const COBALT = "#3b82f6";
const SKY = "#60a5fa";
const CYAN = "#38bdf8";
const EMERALD = "#34d399";
const SLATE_BORDER = "#1e293b";
const SLATE_LINE = "#253247";
const SLATE_BRIGHT = "#64748b";
const SLATE_INK = "#e2e8f0";
const PANEL_BG = "#0d131f";
const PANEL_INNER = "#090e18";

const CY = 256;
const WALLET = { x: 46, y: CY - 64, w: 148, h: 128, portX: 194, portY: CY };
const RELAY = { x: 292, y: CY, r: 24, outerR: 34 };
const BLADE = { x: 410, w: 184, h: 38, gap: 14 };
const STACK_H = BLADE.h * 4 + BLADE.gap * 3;
const STACK_TOP = CY - STACK_H / 2;
const TRACK_X = BLADE.x + 30;
const TRACK_W = BLADE.w - 46;
const TRACK_H = 12;

const REST = 800;
const STAGGER = 360;
const DURATION = 1620;
const FLOW = STAGGER * 3 + DURATION;
const HOLD = 1700;
const RESET = 900;
const CYCLE = REST + FLOW + HOLD + RESET;

const BLADE_INDICES = [0, 1, 2, 3] as const;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeInOutCubic = (t: number) =>
  t < 0.5 ? 4 * t ** 3 : 1 - ((-2 * t + 2) ** 3) / 2;
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

function mixHex(start: string, end: string, amount: number) {
  const t = clamp(amount, 0, 1);
  const channel = (hex: string, offset: number) =>
    Number.parseInt(hex.slice(offset, offset + 2), 16);
  const blend = (offset: number) =>
    Math.round(lerp(channel(start, offset), channel(end, offset), t));
  return `#${[1, 3, 5].map((o) => blend(o).toString(16).padStart(2, "0")).join("")}`;
}

/** Bottom-up blade Y so index 0 is bottom blade, index 3 is top blade. */
const bladeY = (index: number) => STACK_TOP + (3 - index) * (BLADE.h + BLADE.gap);
const bladeCy = (index: number) => bladeY(index) + BLADE.h / 2;

function lanePathD(bladeIndex: number) {
  const y = bladeCy(bladeIndex);
  return `M ${(RELAY.x + RELAY.r - 2).toFixed(1)} ${CY} C ${(RELAY.x + 68).toFixed(1)} ${CY}, ${(BLADE.x - 46).toFixed(1)} ${y.toFixed(1)}, ${BLADE.x} ${y.toFixed(1)}`;
}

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

type PacketState = {
  progress: number;
  opacity: number;
};

type Scene = {
  fills: [number, number, number, number];
  packets: [PacketState, PacketState, PacketState, PacketState];
  laneOpacity: [number, number, number, number];
  walletGlow: number;
  rippleR: number;
  rippleOpacity: number;
  relayAngle: number;
  relayEnergy: number;
  /** 0 = cobalt/sky palette, 1 = settled emerald completion (only in "done" mode). */
  doneMix: number;
  sweepY: number;
  sweepOpacity: number;
};

const EMPTY_PACKETS: [PacketState, PacketState, PacketState, PacketState] = [
  { progress: 0, opacity: 0 },
  { progress: 0, opacity: 0 },
  { progress: 0, opacity: 0 },
  { progress: 0, opacity: 0 },
];

function sceneAt(mode: AssemblyMode, elapsed: number, reduce: boolean): Scene {
  if (reduce) {
    const full = mode === "done" || mode === "demo";
    const f = full ? 1 : mode === "network" ? 0.92 : mode === "submit" ? 0.55 : 0.08;
    const lane = full ? 0.5 : 0.18;
    return {
      fills: [f, f, f, f],
      packets: EMPTY_PACKETS,
      laneOpacity: [lane, lane, lane, lane],
      walletGlow: mode === "wallet" ? 0.75 : 0.4,
      rippleR: 10,
      rippleOpacity: 0,
      relayAngle: 78.2,
      relayEnergy: full ? 0.65 : 0.35,
      doneMix: mode === "done" ? 1 : 0,
      sweepY: STACK_TOP,
      sweepOpacity: 0,
    };
  }

  // Strictly monotonic angular velocity — never jumps across phase transitions.
  const relayAngle = (elapsed * 0.018) % 360;

  if (mode === "done") {
    return {
      fills: [1, 1, 1, 1],
      packets: EMPTY_PACKETS,
      laneOpacity: [0.55, 0.55, 0.55, 0.55],
      walletGlow: 0.45,
      rippleR: 10,
      rippleOpacity: 0,
      // Center the two outer arcs at 12 o'clock & 6 o'clock, clear of the horizontal conduits.
      relayAngle: 78.2,
      relayEnergy: 0.75,
      doneMix: 1,
      sweepY: STACK_TOP,
      sweepOpacity: 0,
    };
  }

  if (mode === "wallet") {
    const wave = (elapsed % 2400) / 2400;
    const pulse = 0.45 + 0.35 * (0.5 - 0.5 * Math.cos(wave * Math.PI * 2));
    return {
      fills: [0.06, 0.06, 0.06, 0.06],
      packets: EMPTY_PACKETS,
      laneOpacity: [0.14, 0.14, 0.14, 0.14],
      walletGlow: pulse,
      rippleR: lerp(10, 44, easeOutCubic(wave)),
      rippleOpacity: Math.sin(wave * Math.PI) * 0.4 * (1 - wave * 0.5),
      relayAngle,
      relayEnergy: 0.28 + 0.12 * pulse,
      doneMix: 0,
      sweepY: STACK_TOP,
      sweepOpacity: 0,
    };
  }

  if (mode === "submit") {
    const period = 1600;
    const packets: PacketState[] = [];
    const fills: number[] = [];
    const laneOpacity: number[] = [];
    let relayHit = 0;

    for (let idx = 0; idx < 4; idx += 1) {
      const phase = ((elapsed + idx * 400) % period) / period;
      const travel = clamp(phase / 0.84, 0, 1);
      const opacity = phase < 0.84 ? Math.sin(travel * Math.PI) : 0;
      packets.push({ progress: travel, opacity });
      const nearRelay = opacity * (1 - clamp(Math.abs(travel - 0.34) / 0.18, 0, 1));
      relayHit = Math.max(relayHit, nearRelay);
      const fill = 0.52 + 0.34 * (0.5 + 0.5 * Math.sin(elapsed / 680 - idx * 0.7));
      fills.push(fill);
      laneOpacity.push(0.24 + 0.35 * opacity + 0.15 * fill);
    }

    const wave = (elapsed % 1600) / 1600;
    return {
      fills: fills as [number, number, number, number],
      packets: packets as [PacketState, PacketState, PacketState, PacketState],
      laneOpacity: laneOpacity as [number, number, number, number],
      walletGlow: 0.65,
      rippleR: lerp(10, 36, easeOutCubic(wave)),
      rippleOpacity: Math.sin(wave * Math.PI) * 0.32 * (1 - wave * 0.5),
      relayAngle: (elapsed * 0.036) % 360,
      relayEnergy: 0.45 + 0.35 * relayHit,
      doneMix: 0,
      sweepY: STACK_TOP,
      sweepOpacity: 0,
    };
  }

  if (mode === "network") {
    const p = (elapsed % 2200) / 2200;
    const sweepY = lerp(STACK_TOP + STACK_H + 8, STACK_TOP - 8, easeInOutCubic(p));
    const sweepOpacity = Math.sin(p * Math.PI) * 0.65;
    const pulse = 0.5 + 0.5 * Math.sin(p * Math.PI * 2);
    return {
      fills: [0.92, 0.92, 0.92, 0.92],
      packets: EMPTY_PACKETS,
      laneOpacity: [0.48, 0.48, 0.48, 0.48],
      walletGlow: 0.4,
      rippleR: 10,
      rippleOpacity: 0,
      relayAngle: (elapsed * 0.04) % 360,
      relayEnergy: 0.55 + 0.25 * pulse,
      doneMix: 0,
      sweepY,
      sweepOpacity,
    };
  }

  // "demo" — continuous hero loop strictly in cobalt/sky palette (zero green/blue jumps)
  const t = elapsed % CYCLE;

  if (t < REST) {
    const p = t / REST;
    return {
      fills: [0, 0, 0, 0],
      packets: EMPTY_PACKETS,
      laneOpacity: [0.14, 0.14, 0.14, 0.14],
      walletGlow: 0.35 + 0.22 * (0.5 - 0.5 * Math.cos(p * Math.PI * 2)),
      rippleR: lerp(10, 40, easeOutCubic(p)),
      rippleOpacity: Math.sin(p * Math.PI) * 0.32 * (1 - p * 0.45),
      relayAngle,
      relayEnergy: 0.3,
      doneMix: 0,
      sweepY: STACK_TOP,
      sweepOpacity: 0,
    };
  }

  if (t < REST + FLOW) {
    const motion = t - REST;
    const flowP = motion / FLOW;
    const fills: number[] = [];
    const packets: PacketState[] = [];
    const laneOpacity: number[] = [];
    let relayHit = 0;

    for (let index = 0; index < 4; index += 1) {
      const local = motion - index * STAGGER;
      if (local <= 0) {
        fills.push(0);
        packets.push({ progress: 0, opacity: 0 });
        laneOpacity.push(0.14);
        continue;
      }
      if (local >= DURATION) {
        fills.push(1);
        packets.push({ progress: 1, opacity: 0 });
        laneOpacity.push(0.5);
        continue;
      }
      const u = local / DURATION;
      const travelEnd = 0.68;
      const travel = clamp(u / travelEnd, 0, 1);
      const packetOpacity = u < travelEnd ? Math.sin(travel * Math.PI) : 0;
      const nearRelay = packetOpacity * (1 - clamp(Math.abs(travel - 0.34) / 0.18, 0, 1));
      relayHit = Math.max(relayHit, nearRelay);

      const fill = u <= 0.54 ? 0 : easeInOutCubic((u - 0.54) / 0.46);
      fills.push(fill);
      packets.push({ progress: travel, opacity: packetOpacity });
      laneOpacity.push(0.14 + 0.36 * fill + 0.34 * packetOpacity);
    }

    const avgFill = (fills[0] + fills[1] + fills[2] + fills[3]) / 4;
    return {
      fills: fills as [number, number, number, number],
      packets: packets as [PacketState, PacketState, PacketState, PacketState],
      laneOpacity: laneOpacity as [number, number, number, number],
      walletGlow: 0.35 + 0.25 * Math.sin(flowP * Math.PI),
      rippleR: 10,
      rippleOpacity: 0,
      relayAngle,
      relayEnergy: 0.3 + 0.25 * avgFill + 0.32 * relayHit,
      doneMix: 0,
      sweepY: STACK_TOP,
      sweepOpacity: 0,
    };
  }

  if (t < REST + FLOW + HOLD) {
    const holdP = (t - (REST + FLOW)) / HOLD;
    return {
      fills: [1, 1, 1, 1],
      packets: EMPTY_PACKETS,
      laneOpacity: [0.5, 0.5, 0.5, 0.5],
      walletGlow: 0.35,
      rippleR: 10,
      rippleOpacity: 0,
      relayAngle,
      relayEnergy: 0.55 + 0.16 * Math.sin(holdP * Math.PI),
      doneMix: 0,
      sweepY: STACK_TOP,
      sweepOpacity: 0,
    };
  }

  // Smooth symmetric drain back to t = 0
  const resetP = clamp((t - (REST + FLOW + HOLD)) / RESET, 0, 1);
  const level = 1 - easeInOutCubic(resetP);
  const lane = 0.14 + 0.36 * level;
  return {
    fills: [level, level, level, level],
    packets: EMPTY_PACKETS,
    laneOpacity: [lane, lane, lane, lane],
    walletGlow: 0.35,
    rippleR: 10,
    rippleOpacity: 0,
    relayAngle,
    relayEnergy: 0.3 + 0.25 * level,
    doneMix: 0,
    sweepY: STACK_TOP,
    sweepOpacity: 0,
  };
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
  const rackGlowRef = useRef<SVGRectElement>(null);
  const inputLineRef = useRef<SVGLineElement>(null);
  const laneRefs = useRef<(SVGPathElement | null)[]>([]);
  const rippleRef = useRef<SVGCircleElement>(null);
  const walletCardRef = useRef<SVGRectElement>(null);
  const walletDotRef = useRef<SVGCircleElement>(null);
  const walletClaspRef = useRef<SVGCircleElement>(null);
  const walletPortRingRef = useRef<SVGCircleElement>(null);
  const walletPortCoreRef = useRef<SVGCircleElement>(null);
  const relayGlowRef = useRef<SVGCircleElement>(null);
  const relayOrbitRef = useRef<SVGGElement>(null);
  const relayOrbitArcRef = useRef<SVGCircleElement>(null);
  const relayHubRef = useRef<SVGCircleElement>(null);
  const relayIdleGroupRef = useRef<SVGGElement>(null);
  const relayIdleRingRef = useRef<SVGCircleElement>(null);
  const relayIdleCoreRef = useRef<SVGCircleElement>(null);
  const relayCheckRef = useRef<SVGPathElement>(null);
  const packetOuterRefs = useRef<(SVGPolylineElement | null)[]>([]);
  const packetInnerRefs = useRef<(SVGPolylineElement | null)[]>([]);
  const packetHaloRefs = useRef<(SVGCircleElement | null)[]>([]);
  const packetCoreRefs = useRef<(SVGCircleElement | null)[]>([]);
  const bladeCardRefs = useRef<(SVGRectElement | null)[]>([]);
  const bladeNotchRefs = useRef<(SVGCircleElement | null)[]>([]);
  const bladeLedRefs = useRef<(SVGCircleElement | null)[]>([]);
  const bladeBarBlueRefs = useRef<(SVGRectElement | null)[]>([]);
  const bladeBarDoneRefs = useRef<(SVGRectElement | null)[]>([]);
  const bladeSparkRefs = useRef<(SVGRectElement | null)[]>([]);
  const sweepLineRef = useRef<SVGLineElement>(null);

  const modeRef = useRef(mode);
  const restartRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    modeRef.current = mode;
    if (layerRef.current) layerRef.current.dataset.mode = mode;
    restartRef.current?.();
  }, [mode]);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frameId = 0;
    let started = performance.now();

    const applyScene = (scene: Scene) => {
      const accent = mixHex(COBALT, EMERALD, scene.doneMix);
      const bright = mixHex(SKY, EMERALD, scene.doneMix);
      const avgFill = (scene.fills[0] + scene.fills[1] + scene.fills[2] + scene.fills[3]) / 4;

      if (rackGlowRef.current) {
        rackGlowRef.current.setAttribute("fill", accent);
        rackGlowRef.current.setAttribute("opacity", (Math.max(scene.doneMix, avgFill) * 0.18).toFixed(3));
      }

      if (inputLineRef.current) {
        inputLineRef.current.setAttribute("stroke", accent);
        inputLineRef.current.setAttribute(
          "opacity",
          clamp(0.24 + scene.relayEnergy * 0.55, 0.24, 0.85).toFixed(3),
        );
      }

      for (let i = 0; i < 4; i += 1) {
        const lane = laneRefs.current[i];
        if (lane) {
          lane.setAttribute("stroke", accent);
          lane.setAttribute("opacity", clamp(scene.laneOpacity[i], 0.08, 0.88).toFixed(3));
        }
      }

      if (rippleRef.current) {
        rippleRef.current.setAttribute("r", scene.rippleR.toFixed(1));
        rippleRef.current.setAttribute("opacity", scene.rippleOpacity.toFixed(3));
      }

      const walletBorder = mixHex(SLATE_BORDER, bright, scene.walletGlow * 0.48);
      walletCardRef.current?.setAttribute("stroke", walletBorder);
      if (walletDotRef.current) {
        walletDotRef.current.setAttribute("fill", accent);
        walletDotRef.current.setAttribute("opacity", (0.55 + scene.walletGlow * 0.45).toFixed(3));
      }
      if (walletClaspRef.current) {
        walletClaspRef.current.setAttribute("fill", bright);
        walletClaspRef.current.setAttribute("opacity", (0.55 + scene.walletGlow * 0.45).toFixed(3));
      }
      walletPortRingRef.current?.setAttribute("stroke", bright);
      if (walletPortCoreRef.current) {
        walletPortCoreRef.current.setAttribute("fill", bright);
        walletPortCoreRef.current.setAttribute("opacity", (0.5 + scene.walletGlow * 0.5).toFixed(3));
      }

      if (relayGlowRef.current) {
        relayGlowRef.current.setAttribute("fill", bright);
        relayGlowRef.current.setAttribute("opacity", (scene.relayEnergy * 0.16).toFixed(3));
      }
      relayOrbitRef.current?.setAttribute(
        "transform",
        `rotate(${scene.relayAngle.toFixed(2)} ${RELAY.x} ${RELAY.y})`,
      );
      if (relayOrbitArcRef.current) {
        relayOrbitArcRef.current.setAttribute("stroke", bright);
        relayOrbitArcRef.current.setAttribute(
          "opacity",
          (0.4 + scene.relayEnergy * 0.55).toFixed(3),
        );
      }
      relayHubRef.current?.setAttribute(
        "stroke",
        mixHex("#334155", bright, scene.relayEnergy * 0.72),
      );
      if (relayIdleGroupRef.current) {
        relayIdleGroupRef.current.setAttribute("opacity", (1 - scene.doneMix).toFixed(3));
      }
      if (relayIdleRingRef.current) {
        relayIdleRingRef.current.setAttribute("stroke", bright);
        relayIdleRingRef.current.setAttribute(
          "opacity",
          (0.32 + scene.relayEnergy * 0.5).toFixed(3),
        );
      }
      if (relayIdleCoreRef.current) {
        relayIdleCoreRef.current.setAttribute("fill", bright);
        relayIdleCoreRef.current.setAttribute(
          "opacity",
          (0.55 + scene.relayEnergy * 0.45).toFixed(3),
        );
      }
      relayCheckRef.current?.setAttribute("opacity", scene.doneMix.toFixed(3));

      const packetTone = modeRef.current === "submit" ? CYAN : SKY;
      for (let i = 0; i < 4; i += 1) {
        const packet = scene.packets[i];
        const outer = packetOuterRefs.current[i];
        const inner = packetInnerRefs.current[i];
        const halo = packetHaloRefs.current[i];
        const core = packetCoreRefs.current[i];
        if (!outer || !inner || !halo || !core) continue;

        if (packet.opacity <= 0.005) {
          outer.setAttribute("opacity", "0");
          inner.setAttribute("opacity", "0");
          halo.setAttribute("opacity", "0");
          core.setAttribute("opacity", "0");
          continue;
        }

        const pts: string[] = [];
        for (let s = 0; s <= 6; s += 1) {
          const sampleT = clamp(packet.progress - (s / 6) * 0.11, 0, 1);
          const [px, py] = lanePoint(i, sampleT);
          pts.push(`${px.toFixed(1)},${py.toFixed(1)}`);
        }
        const [hx, hy] = lanePoint(i, packet.progress);

        outer.setAttribute("points", pts.join(" "));
        outer.setAttribute("stroke", packetTone);
        outer.setAttribute("opacity", (packet.opacity * 0.36).toFixed(3));

        inner.setAttribute("points", pts.slice(0, 4).join(" "));
        inner.setAttribute("opacity", (packet.opacity * 0.85).toFixed(3));

        halo.setAttribute("cx", hx.toFixed(1));
        halo.setAttribute("cy", hy.toFixed(1));
        halo.setAttribute("fill", packetTone);
        halo.setAttribute("opacity", (packet.opacity * 0.45).toFixed(3));

        core.setAttribute("cx", hx.toFixed(1));
        core.setAttribute("cy", hy.toFixed(1));
        core.setAttribute("opacity", packet.opacity.toFixed(3));
      }

      for (let i = 0; i < 4; i += 1) {
        const fill = clamp(scene.fills[i], 0, 1);
        const barW = TRACK_W * fill;
        const borderColor = mixHex(SLATE_BORDER, bright, fill * 0.55);
        const notchStroke = mixHex(SLATE_LINE, bright, clamp(fill * 2.5, 0, 1));
        const ledColor = mixHex(
          SLATE_BRIGHT,
          mixHex(SKY, EMERALD, scene.doneMix),
          clamp(fill * 1.4, 0, 1),
        );

        bladeCardRefs.current[i]?.setAttribute("stroke", borderColor);
        bladeNotchRefs.current[i]?.setAttribute("stroke", notchStroke);

        const led = bladeLedRefs.current[i];
        if (led) {
          led.setAttribute("fill", ledColor);
          led.setAttribute("opacity", (0.45 + 0.55 * clamp(fill * 1.5, 0, 1)).toFixed(3));
        }

        const blueBar = bladeBarBlueRefs.current[i];
        const doneBar = bladeBarDoneRefs.current[i];
        if (blueBar) {
          blueBar.setAttribute("width", barW.toFixed(2));
          blueBar.setAttribute("opacity", ((1 - scene.doneMix) * clamp(barW / 4, 0, 1)).toFixed(3));
        }
        if (doneBar) {
          doneBar.setAttribute("width", barW.toFixed(2));
          doneBar.setAttribute("opacity", (scene.doneMix * clamp(barW / 4, 0, 1)).toFixed(3));
        }

        const spark = bladeSparkRefs.current[i];
        if (spark) {
          // Smooth bell fade for leading-edge highlight so it never snaps on or off
          const sparkFade =
            fill > 0.04 && fill < 0.99
              ? Math.sin(clamp((fill - 0.04) / 0.95, 0, 1) * Math.PI) * 0.65 * (1 - scene.doneMix)
              : 0;
          spark.setAttribute("x", (TRACK_X + Math.max(0, barW - 3)).toFixed(1));
          spark.setAttribute("opacity", sparkFade.toFixed(3));
        }
      }

      if (sweepLineRef.current) {
        sweepLineRef.current.setAttribute("y1", scene.sweepY.toFixed(1));
        sweepLineRef.current.setAttribute("y2", scene.sweepY.toFixed(1));
        sweepLineRef.current.setAttribute("opacity", scene.sweepOpacity.toFixed(3));
      }
    };

    const draw = (now: number) => {
      const scene = sceneAt(modeRef.current, now - started, reduce.matches);
      applyScene(scene);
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
  }, []);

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

        <g ref={layerRef} data-mode={mode}>
          {/* Ambient backlight behind validator rack */}
          <rect
            ref={rackGlowRef}
            x={BLADE.x - 16}
            y={STACK_TOP - 16}
            width={BLADE.w + 32}
            height={STACK_H + 32}
            rx="32"
            fill={COBALT}
            opacity="0"
            filter={`url(#${ids.glow})`}
          />

          {/* Input conduit (Wallet -> Relay) */}
          <line
            x1={WALLET.portX}
            y1={CY}
            x2={RELAY.x - RELAY.r}
            y2={CY}
            stroke={SLATE_LINE}
            strokeWidth="2"
            strokeLinecap="round"
          />
          <line
            ref={inputLineRef}
            x1={WALLET.portX}
            y1={CY}
            x2={RELAY.x - RELAY.r}
            y2={CY}
            stroke={COBALT}
            strokeWidth="1.5"
            strokeLinecap="round"
            opacity="0.35"
          />

          {/* Curved optical distribution lanes (Relay -> 4 Validator Blades) */}
          {BLADE_INDICES.map((i) => {
            const d = lanePathD(i);
            return (
              <g key={`lane-${i}`}>
                <path d={d} fill="none" stroke={SLATE_LINE} strokeWidth="1.8" strokeLinecap="round" />
                <path
                  ref={(el) => {
                    laneRefs.current[i] = el;
                  }}
                  d={d}
                  fill="none"
                  stroke={COBALT}
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  opacity="0.14"
                />
              </g>
            );
          })}

          {/* Wallet emission ripple */}
          <circle
            ref={rippleRef}
            cx={WALLET.portX}
            cy={WALLET.portY}
            r="10"
            fill="none"
            stroke={SKY}
            strokeWidth="1.25"
            opacity="0"
          />

          {/* Left module: Wallet / Signer Card (clean, no fluctuating bottom bar) */}
          <rect
            ref={walletCardRef}
            x={WALLET.x}
            y={WALLET.y}
            width={WALLET.w}
            height={WALLET.h}
            rx="20"
            fill={`url(#${ids.panelGrad})`}
            stroke={SLATE_BORDER}
            strokeWidth="1.25"
          />
          <line
            x1={WALLET.x + 22}
            y1={WALLET.y + 0.75}
            x2={WALLET.x + WALLET.w - 22}
            y2={WALLET.y + 0.75}
            stroke="#ffffff"
            strokeOpacity="0.14"
            strokeWidth="1"
          />
          <circle ref={walletDotRef} cx={WALLET.x + 20} cy={WALLET.y + 20} r="3" fill={COBALT} opacity="0.7" />
          <rect x={WALLET.x + 30} y={WALLET.y + 18} width="38" height="4" rx="2" fill="#334155" />
          <rect x={WALLET.x + WALLET.w - 34} y={WALLET.y + 18} width="16" height="4" rx="2" fill="#1e293b" />

          {/* Centered fine-line wallet icon */}
          <g
            transform={`translate(${WALLET.x + 48} ${WALLET.y + 46}) scale(2.2)`}
            fill="none"
            stroke={SLATE_INK}
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" />
            <path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
          </g>
          <circle ref={walletClaspRef} cx={WALLET.x + 87.5} cy={WALLET.y + 77} r="2.4" fill={SKY} opacity="0.75" />

          {/* Output port node on wallet right edge */}
          <circle
            ref={walletPortRingRef}
            cx={WALLET.portX}
            cy={WALLET.portY}
            r="5.5"
            fill={PANEL_BG}
            stroke={SKY}
            strokeWidth="1.6"
          />
          <circle ref={walletPortCoreRef} cx={WALLET.portX} cy={WALLET.portY} r="2.2" fill={SKY} opacity="0.7" />

          {/* Central Synchronizer / Relay Hub */}
          <circle
            ref={relayGlowRef}
            cx={RELAY.x}
            cy={RELAY.y}
            r={RELAY.outerR + 8}
            fill={SKY}
            opacity="0.06"
            filter={`url(#${ids.glow})`}
          />
          <g ref={relayOrbitRef}>
            <circle
              cx={RELAY.x}
              cy={RELAY.y}
              r={RELAY.outerR}
              fill="none"
              stroke={SLATE_LINE}
              strokeWidth="1.25"
              strokeDasharray="5 6.87"
              strokeDashoffset="-4.5"
            />
            <circle
              ref={relayOrbitArcRef}
              cx={RELAY.x}
              cy={RELAY.y}
              r={RELAY.outerR}
              fill="none"
              stroke={SKY}
              strokeWidth="1.35"
              strokeDasharray="14 92.81"
              strokeLinecap="round"
              opacity="0.65"
            />
          </g>
          <circle
            ref={relayHubRef}
            cx={RELAY.x}
            cy={RELAY.y}
            r={RELAY.r}
            fill={PANEL_BG}
            stroke="#334155"
            strokeWidth="1.5"
          />
          <g ref={relayIdleGroupRef} opacity="1">
            <circle
              ref={relayIdleRingRef}
              cx={RELAY.x}
              cy={RELAY.y}
              r="8.5"
              fill="none"
              stroke={SKY}
              strokeWidth="1.3"
              opacity="0.5"
            />
            <circle ref={relayIdleCoreRef} cx={RELAY.x} cy={RELAY.y} r="3.6" fill={SKY} opacity="0.75" />
          </g>
          <path
            ref={relayCheckRef}
            d={`M ${RELAY.x - 7.5} ${RELAY.y + 0.5} L ${RELAY.x - 2} ${RELAY.y + 6} L ${RELAY.x + 8.5} ${RELAY.y - 5.5}`}
            fill="none"
            stroke={EMERALD}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0"
          />

          {/* Persistent comet packets (updated in place without DOM churn) */}
          {BLADE_INDICES.map((i) => (
            <g key={`packet-${i}`}>
              <polyline
                ref={(el) => {
                  packetOuterRefs.current[i] = el;
                }}
                points="0,0"
                fill="none"
                stroke={SKY}
                strokeWidth="4"
                strokeLinecap="round"
                opacity="0"
              />
              <polyline
                ref={(el) => {
                  packetInnerRefs.current[i] = el;
                }}
                points="0,0"
                fill="none"
                stroke="#e0f2fe"
                strokeWidth="2"
                strokeLinecap="round"
                opacity="0"
              />
              <circle
                ref={(el) => {
                  packetHaloRefs.current[i] = el;
                }}
                cx="0"
                cy="0"
                r="4.2"
                fill={SKY}
                opacity="0"
              />
              <circle
                ref={(el) => {
                  packetCoreRefs.current[i] = el;
                }}
                cx="0"
                cy="0"
                r="2.4"
                fill="#ffffff"
                opacity="0"
              />
            </g>
          ))}

          {/* Right module: 4 Validator Traffic Capacity Blades */}
          {BLADE_INDICES.map((i) => {
            const y = bladeY(i);
            const cy = bladeCy(i);
            const trackY = cy - TRACK_H / 2;
            return (
              <g key={`blade-${i}`}>
                <rect
                  ref={(el) => {
                    bladeCardRefs.current[i] = el;
                  }}
                  x={BLADE.x}
                  y={y}
                  width={BLADE.w}
                  height={BLADE.h}
                  rx="10"
                  fill={`url(#${ids.panelGrad})`}
                  stroke={SLATE_BORDER}
                  strokeWidth="1.25"
                />
                <circle
                  ref={(el) => {
                    bladeNotchRefs.current[i] = el;
                  }}
                  cx={BLADE.x}
                  cy={cy}
                  r="3.2"
                  fill={PANEL_BG}
                  stroke={SLATE_LINE}
                  strokeWidth="1.3"
                />
                <circle
                  ref={(el) => {
                    bladeLedRefs.current[i] = el;
                  }}
                  cx={BLADE.x + 16}
                  cy={cy}
                  r="3"
                  fill={SLATE_BRIGHT}
                  opacity="0.45"
                />
                <rect
                  x={TRACK_X}
                  y={trackY}
                  width={TRACK_W}
                  height={TRACK_H}
                  rx="4"
                  fill={PANEL_INNER}
                  stroke={SLATE_BORDER}
                  strokeWidth="0.9"
                />
                <rect
                  ref={(el) => {
                    bladeBarBlueRefs.current[i] = el;
                  }}
                  x={TRACK_X}
                  y={trackY}
                  width="0"
                  height={TRACK_H}
                  rx="4"
                  fill={`url(#${ids.barGrad})`}
                  opacity="0"
                />
                <rect
                  ref={(el) => {
                    bladeBarDoneRefs.current[i] = el;
                  }}
                  x={TRACK_X}
                  y={trackY}
                  width="0"
                  height={TRACK_H}
                  rx="4"
                  fill={`url(#${ids.barDoneGrad})`}
                  opacity="0"
                />
                <rect
                  ref={(el) => {
                    bladeSparkRefs.current[i] = el;
                  }}
                  x={TRACK_X}
                  y={trackY + 1}
                  width="3"
                  height={TRACK_H - 2}
                  rx="1.5"
                  fill="#ffffff"
                  opacity="0"
                />
              </g>
            );
          })}

          {/* Network confirmation scan wave */}
          <line
            ref={sweepLineRef}
            x1={BLADE.x - 6}
            y1={STACK_TOP}
            x2={BLADE.x + BLADE.w + 6}
            y2={STACK_TOP}
            stroke={CYAN}
            strokeWidth="2"
            strokeLinecap="round"
            opacity="0"
          />
        </g>
      </svg>
    </div>
  );
}
