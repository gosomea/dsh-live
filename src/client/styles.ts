/** Styles are injected once into the page head so the client bundle stays a single classic script. */
export const LIVE_STYLE_ID = 'dsh-live-styles'

export const LIVE_STYLES = `
.dsl-root {
  display: flex;
  align-items: center;
  min-width: 0;
  max-width: 100%;
}
.dsl-root.is-active { flex: 1 1 auto; width: 100%; }

/* ---------- Idle Live pill ---------- */
.dsl-idle {
  --dsl-ia1: #4f7dff;
  --dsl-ia2: #8b5cf6;
  --dsl-ia3: #22d3ee;
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 32px;
  padding: 0 12px 0 7px;
  border-radius: 999px;
  border: 1px solid transparent;
  background:
    linear-gradient(180deg,
      color-mix(in srgb, #6d8bff 13%, var(--dsw-specific-input-major, light-dark(#ffffff, #181b22))) 0%,
      color-mix(in srgb, #8b5cf6 6%, var(--dsw-specific-input-major, light-dark(#ffffff, #181b22))) 100%) padding-box,
    conic-gradient(from 215deg,
      color-mix(in srgb, #5b7cfa 62%, transparent),
      color-mix(in srgb, #22d3ee 48%, transparent),
      color-mix(in srgb, #a855f7 62%, transparent),
      color-mix(in srgb, #5b7cfa 62%, transparent)) border-box;
  color: var(--dsw-alias-label-primary, light-dark(#101217, #f7f8fa));
  font: 680 12px/1 var(--dsw-font-family, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif);
  letter-spacing: 0.035em;
  cursor: pointer;
  user-select: none;
  white-space: nowrap;
  box-shadow: 0 2px 6px -2px rgb(64 96 220 / 28%), inset 0 1px 0 rgb(255 255 255 / 40%);
  transition: transform .2s cubic-bezier(.2,.8,.2,1), box-shadow .25s ease, filter .25s ease, opacity .2s ease;
}
.dsl-idle::before {
  content: "";
  position: absolute;
  inset: -7px;
  z-index: -1;
  border-radius: inherit;
  background: radial-gradient(60% 80% at 50% 50%, rgb(91 124 250 / 55%), transparent 72%);
  filter: blur(10px);
  opacity: .26;
  transition: opacity .25s ease;
  pointer-events: none;
}
.dsl-idle:hover:not(:disabled) {
  transform: translateY(-1px);
  filter: saturate(1.15) brightness(1.04);
  box-shadow: 0 8px 22px -9px rgb(91 124 250 / 75%), 0 1px 2px rgb(0 0 0 / 8%), inset 0 1px 0 rgb(255 255 255 / 45%);
}
.dsl-idle:hover:not(:disabled)::before { opacity: .62; }
.dsl-idle:active:not(:disabled) { transform: translateY(0) scale(.96); }
.dsl-idle:disabled { opacity: .45; cursor: default; }
.dsl-idle:focus-visible,
.dsl-strip button:focus-visible,
.dsl-btn:focus-visible,
.dsl-voice-chip:focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color, #5b7cfa);
  outline-offset: 2px;
}
.dsl-idle-orb {
  position: relative;
  width: 21px;
  height: 21px;
  flex: none;
  border-radius: 50%;
  background: conic-gradient(from 200deg, #4f7dff, #8b5cf6, #22d3ee, #4f7dff);
  box-shadow:
    inset 0 0 0 1px rgb(255 255 255 / 38%),
    0 0 12px rgb(91 124 250 / 50%),
    0 0 0 2px color-mix(in srgb, #7c8cff 18%, transparent);
  animation: dsl-spin 7s linear infinite;
}
.dsl-idle-orb::after {
  content: "";
  position: absolute;
  inset: 5px;
  border-radius: 50%;
  background: radial-gradient(circle at 32% 28%, #fff, rgb(255 255 255 / 58%) 40%, rgb(255 255 255 / 8%) 100%);
  mix-blend-mode: screen;
}
.dsl-idle-label { line-height: 1; }
.dsl-idle-spark {
  width: 4px;
  height: 4px;
  margin-left: 1px;
  border-radius: 50%;
  background: #8ce9ff;
  box-shadow: 0 0 8px 1px rgb(91 200 255 / 80%);
  animation: dsl-twinkle 2.8s ease-in-out infinite;
}
.dsl-tip {
  position: absolute;
  left: 50%;
  bottom: calc(100% + 10px);
  transform: translate(-50%, 4px);
  padding: 6px 9px;
  border-radius: 8px;
  background: var(--dsw-alias-label-primary, #111318);
  color: var(--dsw-alias-label-on-color, #fff);
  font: 500 11px/1.4 var(--dsw-font-family, system-ui, sans-serif);
  letter-spacing: 0;
  white-space: nowrap;
  opacity: 0;
  pointer-events: none;
  transition: opacity .16s ease, transform .16s ease;
  box-shadow: 0 8px 24px -8px rgb(0 0 0 / 45%);
  z-index: 70;
}
.dsl-idle:hover .dsl-tip,
.dsl-idle:focus-visible .dsl-tip { opacity: 1; transform: translate(-50%, 0); }

/* ---------- Inline active strip ---------- */
.dsl-strip {
  position: relative;
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  min-width: 0;
  height: 32px;
  padding: 0 3px 0 9px;
  box-sizing: border-box;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, #6d8bff 36%, transparent);
  background: linear-gradient(90deg,
    color-mix(in srgb, #5b7cfa 11%, var(--dsw-specific-input-major, light-dark(#fff, #181b22))) 0%,
    color-mix(in srgb, #8b5cf6 8%, var(--dsw-specific-input-major, light-dark(#fff, #181b22))) 55%,
    color-mix(in srgb, #22d3ee 8%, var(--dsw-specific-input-major, light-dark(#fff, #181b22))) 100%);
  color: var(--dsw-alias-label-primary, light-dark(#101217, #f7f8fa));
  overflow: hidden;
  animation: dsl-strip-in .24s cubic-bezier(.2,.8,.2,1);
}
.dsl-strip > * { position: relative; z-index: 1; }
.dsl-strip::before {
  content: "";
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 46%;
  background: linear-gradient(100deg, transparent 0%, rgb(255 255 255 / 22%) 48%, transparent 100%);
  transform: translateX(-130%) skewX(-18deg);
  animation: dsl-strip-sheen 4.8s ease-in-out infinite;
  pointer-events: none;
  z-index: 0;
}
.dsl-strip[data-phase="thinking"] { border-color: color-mix(in srgb, #9b7bfa 42%, transparent); }
.dsl-strip[data-phase="speaking"] { border-color: color-mix(in srgb, #2eb8f0 44%, transparent); }
.dsl-strip[data-phase="recognizing"] { border-color: color-mix(in srgb, #22c1a5 38%, transparent); }
.dsl-strip.is-muted { opacity: .82; }
.dsl-strip-orb {
  position: relative;
  width: 18px;
  height: 18px;
  flex: none;
  border-radius: 50%;
  background: conic-gradient(from 160deg, #4f7dff, #8b5cf6, #22d3ee, #4f7dff);
  box-shadow: 0 0 11px rgb(91 124 250 / 58%);
  animation: dsl-spin 6s linear infinite, dsl-breathe 2.4s ease-in-out infinite;
}
.dsl-strip[data-phase="thinking"] .dsl-strip-orb { background: conic-gradient(from 160deg, #8b5cf6, #6366f1, #e879f9, #8b5cf6); }
.dsl-strip[data-phase="listening"] .dsl-strip-orb { background: conic-gradient(from 160deg, #22d3ee, #4f7dff, #34d399, #22d3ee); }
.dsl-eq {
  display: inline-flex;
  align-items: center;
  gap: 2.2px;
  height: 18px;
  flex: none;
  -webkit-mask-image: linear-gradient(90deg, transparent 0, #000 6%, #000 94%, transparent 100%);
  mask-image: linear-gradient(90deg, transparent 0, #000 6%, #000 94%, transparent 100%);
}
.dsl-eq-bar {
  width: 2.5px;
  height: 18px;
  border-radius: 2px;
  background: linear-gradient(180deg, #63b3ff 0%, #6d8bff 48%, #a78bfa 100%);
  transform-origin: center;
  transform: scaleY(calc(.26 + var(--dsl-level) * .52));
  animation: dsl-eq 1.05s ease-in-out infinite alternate;
  animation-delay: calc(var(--i) * -83ms);
  opacity: .9;
}
.dsl-strip[data-phase="thinking"] .dsl-eq-bar { animation-duration: 1.9s; opacity: .7; }
.dsl-strip[data-phase="speaking"] .dsl-eq-bar { animation-duration: .7s; }
.dsl-strip[data-phase="recognizing"] .dsl-eq-bar { animation-duration: 1.25s; }
.dsl-strip.is-muted .dsl-eq-bar { animation-play-state: paused; transform: scaleY(.16); opacity: .32; }
.dsl-strip-copy { display: flex; align-items: baseline; gap: 8px; min-width: 0; flex: 1 1 auto; overflow: hidden; }
.dsl-strip-title {
  flex: none;
  font: 660 12px/1 var(--dsw-font-family, system-ui, sans-serif);
  white-space: nowrap;
}
.dsl-strip-sub {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--dsw-alias-label-tertiary, light-dark(#6d7178, #9da3ad));
  font: 500 11.5px/1 var(--dsw-font-family, system-ui, sans-serif);
}
.dsl-timer {
  flex: none;
  font: 620 11px/1 var(--dsw-font-family, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-tertiary, light-dark(#6d7178, #9da3ad));
  letter-spacing: .02em;
}
.dsl-strip-btn {
  display: grid;
  place-items: center;
  flex: none;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--dsw-alias-label-secondary, light-dark(#4b5058, #c9ced6));
  cursor: pointer;
  transition: background .18s ease, color .18s ease, transform .15s ease, opacity .18s ease;
}
.dsl-strip-btn:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-label-primary, #111) 9%, transparent); color: var(--dsw-alias-label-primary, #111); }
.dsl-strip-btn:active:not(:disabled) { transform: scale(.9); }
.dsl-strip-btn:disabled { opacity: .32; cursor: default; }
.dsl-strip-btn.is-off { color: #e5484d; }
.dsl-strip-btn.is-danger:hover:not(:disabled) { background: color-mix(in srgb, #e5484d 13%, transparent); color: #e5484d; }
.dsl-strip-btn svg,
.dsl-btn svg,
.dsl-voice-chip svg { display: block; flex: none; }

/* ---------- Floating HUD ---------- */
.dsl-hud {
  --dsl-a1: #4f7dff;
  --dsl-a2: #8b5cf6;
  --dsl-a3: #22d3ee;
  position: fixed;
  z-index: 90;
  box-sizing: border-box;
  padding: 16px 18px 14px;
  border-radius: 24px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary, light-dark(#111, #fff)) 12%, transparent);
  background:
    radial-gradient(95% 110% at 6% 0%, color-mix(in srgb, var(--dsl-a1) 17%, transparent) 0%, transparent 50%),
    radial-gradient(90% 110% at 100% 0%, color-mix(in srgb, var(--dsl-a2) 15%, transparent) 0%, transparent 46%),
    linear-gradient(180deg,
      color-mix(in srgb, var(--dsw-specific-menu, light-dark(#ffffff, #1b1e26)) 92%, transparent) 0%,
      color-mix(in srgb, var(--dsw-specific-menu, light-dark(#ffffff, #1b1e26)) 84%, transparent) 100%);
  -webkit-backdrop-filter: blur(28px) saturate(1.55);
  backdrop-filter: blur(28px) saturate(1.55);
  color: var(--dsw-alias-label-primary, light-dark(#101217, #f7f8fa));
  box-shadow:
    0 28px 80px -24px rgb(0 0 0 / 58%),
    0 10px 28px -16px color-mix(in srgb, var(--dsl-a2) 42%, transparent),
    0 0 0 1px rgb(255 255 255 / 5%) inset,
    0 1px 0 rgb(255 255 255 / 26%) inset;
  animation: dsl-hud-in .3s cubic-bezier(.2,.8,.2,1);
  transform-origin: 50% 100%;
  overflow: auto;
  overscroll-behavior: contain;
  container-type: inline-size;
  container-name: dslhud;
}
.dsl-hud::before {
  content: "";
  position: absolute;
  left: 24px;
  right: 24px;
  top: 0;
  height: 2px;
  border-radius: 0 0 3px 3px;
  background: linear-gradient(90deg, transparent, var(--dsl-a1), var(--dsl-a2), var(--dsl-a3), transparent);
  background-size: 220% 100%;
  animation: dsl-aurora 5.2s linear infinite;
  opacity: .95;
  pointer-events: none;
}
.dsl-hud[data-phase="listening"] { --dsl-a1: #22d3ee; --dsl-a2: #4f7dff; --dsl-a3: #34d399; }
.dsl-hud[data-phase="thinking"] { --dsl-a1: #8b5cf6; --dsl-a2: #6366f1; --dsl-a3: #e879f9; }
.dsl-hud[data-phase="speaking"] { --dsl-a1: #3b82f6; --dsl-a2: #06b6d4; --dsl-a3: #8b5cf6; }
.dsl-hud[data-phase="recognizing"] { --dsl-a1: #14b8a6; --dsl-a2: #22d3ee; --dsl-a3: #60a5fa; }
.dsl-hud[data-phase="starting"] { --dsl-a1: #6366f1; --dsl-a2: #8b5cf6; --dsl-a3: #38bdf8; }
.dsl-hud[data-phase="error"] { --dsl-a1: #ef4444; --dsl-a2: #f97316; --dsl-a3: #ec4899; }

.dsl-hud-head { display: flex; align-items: center; gap: 8px; min-height: 24px; }
.dsl-live-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  background: color-mix(in srgb, #ef4444 12%, transparent);
  color: #e5484d;
  font: 760 10px/1 var(--dsw-font-family, system-ui, sans-serif);
  letter-spacing: .09em;
}
.dsl-live-badge::before {
  content: "";
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: currentColor;
  box-shadow: 0 0 0 0 currentColor;
  animation: dsl-dot-pulse 2s ease-out infinite;
}
.dsl-hud[data-phase="thinking"] .dsl-live-badge { background: color-mix(in srgb, #8b5cf6 14%, transparent); color: #8b5cf6; }
.dsl-hud[data-phase="listening"] .dsl-live-badge { background: color-mix(in srgb, #0ea5e9 12%, transparent); color: #0ea5e9; }
.dsl-hud[data-phase="speaking"] .dsl-live-badge { background: color-mix(in srgb, #2563eb 12%, transparent); color: #3b82f6; }
.dsl-hud[data-phase="error"] .dsl-live-badge { background: color-mix(in srgb, #ef4444 13%, transparent); color: #e5484d; }
.dsl-hud-name {
  font: 680 13px/1 var(--dsw-font-family, ui-sans-serif, system-ui, sans-serif);
  letter-spacing: .01em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dsl-hud-meta { display: flex; align-items: center; gap: 6px; margin-left: auto; min-width: 0; }
.dsl-hud-asr,
.dsl-voice-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: none;
  height: 24px;
  padding: 0 8px;
  border-radius: 999px;
  font: 560 10.5px/1 var(--dsw-font-family, ui-sans-serif, system-ui, sans-serif);
  letter-spacing: .01em;
  white-space: nowrap;
}
.dsl-hud-asr {
  color: var(--dsw-alias-label-secondary, light-dark(#4b5058, #c9ced6));
  background: color-mix(in srgb, var(--dsw-alias-label-primary, #111) 5%, transparent);
  border: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary, #111) 8%, transparent);
}
.dsl-voice-chip {
  border: 1px solid color-mix(in srgb, var(--dsl-a2) 26%, transparent);
  background: color-mix(in srgb, var(--dsl-a2) 9%, transparent);
  color: var(--dsw-alias-label-primary, light-dark(#101217, #f7f8fa));
  cursor: pointer;
  transition: background .2s ease, border-color .2s ease, transform .15s ease;
}
.dsl-voice-chip:hover:not(.is-static) {
  background: color-mix(in srgb, var(--dsl-a2) 16%, transparent);
  border-color: color-mix(in srgb, var(--dsl-a2) 40%, transparent);
  transform: translateY(-1px);
}
.dsl-voice-chip.is-static { cursor: default; }
.dsl-hud-timer {
  flex: none;
  margin-left: 2px;
  font: 620 11px/1 var(--dsw-font-family, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-tertiary, light-dark(#6d7178, #9da3ad));
}

.dsl-hud-body { display: flex; align-items: center; gap: 14px; margin-top: 11px; padding: 0 2px; }
.dsl-status { flex: 1; min-width: 0; }
.dsl-status-title {
  margin: 0;
  font: 700 19px/1.28 var(--dsw-font-family, ui-sans-serif, system-ui, "Segoe UI", sans-serif);
  letter-spacing: -0.018em;
  text-wrap: balance;
}
.dsl-status-sub {
  margin: 5px 0 0;
  color: var(--dsw-alias-label-secondary, light-dark(#4b5058, #c9ced6));
  font: 450 12.5px/1.62 var(--dsw-font-family, ui-sans-serif, system-ui, "Segoe UI", sans-serif);
  text-wrap: pretty;
}
.dsl-dots { display: inline-flex; align-items: center; gap: 3px; margin-left: 4px; transform: translateY(-1px); }
.dsl-dots i {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: currentColor;
  opacity: .35;
  animation: dsl-dot-bounce 1.25s ease-in-out infinite;
}
.dsl-dots i:nth-child(2) { animation-delay: .16s; }
.dsl-dots i:nth-child(3) { animation-delay: .32s; }

/* ---------- Orb + radial voice bars ---------- */
.dsl-orb {
  --dsl-r: 49px;
  position: relative;
  width: 118px;
  height: 118px;
  flex: none;
  display: grid;
  place-items: center;
  isolation: isolate;
}
.dsl-orb.is-muted { filter: saturate(.12) brightness(.92); }
.dsl-orb-halo {
  position: absolute;
  inset: 16px;
  border-radius: 50%;
  background: radial-gradient(circle, color-mix(in srgb, var(--dsl-a2) 58%, transparent) 0%, transparent 70%);
  filter: blur(13px);
  opacity: calc(.42 + var(--dsl-level, 0) * .38);
  animation: dsl-halo 3.4s ease-in-out infinite;
  pointer-events: none;
}
.dsl-orb[data-phase="thinking"] .dsl-orb-halo { animation-duration: 2.6s; }
.dsl-orb[data-phase="speaking"] .dsl-orb-halo { animation-duration: 1.8s; }
.dsl-orb-ring {
  position: absolute;
  inset: 15px;
  border-radius: 50%;
  border: 1.5px solid color-mix(in srgb, var(--dsl-a2) 50%, transparent);
  opacity: 0;
  pointer-events: none;
}
.dsl-orb[data-phase="listening"] .dsl-ring-1 { animation: dsl-ripple 2.9s cubic-bezier(.2,.6,.3,1) infinite; }
.dsl-orb[data-phase="listening"] .dsl-ring-2 { animation: dsl-ripple 2.9s cubic-bezier(.2,.6,.3,1) 1.45s infinite; }
.dsl-orb[data-phase="thinking"] .dsl-ring-1 { animation: dsl-ripple 3.2s cubic-bezier(.2,.6,.3,1) infinite; }
.dsl-orb[data-phase="thinking"] .dsl-ring-2 { animation: dsl-ripple 3.2s cubic-bezier(.2,.6,.3,1) 1.6s infinite; }
.dsl-orb[data-phase="speaking"] .dsl-ring-1 { animation: dsl-ripple 2.1s cubic-bezier(.2,.6,.3,1) infinite; }
.dsl-orb[data-phase="speaking"] .dsl-ring-2 { animation: dsl-ripple 2.1s cubic-bezier(.2,.6,.3,1) .7s infinite; }
.dsl-orb[data-phase="speaking"] .dsl-ring-3 { animation: dsl-ripple 2.1s cubic-bezier(.2,.6,.3,1) 1.4s infinite; }
.dsl-orb[data-phase="recognizing"] .dsl-ring-1 { animation: dsl-ripple 1.5s cubic-bezier(.2,.6,.3,1) infinite; }
.dsl-orb[data-phase="starting"] .dsl-ring-1 { animation: dsl-ripple 1.7s cubic-bezier(.2,.6,.3,1) infinite; }
.dsl-orb[data-phase="error"] .dsl-ring-1 { animation: dsl-ripple 3.8s cubic-bezier(.2,.6,.3,1) infinite; }

.dsl-orb-bars { position: absolute; inset: 0; pointer-events: none; }
.dsl-orb-bar {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 2.6px;
  height: 11px;
  margin-left: -1.3px;
  margin-top: -5.5px;
  border-radius: 3px;
  background: linear-gradient(180deg, var(--dsl-a3) 0%, var(--dsl-a2) 55%, color-mix(in srgb, var(--dsl-a1) 70%, transparent) 100%);
  transform-origin: center;
  opacity: .78;
  animation: dsl-orb-bar 1.5s ease-in-out infinite alternate;
  animation-delay: calc(var(--i) * -47ms);
  will-change: transform;
}
.dsl-orb[data-phase="thinking"] .dsl-orb-bar { animation-duration: 2.5s; opacity: .66; }
.dsl-orb[data-phase="speaking"] .dsl-orb-bar { animation-duration: 1.05s; opacity: .94; }
.dsl-orb[data-phase="recognizing"] .dsl-orb-bar { animation-duration: 1.35s; }
.dsl-orb[data-phase="starting"] .dsl-orb-bar { animation-duration: 1.9s; opacity: .5; }
.dsl-orb[data-phase="error"] .dsl-orb-bar { animation-play-state: paused; opacity: .28; }
.dsl-orb.is-muted .dsl-orb-bar { animation-play-state: paused; opacity: .22; }
.dsl-orb-core {
  position: relative;
  width: 64px;
  height: 64px;
  border-radius: 50%;
  overflow: hidden;
  background: conic-gradient(from 0deg, var(--dsl-a1), var(--dsl-a2), var(--dsl-a3), var(--dsl-a1));
  box-shadow:
    0 12px 30px -8px color-mix(in srgb, var(--dsl-a2) 62%, transparent),
    0 3px 10px rgb(0 0 0 / 22%),
    inset 0 0 0 1px rgb(255 255 255 / 40%),
    inset 0 -10px 18px rgb(0 0 0 / 20%);
  transform: scale(calc(1 + var(--dsl-level, 0) * .075));
  transition: transform .14s linear;
  animation: dsl-spin 8.5s linear infinite;
}
.dsl-orb[data-phase="thinking"] .dsl-orb-core { animation-duration: 5.4s; }
.dsl-orb[data-phase="starting"] .dsl-orb-core { animation-duration: 2.8s; }
.dsl-orb[data-phase="speaking"] .dsl-orb-core { animation-duration: 6.5s; }
.dsl-orb[data-phase="error"] .dsl-orb-core { animation-duration: 14s; }
.dsl-orb-core::before {
  content: "";
  position: absolute;
  inset: 6px;
  border-radius: 50%;
  background:
    radial-gradient(circle at 31% 26%, rgb(255 255 255 / 96%) 0%, rgb(255 255 255 / 42%) 24%, rgb(255 255 255 / 4%) 52%, transparent 68%),
    conic-gradient(from 140deg, rgb(255 255 255 / 10%), transparent 28%, rgb(255 255 255 / 26%) 56%, transparent 80%);
  mix-blend-mode: screen;
  filter: blur(.2px);
  animation: dsl-spin-rev 11s linear infinite;
}
.dsl-orb-core::after {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: radial-gradient(circle at 68% 76%, rgb(0 0 0 / 26%), transparent 58%);
}
.dsl-orb-gloss {
  position: absolute;
  left: 18%;
  top: 12%;
  width: 35%;
  height: 22%;
  border-radius: 50%;
  background: rgb(255 255 255 / 58%);
  filter: blur(4px);
  transform: rotate(-24deg);
  pointer-events: none;
}

/* ---------- Captions, notices, footer ---------- */
.dsl-captions {
  display: flex;
  flex-direction: column;
  gap: 7px;
  margin-top: 10px;
  min-height: 42px;
}
.dsl-caption {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 9px 12px 9px 14px;
  border-radius: 13px;
  border: 1px solid transparent;
  font: 450 12.8px/1.6 var(--dsw-font-family, ui-sans-serif, system-ui, "Segoe UI", sans-serif);
  animation: dsl-caption-in .24s cubic-bezier(.2,.8,.2,1);
  overflow: hidden;
}
.dsl-caption::before {
  content: "";
  position: absolute;
  left: 0;
  top: 9px;
  bottom: 9px;
  width: 2.5px;
  border-radius: 3px;
  background: linear-gradient(180deg, var(--dsl-a2), var(--dsl-a3));
  opacity: .8;
}
.dsl-caption.is-user {
  background: color-mix(in srgb, var(--dsl-a1) 9%, transparent);
  border-color: color-mix(in srgb, var(--dsl-a1) 14%, transparent);
}
.dsl-caption.is-assistant {
  background: color-mix(in srgb, var(--dsw-alias-label-primary, #111) 5%, transparent);
  border-color: color-mix(in srgb, var(--dsw-alias-label-primary, #111) 7%, transparent);
}
.dsl-who {
  flex: none;
  min-width: 20px;
  padding-top: 2px;
  font: 700 10px/1.25 var(--dsw-font-family, system-ui, sans-serif);
  letter-spacing: .05em;
  opacity: .48;
}
.dsl-caption p {
  margin: 0;
  min-width: 0;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  overflow: hidden;
  overflow-wrap: anywhere;
}
.dsl-hint {
  margin: 0;
  padding: 10px 12px;
  border-radius: 13px;
  border: 1px dashed color-mix(in srgb, var(--dsl-a2) 24%, transparent);
  background: color-mix(in srgb, var(--dsl-a2) 4%, transparent);
  color: var(--dsw-alias-label-tertiary, light-dark(#6d7178, #9da3ad));
  font: 450 12.5px/1.55 var(--dsw-font-family, ui-sans-serif, system-ui, sans-serif);
}
.dsl-hint::before {
  content: "✦";
  margin-right: 6px;
  color: var(--dsl-a2);
}
.dsl-notice {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin-top: 8px;
  padding: 7px 10px;
  border-radius: 9px;
  background: color-mix(in srgb, #f59e0b 10%, transparent);
  color: light-dark(#a16207, #f2c16d);
  font: 500 11.5px/1.5 var(--dsw-font-family, system-ui, sans-serif);
}
.dsl-notice::before {
  content: "";
  flex: none;
  width: 6px;
  height: 6px;
  margin-top: 5px;
  border-radius: 50%;
  background: currentColor;
}
.dsl-hud-foot {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 7px;
  margin-top: 12px;
  padding-top: 11px;
  border-top: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary, #111) 8%, transparent);
}
.dsl-keys {
  flex: 1 1 auto;
  min-width: 0;
  color: var(--dsw-alias-label-tertiary, light-dark(#6d7178, #9da3ad));
  font: 450 10.5px/1.4 var(--dsw-font-family, system-ui, sans-serif);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dsl-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  flex: none;
  height: 34px;
  padding: 0 13px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary, #111) 11%, transparent);
  background: color-mix(in srgb, var(--dsw-specific-input-major, transparent) 62%, transparent);
  color: var(--dsw-alias-label-primary, light-dark(#101217, #f7f8fa));
  font: 630 12px/1 var(--dsw-font-family, ui-sans-serif, system-ui, sans-serif);
  cursor: pointer;
  white-space: nowrap;
  transition: transform .16s cubic-bezier(.2,.8,.2,1), background .2s ease, border-color .2s ease, opacity .2s ease, box-shadow .2s ease;
}
.dsl-btn:hover:not(:disabled) {
  background: color-mix(in srgb, var(--dsw-alias-label-primary, #111) 8%, transparent);
  transform: translateY(-1px);
}
.dsl-btn:active:not(:disabled) { transform: translateY(0) scale(.97); }
.dsl-btn:disabled { opacity: .36; cursor: default; }
.dsl-btn.is-primary {
  border-color: transparent;
  background: linear-gradient(135deg, #4f7dff, #7c3aed);
  color: #fff;
  box-shadow: 0 8px 20px -8px rgb(79 125 255 / 72%);
}
.dsl-btn.is-primary:hover:not(:disabled) {
  background: linear-gradient(135deg, #5b86ff, #8b4bf2);
  box-shadow: 0 10px 24px -8px rgb(79 125 255 / 82%);
}
.dsl-btn.is-end {
  border-color: transparent;
  background: var(--dsw-alias-label-primary, #111318);
  color: var(--dsw-alias-label-on-color, #fff);
  box-shadow: 0 8px 18px -10px rgb(0 0 0 / 55%);
}
.dsl-btn.is-end:hover:not(:disabled) {
  background: color-mix(in srgb, var(--dsw-alias-label-primary, #111318) 86%, #e5484d);
  box-shadow: 0 10px 22px -10px rgb(229 72 77 / 45%);
}
.dsl-btn.is-off { color: #e5484d; border-color: color-mix(in srgb, #e5484d 26%, transparent); }
.dsl-btn.is-off:hover:not(:disabled) { background: color-mix(in srgb, #e5484d 12%, transparent); }
.dsl-btn.is-ghost { background: transparent; }

@keyframes dsl-spin { to { transform: rotate(360deg); } }
@keyframes dsl-spin-rev { to { transform: rotate(-360deg); } }
@keyframes dsl-breathe { 0%, 100% { filter: brightness(1); } 50% { filter: brightness(1.24); } }
@keyframes dsl-twinkle { 0%, 100% { opacity: .35; transform: scale(.8); } 50% { opacity: 1; transform: scale(1.25); } }
@keyframes dsl-eq {
  0% { transform: scaleY(calc(.24 + var(--dsl-level, .2) * .42)); }
  100% { transform: scaleY(calc(.58 + var(--dsl-level, .2) * .42)); }
}
@keyframes dsl-orb-bar {
  0% {
    transform: rotate(var(--rot)) translateY(calc(var(--dsl-r) * -1)) scaleY(calc(.32 + var(--dsl-level, 0) * .5));
    opacity: .4;
  }
  100% {
    transform: rotate(var(--rot)) translateY(calc(var(--dsl-r) * -1)) scaleY(calc(.68 + var(--dsl-level, 0) * 1.25 + var(--k, .7) * .22));
    opacity: 1;
  }
}
@keyframes dsl-halo { 0%, 100% { transform: scale(.94); opacity: .4; } 50% { transform: scale(1.08); opacity: .68; } }
@keyframes dsl-strip-in { from { opacity: 0; transform: translateY(4px) scale(.985); } to { opacity: 1; transform: translateY(0) scale(1); } }
@keyframes dsl-strip-sheen {
  0%, 45% { transform: translateX(-130%) skewX(-18deg); opacity: 0; }
  58% { opacity: .8; }
  82%, 100% { transform: translateX(330%) skewX(-18deg); opacity: 0; }
}
@keyframes dsl-hud-in {
  from { opacity: 0; transform: translateY(14px) scale(.955); filter: blur(5px); }
  to { opacity: 1; transform: translateY(0) scale(1); filter: blur(0); }
}
@keyframes dsl-caption-in { from { opacity: 0; transform: translateY(5px); } to { opacity: 1; transform: translateY(0); } }
@keyframes dsl-dot-pulse {
  0% { box-shadow: 0 0 0 0 color-mix(in srgb, currentColor 55%, transparent); }
  70% { box-shadow: 0 0 0 6px transparent; }
  100% { box-shadow: 0 0 0 0 transparent; }
}
@keyframes dsl-dot-bounce {
  0%, 60%, 100% { transform: translateY(0); opacity: .3; }
  30% { transform: translateY(-3px); opacity: .95; }
}
@keyframes dsl-ripple {
  0% { transform: scale(.82); opacity: .55; }
  70% { opacity: .14; }
  100% { transform: scale(calc(1.22 + var(--dsl-level, 0) * .18)); opacity: 0; }
}
@keyframes dsl-aurora {
  from { background-position: 200% 0; }
  to { background-position: -20% 0; }
}

@container dslhud (max-width: 560px) {
  .dsl-hud-asr { display: none; }
  .dsl-orb { width: 98px; height: 98px; --dsl-r: 39px; }
  .dsl-orb-core { width: 54px; height: 54px; }
  .dsl-orb-ring { inset: 20px; }
  .dsl-status-title { font-size: 17.5px; }
}
@container dslhud (max-width: 470px) {
  .dsl-keys { display: none; }
  .dsl-hud-foot .dsl-btn { flex: 1 1 auto; padding: 0 8px; }
  .dsl-voice-chip { max-width: 128px; overflow: hidden; text-overflow: ellipsis; }
}

@media (max-width: 640px) {
  .dsl-strip-sub { display: none; }
  .dsl-eq { max-width: 86px; overflow: hidden; }
}

@media (prefers-reduced-motion: reduce) {
  .dsl-idle, .dsl-idle *, .dsl-strip, .dsl-strip *, .dsl-hud, .dsl-hud * {
    animation-duration: .001ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: .001ms !important;
  }
  .dsl-idle:hover:not(:disabled), .dsl-btn:hover:not(:disabled), .dsl-voice-chip:hover:not(.is-static) { transform: none; }
}
`

/** Insert the stylesheet once per document. */
export function ensureLiveStyles(): void {
  if (typeof document === 'undefined') return
  const existing = document.getElementById(LIVE_STYLE_ID)
  if (existing !== null) {
    existing.textContent = LIVE_STYLES
    return
  }
  const style = document.createElement('style')
  style.id = LIVE_STYLE_ID
  style.textContent = LIVE_STYLES
  document.head.appendChild(style)
}

