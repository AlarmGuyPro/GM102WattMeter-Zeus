// SPDX-License-Identifier: GPL-2.0-or-later
// The display modes. Each takes the same live reading and draws it its own way.
// Adapted from the GM-102 Watt Meter desktop app's views; here every color is a
// Zeus design token.
import { useLayoutEffect, useRef, useState } from "react";
import type { MeterStatus } from "./api";
import { SWR_TICKS, arc, clamp01, fmtSwr, fmtWatts, levelColor, levelName, powerTicks, pt, swrLevel, swrPos, type Level } from "./geometry";
import { c } from "./styles";

export interface ViewProps {
  status: MeterStatus | null;
}

/** Forward power is drawn in the accent color, reflected power in the plain text color. */
const FWD = "var(--accent)";
const REFL = "var(--fg-1)";
const TRACK = "var(--line)";

function useReading(status: MeterStatus | null) {
  const r = status?.reading ?? null;
  const fFull = r?.forwardFullScale ?? 200;
  const rFull = r?.reflectedFullScale ?? 20;
  return {
    r,
    fFull,
    rFull,
    fwdFrac: clamp01((r?.forward ?? 0) / fFull),
    refFrac: clamp01((r?.reflected ?? 0) / rFull),
    peakFrac: r?.peakForward != null ? clamp01(r.peakForward / fFull) : null,
    swrFrac: r?.swr == null ? 0 : swrPos(r.swr),
    level: swrLevel(r?.swr),
    peakHold: status?.settings?.PT === 1,
  };
}

const returnLoss = (db: number | null | undefined) => (db == null ? "—" : db.toFixed(1));

/** The SWR level as a word with a shape beside it, so it never depends on color alone. */
function LevelText({ level }: { level: Level }) {
  return <span className={c("level")} data-level={level ?? "none"}>{levelName(level)}</span>;
}

/* ───────────────────────── Meters: round gauges ───────────────────────── */

function RoundGauge({ size, frac, ticks, value, unit, color, label, sub, peak }: {
  size: number; frac: number; ticks: { at: number; label: string }[]; value: string; unit: string;
  color: string; label: string; sub: React.ReactNode; peak?: number | null;
}) {
  const cx = size / 2, cy = size / 2 + 6, r = size / 2 - 26;
  const a = (f: number) => 210 - 240 * f;
  const big = size >= 300 ? 44 : 26;
  const [nx, ny] = pt(cx, cy, r - 14, a(frac));
  return (
    <section className={c("card", "gauge-card")} aria-label={label}>
      <div className={c("card-head")}><span className={c("label")}>{label}</span><span className={c("sub")}>{sub}</span></div>
      <svg viewBox={`0 0 ${size} ${size - 10}`} className={c("gauge-svg")} role="img" aria-label={`${label} ${value} ${unit}`}>
        <path d={arc(cx, cy, r, 210, -30)} fill="none" stroke={TRACK} strokeWidth={12} strokeLinecap="round" />
        {frac > 0.002 && <path d={arc(cx, cy, r, 210, a(frac))} fill="none" stroke={color} strokeWidth={12} strokeLinecap="round" />}
        {Array.from({ length: 21 }, (_, i) => {
          const major = i % 5 === 0;
          const [x0, y0] = pt(cx, cy, r - 12, a(i / 20));
          const [x1, y1] = pt(cx, cy, r - (major ? 22 : 17), a(i / 20));
          return <line key={i} x1={x0} y1={y0} x2={x1} y2={y1} stroke="var(--fg-2)" strokeWidth={major ? 1.6 : 1} opacity={major ? 1 : 0.55} />;
        })}
        {ticks.map((t) => {
          const [x, y] = pt(cx, cy, r - 36, a(t.at));
          return <text key={t.label} x={x} y={y + 4} textAnchor="middle" className={c("gauge-text")} fontSize={size < 260 ? 11 : 12} fill="var(--fg-2)">{t.label}</text>;
        })}
        {peak != null && peak > 0 && (() => {
          const [x0, y0] = pt(cx, cy, r + 8, a(peak)); const [x1, y1] = pt(cx, cy, r - 8, a(peak));
          return <line x1={x0} y1={y0} x2={x1} y2={y1} stroke="var(--fg-0)" strokeWidth={3} strokeLinecap="round" />;
        })()}
        <line x1={cx} y1={cy} x2={nx} y2={ny} stroke="var(--fg-0)" strokeWidth={3} strokeLinecap="round" className={c("needle")} />
        <circle cx={cx} cy={cy} r={8} fill="var(--bg-2)" stroke="var(--fg-0)" strokeWidth={3} />
        <text x={cx} y={cy + r * (size >= 300 ? 0.62 : 0.78)} textAnchor="middle" className={c("gauge-text")} fontSize={big} fontWeight={500} fill="var(--fg-0)">
          {value}<tspan fontSize={Math.round(big * 0.4)} fill="var(--fg-2)"> {unit}</tspan>
        </text>
      </svg>
    </section>
  );
}

export function MetersView({ status }: ViewProps) {
  const v = useReading(status);
  const { r } = v;
  return (
    <div className={c("meters")}>
      <RoundGauge size={330} frac={v.fwdFrac} ticks={powerTicks(v.fFull)} value={fmtWatts(r?.forward, v.fFull)} unit="W"
                  color={FWD} label="Forward" sub={`Peak ${fmtWatts(r?.peakForward, v.fFull)} W`} peak={v.peakFrac} />
      <div className={c("meters-side")}>
        <div className={c("meters-pair")}>
          <RoundGauge size={210} frac={v.refFrac} ticks={[{ at: 0, label: "0" }, { at: 0.5, label: `${v.rFull / 2}` }, { at: 1, label: `${v.rFull}` }]}
                      value={fmtWatts(r?.reflected, v.rFull)} unit="W" color={REFL} label="Reflected" sub={`${v.rFull} W Scale`} />
          <RoundGauge size={210} frac={v.swrFrac} ticks={SWR_TICKS.filter((t) => t.label !== "1.5")} value={fmtSwr(r?.swr)} unit=":1"
                      color={levelColor(v.level)} label="SWR" sub={<LevelText level={v.level} />} />
        </div>
        <section className={c("card", "stats")}>
          <Stat label="Net Power" value={fmtWatts(r?.net, v.fFull)} unit="W" />
          <Stat label="Return Loss" value={returnLoss(r?.returnLossDb)} unit="dB" />
          <Stat label="Reading" text={v.peakHold ? "Peak Hold" : "Normal"} />
        </section>
      </div>
    </div>
  );
}

function Stat({ label, value, unit, text }: { label: string; value?: string; unit?: string; text?: string }) {
  return (
    <div>
      <div className={c("stat-label")}>{label}</div>
      {text ? <div className={c("stat-text")}>{text}</div>
        : <div className={c("stat-value", "mono")}>{value} <span className={c("unit")}>{unit}</span></div>}
    </div>
  );
}

/* ───────────────────────── Bar graphs: segmented bars ───────────────────────── */

const SEGMENTS = 40;

function SegBar({ name, value, unit, sub, frac, color, ticks, peak, zones }: {
  name: string; value: string; unit: string; sub: React.ReactNode; frac: number; color?: string;
  ticks: { at: number; label: string }[]; peak?: number | null; zones?: boolean;
}) {
  const on = Math.round(frac * SEGMENTS);
  const peakSeg = peak != null && peak > 0 ? Math.max(0, Math.round(peak * SEGMENTS) - 1) : -1;
  return (
    <section className={c("card", "bar-card")} aria-label={name}>
      <div>
        <div className={c("label")}>{name}</div>
        <div className={c("bar-value", "mono")}>{value}<span className={c("unit")}>{unit}</span></div>
        <div className={c("sub")}>{sub}</div>
      </div>
      <div>
        <div className={c("segs")} role="meter" aria-label={name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(frac * 100)} aria-valuetext={`${value}${unit}`}>
          {Array.from({ length: SEGMENTS }, (_, i) => {
            const f = (i + 0.5) / SEGMENTS;
            const zoneColor = zones ? levelColor(f < swrPos(1.5) ? "good" : f < swrPos(2) ? "warn" : "bad") : color!;
            const lit = i < on;
            const isPeak = i === peakSeg && !lit;
            return <span key={i} style={{
              background: lit ? zoneColor : isPeak ? "var(--fg-0)" : zones ? zoneColor : TRACK,
              opacity: lit || isPeak ? 1 : zones ? 0.22 : 1,
            }} />;
          })}
        </div>
        <div className={c("ticks")}>
          {ticks.map((t) => <span key={t.label} style={{ left: `${t.at * 100}%` }}>{t.label}</span>)}
        </div>
      </div>
    </section>
  );
}

export function BarsView({ status }: ViewProps) {
  const v = useReading(status);
  const { r } = v;
  return (
    <div className={c("bars-view")}>
      <SegBar name="Forward" value={fmtWatts(r?.forward, v.fFull)} unit=" W" sub={`Peak ${fmtWatts(r?.peakForward, v.fFull)} W · ${v.fFull} W Scale`}
              frac={v.fwdFrac} color={FWD} ticks={powerTicks(v.fFull)} peak={v.peakFrac} />
      <SegBar name="Reflected" value={fmtWatts(r?.reflected, v.rFull)} unit=" W" sub={`${v.rFull} W Scale`}
              frac={v.refFrac} color={REFL} ticks={powerTicks(v.rFull)} />
      <SegBar name="SWR" value={fmtSwr(r?.swr)} unit=":1" sub={<><LevelText level={v.level} /> · Return Loss {returnLoss(r?.returnLossDb)} dB</>}
              frac={v.swrFrac} ticks={SWR_TICKS} zones />
    </div>
  );
}

/* ───────────────────────── Strip: the essentials, for a very small panel ───────────────────────── */

export function StripView({ status }: ViewProps) {
  const v = useReading(status);
  const { r } = v;
  return (
    <div className={c("strip")}>
      <section className={c("strip-cell")} aria-label={`Forward ${fmtWatts(r?.forward, v.fFull)} watts`}>
        <span className={c("label")}>Forward</span>
        <span className={c("strip-value", "mono")}>{fmtWatts(r?.forward, v.fFull)}<span className={c("unit")}> W</span></span>
        <span className={c("strip-bar")} aria-hidden><span style={{ width: `${v.fwdFrac * 100}%`, background: FWD }} /></span>
      </section>
      <section className={c("strip-cell")} aria-label={`SWR ${fmtSwr(r?.swr)}, ${levelName(v.level)}`}>
        <span className={c("label")}>SWR · <LevelText level={v.level} /></span>
        <span className={c("strip-value", "mono")}>{fmtSwr(r?.swr)}</span>
        <span className={c("strip-bar")} aria-hidden><span style={{ width: `${v.swrFrac * 100}%`, background: levelColor(v.level) }} /></span>
      </section>
    </div>
  );
}

/* ───────────────────────── Fit: scale a view to fill the space it's given ───────────────────────── */

/**
 * Lays its children out at a fixed design width, then scales the result to fit
 * the available width and height. So the meters grow and shrink with the panel
 * and nothing scrolls. `wide` is used for landscape space, `narrow` (a stacked
 * layout) for portrait space. With `fitHeight` off (a host box that has no
 * height of its own) only the width is fitted.
 */
export function FitStage({ wide, narrow, fitHeight = true, children }: { wide: number; narrow: number; fitHeight?: boolean; children: React.ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [contentHeight, setContentHeight] = useState(0);
  useLayoutEffect(() => {
    const o = outer.current, i = inner.current;
    if (!o || !i) return;
    const measure = () => {
      setBox({ w: o.clientWidth, h: o.clientHeight });
      setContentHeight(i.offsetHeight);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(o);
    ro.observe(i);
    return () => ro.disconnect();
  }, []);
  const portrait = fitHeight ? box.w > 0 && box.h > 0 && box.w / box.h < 0.95 : box.w > 0 && box.w < 560;
  const designWidth = portrait ? narrow : wide;
  const byHeight = fitHeight && contentHeight > 0 && box.h > 0 ? box.h / contentHeight : Infinity;
  const scale = box.w === 0 ? 1 : Math.max(0.1, Math.min(box.w / designWidth, byHeight, fitHeight ? 4 : 1.25));
  return (
    <div ref={outer} className={c("fit")}>
      <div style={{ width: designWidth * scale, height: contentHeight * scale }}>
        <div ref={inner} className={c("stage")} style={{ width: designWidth, transform: `scale(${scale})` }}>{children}</div>
      </div>
    </div>
  );
}
