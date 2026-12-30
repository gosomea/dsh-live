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
.dsl-voice-chip:focus-visible,
.dsl-engine-chip:focus-visible,
.dsl-icon-btn:focus-visible,
.dsl-mode-card:focus-visible,
.dsl-voice-option:focus-visible,
.dsl-voice-select:focus-visible {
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
.dsl-voice-chip svg,
.dsl-engine-chip svg,
.dsl-icon-btn svg { display: block; flex: none; }

/* ---------- Floating voice studio ---------- */
.dsl-hud {
  --dsl-a1: #4f7dff;
  --dsl-a2: #8b5cf6;
  --dsl-a3: #22d3ee;
  position: fixed;
  z-index: 90;
  box-sizing: border-box;
  padding: 16px 20px 15px;
  border-radius: 28px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary, light-dark(#111, #fff)) 11%, transparent);
  background:
    radial-gradient(78% 105% at 0% 0%, color-mix(in srgb, var(--dsl-a1) 18%, transparent) 0%, transparent 50%),
    radial-gradient(75% 105% at 100% 0%, color-mix(in srgb, var(--dsl-a2) 16%, transparent) 0%, transparent 46%),
    radial-gradient(60% 80% at 85% 100%, color-mix(in srgb, var(--dsl-a3) 10%, transparent) 0%, transparent 55%),
    linear-gradient(180deg,
      color-mix(in srgb, var(--dsw-specific-menu, light-dark(#ffffff, #1b1e26)) 94%, transparent) 0%,
      color-mix(in srgb, var(--dsw-specific-menu, light-dark(#ffffff, #1b1e26)) 88%, transparent) 100%);
  -webkit-backdrop-filter: blur(30px) saturate(1.6);
  backdrop-filter: blur(30px) saturate(1.6);
  color: var(--dsw-alias-label-primary, light-dark(#101217, #f7f8fa));
  box-shadow:
    0 34px 90px -26px rgb(0 0 0 / 62%),
    0 16px 38px -22px color-mix(in srgb, var(--dsl-a2) 52%, transparent),
    0 0 0 1px rgb(255 255 255 / 6%) inset,
    0 1px 0 rgb(255 255 255 / 30%) inset;
  animation: dsl-hud-in .32s cubic-bezier(.2,.8,.2,1);
  transform-origin: 50% 100%;
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--dsw-alias-label-primary, #111) 20%, transparent) transparent;
  container-type: inline-size;
  container-name: dslhud;
  max-height: min(730px, calc(100vh - 96px));
}
.dsl-hud::before {
  content: "";
  position: absolute;
  left: 26px;
  right: 26px;
  top: 0;
  height: 2.5px;
  border-radius: 0 0 4px 4px;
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

.dsl-hud-head {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 32px;
}
.dsl-head-copy {
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin-right: auto;
  min-width: 0;
}
.dsl-hud-name {
  font: 760 15px/1 var(--dsw-font-family, ui-sans-serif, system-ui, sans-serif);
  letter-spacing: .015em;
  white-space: nowrap;
}
.dsl-hud-subtitle {
  color: var(--dsw-alias-label-tertiary, light-dark(#6d7178, #9da3ad));
  font: 520 10.5px/1.2 var(--dsw-font-family, system-ui, sans-serif);
  letter-spacing: .03em;
  white-space: nowrap;
}
.dsl-hud-meta { display: flex; align-items: center; justify-content: flex-end; gap: 6px; min-width: 0; }
.dsl-hud-asr,
.dsl-engine-chip,
.dsl-voice-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: none;
  height: 27px;
  padding: 0 9px;
  border-radius: 999px;
  font: 570 10.5px/1 var(--dsw-font-family, ui-sans-serif, system-ui, sans-serif);
  letter-spacing: .01em;
  white-space: nowrap;
  transition: background .2s ease, border-color .2s ease, transform .15s ease, color .2s ease;
}
.dsl-hud-asr {
  color: var(--dsw-alias-label-secondary, light-dark(#4b5058, #c9ced6));
  background: color-mix(in srgb, var(--dsw-alias-label-primary, #111) 5%, transparent);
  border: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary, #111) 8%, transparent);
}
.dsl-engine-chip {
  border: 1px solid color-mix(in srgb, var(--dsl-a2) 24%, transparent);
  background: color-mix(in srgb, var(--dsl-a2) 8%, transparent);
  color: var(--dsw-alias-label-primary, light-dark(#101217, #f7f8fa));
  cursor: pointer;
}
.dsl-engine-chip:hover {
  background: color-mix(in srgb, var(--dsl-a2) 15%, transparent);
  border-color: color-mix(in srgb, var(--dsl-a2) 40%, transparent);
  transform: translateY(-1px);
}
.dsl-engine-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #8b5cf6;
  box-shadow: 0 0 0 2px color-mix(in srgb, #8b5cf6 18%, transparent);
}
.dsl-engine-chip.is-free {
  border-color: color-mix(in srgb, #10b981 28%, transparent);
  background: color-mix(in srgb, #10b981 9%, transparent);
  color: light-dark(#047857, #6ee7b7);
}
.dsl-engine-chip.is-free .dsl-engine-dot {
  background: #10b981;
  box-shadow: 0 0 0 2px color-mix(in srgb, #10b981 18%, transparent);
}
.dsl-voice-chip {
  border: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary, #111) 10%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-label-primary, #111) 4%, transparent);
  color: var(--dsw-alias-label-secondary, light-dark(#4b5058, #c9ced6));
  cursor: pointer;
}
.dsl-voice-chip:hover:not(.is-static) {
  background: color-mix(in srgb, var(--dsw-alias-label-primary, #111) 8%, transparent);
  color: var(--dsw-alias-label-primary, #111);
  transform: translateY(-1px);
}
.dsl-voice-chip.is-static { cursor: default; }
.dsl-hud-timer {
  flex: none;
  margin-left: 1px;
  font: 630 11px/1 var(--dsw-font-family, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-tertiary, light-dark(#6d7178, #9da3ad));
}
.dsl-icon-btn {
  display: grid;
  place-items: center;
  flex: none;
  width: 29px;
  height: 29px;
  padding: 0;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary, #111) 10%, transparent);
  border-radius: 10px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary, #111) 3%, transparent);
  color: var(--dsw-alias-label-secondary, light-dark(#4b5058, #c9ced6));
  cursor: pointer;
  transition: background .18s ease, color .18s ease, transform .18s ease, border-color .18s ease;
}
.dsl-icon-btn:hover,
.dsl-icon-btn.is-active {
  background: color-mix(in srgb, var(--dsl-a2) 12%, transparent);
  border-color: color-mix(in srgb, var(--dsl-a2) 34%, transparent);
  color: var(--dsw-alias-label-primary, #111);
  transform: rotate(18deg);
}

/* ---------- Hero stage + avatar ---------- */
.dsl-stage {
  position: relative;
  display: grid;
  grid-template-columns: 142px minmax(0, 1fr);
  align-items: center;
  gap: 18px;
  margin-top: 12px;
  padding: 14px 18px 14px 12px;
  border-radius: 22px;
  border: 1px solid color-mix(in srgb, var(--dsl-a2) 18%, transparent);
  background:
    radial-gradient(52% 120% at 8% 50%, color-mix(in srgb, var(--dsl-a2) 13%, transparent) 0%, transparent 70%),
    linear-gradient(135deg,
      color-mix(in srgb, var(--dsw-alias-label-primary, #111) 3%, transparent),
      color-mix(in srgb, var(--dsl-a1) 5%, transparent));
  overflow: hidden;
}
.dsl-stage::after {
  content: "";
  position: absolute;
  inset: 0;
  background-image: radial-gradient(color-mix(in srgb, var(--dsw-alias-label-primary, #111) 12%, transparent) .65px, transparent .65px);
  background-size: 13px 13px;
  opacity: .18;
  pointer-events: none;
  -webkit-mask-image: linear-gradient(90deg, transparent 20%, #000 100%);
  mask-image: linear-gradient(90deg, transparent 20%, #000 100%);
}
.dsl-stage > * { position: relative; z-index: 1; }
.dsl-avatar-wrap { display: grid; place-items: center; }

.dsl-avatar {
  --dsl-avatar-size: 132px;
  position: relative;
  width: var(--dsl-avatar-size);
  height: var(--dsl-avatar-size);
  display: grid;
  place-items: center;
  isolation: isolate;
}
.dsl-avatar-halo {
  position: absolute;
  inset: 11px;
  border-radius: 50%;
  background: conic-gradient(from 40deg, var(--dsl-a1), var(--dsl-a2), var(--dsl-a3), var(--dsl-a1));
  filter: blur(17px);
  opacity: calc(.45 + var(--dsl-level, 0) * .35);
  animation: dsl-spin 10s linear infinite, dsl-halo 3.4s ease-in-out infinite;
  pointer-events: none;
  z-index: -1;
}
.dsl-avatar-orbit {
  position: absolute;
  inset: 3px;
  border-radius: 50%;
  border: 1px solid color-mix(in srgb, var(--dsl-a2) 44%, transparent);
  border-left-color: transparent;
  border-right-color: transparent;
  opacity: .78;
  animation: dsl-spin 13s linear infinite;
  pointer-events: none;
}
.dsl-avatar-orbit::before,
.dsl-avatar-orbit::after {
  content: "";
  position: absolute;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--dsl-a3);
  box-shadow: 0 0 10px color-mix(in srgb, var(--dsl-a3) 80%, transparent);
}
.dsl-avatar-orbit::before { left: 11px; top: 14px; }
.dsl-avatar-orbit::after { right: 9px; bottom: 18px; background: var(--dsl-a2); }
.dsl-avatar[data-phase="thinking"] .dsl-avatar-orbit { animation-duration: 3.4s; opacity: 1; }
.dsl-avatar[data-phase="starting"] .dsl-avatar-orbit { animation-duration: 2s; }
.dsl-avatar[data-phase="error"] .dsl-avatar-orbit { animation-play-state: paused; opacity: .25; }

.dsl-avatar-head {
  position: relative;
  width: 94px;
  height: 94px;
  border-radius: 47% 47% 44% 44% / 45% 45% 48% 48%;
  background:
    radial-gradient(circle at 32% 24%, rgb(255 255 255 / 95%) 0%, rgb(255 255 255 / 30%) 24%, transparent 48%),
    linear-gradient(155deg, #ffffff 0%, #e0e7ff 25%, #a5b4fc 62%, #67e8f9 100%);
  border: 2px solid rgb(255 255 255 / 82%);
  box-shadow:
    0 20px 36px -15px rgb(79 70 229 / 78%),
    0 5px 14px rgb(30 27 75 / 22%),
    inset 0 7px 14px rgb(255 255 255 / 76%),
    inset 0 -12px 20px rgb(49 46 129 / 24%);
  animation: dsl-avatar-float 4.4s ease-in-out infinite;
  transition: filter .25s ease, transform .25s cubic-bezier(.2,.8,.2,1);
  overflow: hidden;
}
.dsl-avatar.is-speaking .dsl-avatar-head {
  animation: dsl-avatar-talk .58s ease-in-out infinite alternate;
}
.dsl-avatar[data-phase="thinking"] .dsl-avatar-head {
  animation: dsl-avatar-think 2.2s ease-in-out infinite;
}
.dsl-avatar.is-muted .dsl-avatar-head { filter: saturate(.2) brightness(.94); }
.dsl-avatar[data-phase="error"] .dsl-avatar-head { filter: saturate(.36) brightness(.88); }
.dsl-avatar-hair {
  position: absolute;
  z-index: 2;
  left: -4px;
  right: -4px;
  top: -9px;
  height: 39px;
  border-radius: 52% 48% 44% 48% / 78% 72% 34% 36%;
  background: linear-gradient(155deg, #312e81 0%, #4f46e5 58%, #6366f1 100%);
  box-shadow: inset 0 5px 9px rgb(255 255 255 / 22%), 0 3px 8px rgb(30 27 75 / 24%);
}
.dsl-avatar-hair::before,
.dsl-avatar-hair::after {
  content: "";
  position: absolute;
  background: inherit;
  bottom: -9px;
  width: 29px;
  height: 27px;
  border-radius: 0 0 70% 60%;
}
.dsl-avatar-hair::before { left: 3px; transform: rotate(14deg); }
.dsl-avatar-hair::after { right: 3px; transform: rotate(-13deg); }
.dsl-avatar-brows {
  position: absolute;
  z-index: 3;
  left: 25px;
  right: 25px;
  top: 30px;
  display: flex;
  justify-content: space-between;
}
.dsl-avatar-brows i {
  width: 14px;
  height: 2.5px;
  border-radius: 99px;
  background: rgb(49 46 129 / 68%);
  transform: rotate(-3deg);
}
.dsl-avatar-brows i:last-child { transform: rotate(3deg); }
.dsl-avatar-eyes {
  position: absolute;
  z-index: 4;
  left: 22px;
  right: 22px;
  top: 38px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.dsl-eye {
  position: relative;
  width: 12px;
  height: 15px;
  border-radius: 50%;
  background: #172554;
  box-shadow: inset 0 -2px 2px rgb(0 0 0 / 35%), 0 0 0 1px rgb(255 255 255 / 16%);
  transform-origin: center;
  animation: dsl-eye-blink 5.2s ease-in-out infinite;
  transition: transform .2s ease, height .2s ease, border-radius .2s ease;
}
.dsl-eye b {
  position: absolute;
  left: 2.5px;
  top: 2.5px;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: rgb(255 255 255 / 92%);
}
.dsl-avatar.is-speaking .dsl-eye { animation-duration: 3.8s; }
.dsl-avatar[data-phase="thinking"] .dsl-eye { height: 12px; transform: translateY(-2px); background: #312e81; }
.dsl-avatar[data-phase="thinking"] .dsl-eye.is-right { height: 14px; transform: translateY(-1px); }
.dsl-avatar.is-muted .dsl-eye {
  height: 3px;
  border-radius: 99px;
  transform: translateY(6px);
  animation: none;
  background: #312e81;
}
.dsl-avatar.is-muted .dsl-eye b { display: none; }
.dsl-avatar-cheeks {
  position: absolute;
  z-index: 3;
  left: 13px;
  right: 13px;
  top: 57px;
  display: flex;
  justify-content: space-between;
  pointer-events: none;
}
.dsl-avatar-cheeks i {
  width: 15px;
  height: 8px;
  border-radius: 50%;
  background: radial-gradient(circle, rgb(244 114 182 / 52%) 0%, transparent 72%);
  filter: blur(.5px);
}
.dsl-avatar-mouth {
  position: absolute;
  z-index: 4;
  left: 50%;
  bottom: 14px;
  transform: translateX(-50%);
  width: 24px;
  height: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 2.5px;
}
.dsl-avatar-mouth i {
  display: block;
  width: 4px;
  height: 3.5px;
  border-radius: 99px;
  background: #312e81;
  opacity: .9;
  transform-origin: center;
  transition: height .15s ease, transform .2s ease;
}
.dsl-avatar[data-phase="listening"] .dsl-avatar-mouth i:nth-child(1),
.dsl-avatar[data-phase="listening"] .dsl-avatar-mouth i:nth-child(3) { height: 3px; }
.dsl-avatar[data-phase="listening"] .dsl-avatar-mouth i:nth-child(2) { height: 5px; }
.dsl-avatar[data-phase="thinking"] .dsl-avatar-mouth i { height: 2.5px; width: 5px; }
.dsl-avatar.is-speaking .dsl-avatar-mouth i {
  height: calc(4px + var(--dsl-level, .4) * 8px);
  animation: dsl-mouth-talk .42s ease-in-out infinite alternate;
}
.dsl-avatar.is-speaking .dsl-avatar-mouth i:nth-child(2) { animation-delay: -.16s; }
.dsl-avatar.is-speaking .dsl-avatar-mouth i:nth-child(3) { animation-delay: -.29s; }
.dsl-avatar[data-phase="recognizing"] .dsl-avatar-mouth i { width: 4px; height: 4px; animation: dsl-dot-bounce 1.25s ease-in-out infinite; }
.dsl-avatar[data-phase="recognizing"] .dsl-avatar-mouth i:nth-child(2) { animation-delay: .16s; }
.dsl-avatar[data-phase="recognizing"] .dsl-avatar-mouth i:nth-child(3) { animation-delay: .32s; }
.dsl-avatar.is-muted .dsl-avatar-mouth i { height: 2.5px; animation: none; }
.dsl-avatar-badge {
  position: absolute;
  right: 10px;
  bottom: 11px;
  z-index: 6;
  display: grid;
  place-items: center;
  width: 29px;
  height: 29px;
  border-radius: 50%;
  border: 2px solid var(--dsw-specific-menu, light-dark(#fff, #1b1e26));
  background: linear-gradient(135deg, #10b981, #14b8a6);
  color: #fff;
  box-shadow: 0 6px 14px -4px rgb(16 185 129 / 68%);
  transition: background .25s ease, box-shadow .25s ease;
}
.dsl-avatar-badge svg { width: 13px; height: 13px; }
.dsl-avatar[data-phase="speaking"] .dsl-avatar-badge { background: linear-gradient(135deg, #3b82f6, #06b6d4); box-shadow: 0 6px 14px -4px rgb(59 130 246 / 68%); }
.dsl-avatar[data-phase="thinking"] .dsl-avatar-badge { background: linear-gradient(135deg, #8b5cf6, #6366f1); box-shadow: 0 6px 14px -4px rgb(139 92 246 / 68%); }
.dsl-avatar[data-phase="recognizing"] .dsl-avatar-badge { background: linear-gradient(135deg, #14b8a6, #22d3ee); }
.dsl-avatar.is-muted .dsl-avatar-badge { background: linear-gradient(135deg, #94a3b8, #64748b); box-shadow: none; }
.dsl-avatar[data-phase="error"] .dsl-avatar-badge { background: linear-gradient(135deg, #ef4444, #f97316); }

.dsl-status { min-width: 0; }
.dsl-status-top { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; margin-bottom: 8px; }
.dsl-live-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  background: color-mix(in srgb, #ef4444 11%, transparent);
  color: #e5484d;
  font: 760 9.5px/1 var(--dsw-font-family, system-ui, sans-serif);
  letter-spacing: .1em;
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
.dsl-hud[data-phase="thinking"] .dsl-live-badge { background: color-mix(in srgb, #8b5cf6 12%, transparent); color: #8b5cf6; }
.dsl-hud[data-phase="listening"] .dsl-live-badge { background: color-mix(in srgb, #0ea5e9 11%, transparent); color: #0ea5e9; }
.dsl-hud[data-phase="speaking"] .dsl-live-badge { background: color-mix(in srgb, #2563eb 11%, transparent); color: #3b82f6; }
.dsl-guard-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, #10b981 20%, transparent);
  background: color-mix(in srgb, #10b981 7%, transparent);
  color: light-dark(#047857, #6ee7b7);
  font: 570 9.5px/1 var(--dsw-font-family, system-ui, sans-serif);
  letter-spacing: .02em;
  white-space: nowrap;
}
.dsl-status-title {
  margin: 0;
  font: 770 28px/1.16 var(--dsw-font-family, ui-sans-serif, system-ui, "Segoe UI", sans-serif);
  letter-spacing: -0.032em;
  text-wrap: balance;
}
.dsl-status-sub {
  margin: 7px 0 0;
  max-width: 58ch;
  color: var(--dsw-alias-label-secondary, light-dark(#4b5058, #c9ced6));
  font: 450 13px/1.62 var(--dsw-font-family, ui-sans-serif, system-ui, "Segoe UI", sans-serif);
  text-wrap: pretty;
}
.dsl-level-row { display: flex; align-items: center; gap: 10px; margin-top: 11px; min-height: 28px; }
.dsl-hero-wave {
  display: inline-flex;
  align-items: center;
  gap: 2.4px;
  height: 25px;
  flex: none;
  -webkit-mask-image: linear-gradient(90deg, transparent 0, #000 5%, #000 95%, transparent 100%);
  mask-image: linear-gradient(90deg, transparent 0, #000 5%, #000 95%, transparent 100%);
}
.dsl-hero-wave i {
  width: 3.2px;
  height: 22px;
  border-radius: 99px;
  background: linear-gradient(180deg, var(--dsl-a3), var(--dsl-a2) 55%, var(--dsl-a1));
  transform-origin: center;
  transform: scaleY(calc(.2 + var(--dsl-level, .2) * .42));
  animation: dsl-hero-wave 1.15s ease-in-out infinite alternate;
  animation-delay: calc(var(--i) * -72ms);
  opacity: .82;
}
.dsl-hud[data-phase="speaking"] .dsl-hero-wave i { animation-duration: .7s; }
.dsl-hud[data-phase="thinking"] .dsl-hero-wave i { animation-duration: 1.9s; opacity: .58; }
.dsl-hud[data-phase="recognizing"] .dsl-hero-wave i { animation-duration: 1.25s; opacity: .7; }
.dsl-level-label {
  color: var(--dsw-alias-label-tertiary, light-dark(#6d7178, #9da3ad));
  font: 620 10px/1 var(--dsw-font-family, system-ui, sans-serif);
  letter-spacing: .06em;
  white-space: nowrap;
}
.dsl-dots { display: inline-flex; align-items: center; gap: 3px; margin-left: 4px; transform: translateY(-2px); }
.dsl-dots i {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: currentColor;
  opacity: .35;
  animation: dsl-dot-bounce 1.25s ease-in-out infinite;
}
.dsl-dots i:nth-child(2) { animation-delay: .16s; }
.dsl-dots i:nth-child(3) { animation-delay: .32s; }

/* ---------- Settings drawer ---------- */
.dsl-settings {
  margin-top: 11px;
  padding: 13px 14px 12px;
  border-radius: 18px;
  border: 1px solid color-mix(in srgb, var(--dsl-a2) 20%, transparent);
  background:
    linear-gradient(180deg,
      color-mix(in srgb, var(--dsl-a2) 7%, var(--dsw-specific-menu, light-dark(#fff, #1b1e26))) 0%,
      color-mix(in srgb, var(--dsw-specific-menu, light-dark(#fff, #1b1e26)) 88%, transparent) 100%);
  animation: dsl-settings-in .24s cubic-bezier(.2,.8,.2,1);
}
.dsl-settings-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 10px; }
.dsl-settings-head > div { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
.dsl-settings-head strong { font: 700 12.5px/1.2 var(--dsw-font-family, system-ui, sans-serif); white-space: nowrap; }
.dsl-settings-head span:not(.dsl-cost-badge) {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--dsw-alias-label-tertiary, light-dark(#6d7178, #9da3ad));
  font: 450 10.5px/1.3 var(--dsw-font-family, system-ui, sans-serif);
}
.dsl-cost-badge {
  flex: none;
  padding: 4px 8px;
  border-radius: 99px;
  background: color-mix(in srgb, #f59e0b 12%, transparent);
  color: light-dark(#b45309, #fcd34d);
  font: 650 9.5px/1 var(--dsw-font-family, system-ui, sans-serif);
  white-space: nowrap;
}
.dsl-cost-badge.is-free { background: color-mix(in srgb, #10b981 12%, transparent); color: light-dark(#047857, #6ee7b7); }
.dsl-mode-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.dsl-hud.is-settings-open.is-compact .dsl-stage,
.dsl-hud.is-settings-open.is-compact .dsl-transcript { display: none; }
.dsl-hud.is-settings-open.is-compact .dsl-settings { margin-top: 12px; }
.dsl-mode-card {
  position: relative;
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
  padding: 9px 10px;
  border-radius: 13px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary, #111) 9%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-label-primary, #111) 2.5%, transparent);
  color: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color .2s ease, background .2s ease, transform .16s ease, box-shadow .2s ease;
}
.dsl-mode-card:hover {
  border-color: color-mix(in srgb, var(--dsl-a2) 34%, transparent);
  background: color-mix(in srgb, var(--dsl-a2) 7%, transparent);
  transform: translateY(-1px);
}
.dsl-mode-card.is-selected {
  border-color: color-mix(in srgb, var(--dsl-a2) 54%, transparent);
  background: color-mix(in srgb, var(--dsl-a2) 11%, transparent);
  box-shadow: 0 8px 20px -14px color-mix(in srgb, var(--dsl-a2) 65%, transparent), inset 0 0 0 1px color-mix(in srgb, var(--dsl-a2) 15%, transparent);
}
.dsl-mode-card.is-selected::after {
  content: "";
  position: absolute;
  right: 8px;
  top: 8px;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--dsl-a2);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsl-a2) 15%, transparent);
}
.dsl-mode-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 34px;
  height: 34px;
  border-radius: 11px;
  font: 780 12px/1 var(--dsw-font-family, system-ui, sans-serif);
}
.dsl-mode-icon.is-official {
  background: linear-gradient(135deg, #6366f1, #8b5cf6 58%, #06b6d4);
  color: #fff;
  box-shadow: 0 7px 16px -7px rgb(99 102 241 / 72%);
}
.dsl-mode-icon.is-system {
  background: linear-gradient(135deg, #d1fae5, #a7f3d0);
  color: #047857;
  box-shadow: inset 0 0 0 1px rgb(16 185 129 / 22%);
}
.dsl-mode-copy { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.dsl-mode-copy b {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: 660 11.5px/1.2 var(--dsw-font-family, system-ui, sans-serif);
}
.dsl-mode-copy small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--dsw-alias-label-tertiary, light-dark(#6d7178, #9da3ad));
  font: 450 10px/1.3 var(--dsw-font-family, system-ui, sans-serif);
}
.dsl-mode-tag {
  flex: none;
  margin-left: auto;
  padding: 3px 6px;
  border-radius: 99px;
  background: color-mix(in srgb, #f59e0b 11%, transparent);
  color: light-dark(#b45309, #fcd34d);
  font: 620 9px/1 var(--dsw-font-family, system-ui, sans-serif);
  white-space: nowrap;
}
.dsl-mode-tag.is-free { background: color-mix(in srgb, #10b981 12%, transparent); color: light-dark(#047857, #6ee7b7); }
.dsl-voice-picker {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 10px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary, #111) 7%, transparent);
}
.dsl-picker-label {
  flex: none;
  color: var(--dsw-alias-label-tertiary, light-dark(#6d7178, #9da3ad));
  font: 600 10px/1 var(--dsw-font-family, system-ui, sans-serif);
  letter-spacing: .04em;
}
.dsl-voice-options { display: flex; align-items: center; gap: 6px; }
.dsl-voice-option {
  height: 28px;
  padding: 0 10px;
  border-radius: 99px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary, #111) 11%, transparent);
  background: transparent;
  color: var(--dsw-alias-label-secondary, light-dark(#4b5058, #c9ced6));
  font: 580 10.5px/1 var(--dsw-font-family, system-ui, sans-serif);
  cursor: pointer;
  transition: background .18s ease, color .18s ease, border-color .18s ease;
}
.dsl-voice-option:hover { background: color-mix(in srgb, var(--dsw-alias-label-primary, #111) 6%, transparent); }
.dsl-voice-option.is-selected {
  border-color: color-mix(in srgb, var(--dsl-a2) 46%, transparent);
  background: color-mix(in srgb, var(--dsl-a2) 12%, transparent);
  color: var(--dsw-alias-label-primary, #111);
}
.dsl-voice-select {
  flex: 1 1 240px;
  min-width: 0;
  height: 30px;
  padding: 0 28px 0 10px;
  border-radius: 9px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary, #111) 12%, transparent);
  background: color-mix(in srgb, var(--dsw-specific-input-major, transparent) 68%, transparent);
  color: var(--dsw-alias-label-primary, #111);
  font: 550 11px/1 var(--dsw-font-family, system-ui, sans-serif);
  cursor: pointer;
}
.dsl-settings-note {
  flex: 1 1 100%;
  margin: 0;
  color: var(--dsw-alias-label-tertiary, light-dark(#6d7178, #9da3ad));
  font: 450 10.5px/1.45 var(--dsw-font-family, system-ui, sans-serif);
}
.dsl-settings-note.is-free { color: light-dark(#047857, #6ee7b7); }

/* ---------- Transcript ---------- */
.dsl-transcript {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 11px;
  min-height: 92px;
  max-height: 196px;
  padding: 2px 4px 2px 2px;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--dsw-alias-label-primary, #111) 18%, transparent) transparent;
}
.dsl-caption {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 15px;
  border: 1px solid transparent;
  animation: dsl-caption-in .24s cubic-bezier(.2,.8,.2,1);
}
.dsl-caption.is-user {
  background: color-mix(in srgb, var(--dsl-a1) 8%, transparent);
  border-color: color-mix(in srgb, var(--dsl-a1) 13%, transparent);
}
.dsl-caption.is-assistant {
  background: color-mix(in srgb, var(--dsw-alias-label-primary, #111) 4%, transparent);
  border-color: color-mix(in srgb, var(--dsw-alias-label-primary, #111) 7%, transparent);
}
.dsl-caption-avatar {
  display: grid;
  place-items: center;
  flex: none;
  width: 28px;
  height: 28px;
  border-radius: 10px;
  background: linear-gradient(145deg, var(--dsl-a1), var(--dsl-a2));
  color: #fff;
  font: 700 11px/1 var(--dsw-font-family, system-ui, sans-serif);
  box-shadow: 0 5px 12px -6px color-mix(in srgb, var(--dsl-a2) 72%, transparent);
}
.dsl-caption-avatar.is-bot { background: linear-gradient(145deg, #6366f1, #06b6d4); }
.dsl-caption-copy { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.dsl-caption-copy p {
  margin: 0;
  color: var(--dsw-alias-label-primary, light-dark(#101217, #f7f8fa));
  font: 450 13px/1.62 var(--dsw-font-family, ui-sans-serif, system-ui, "Segoe UI", sans-serif);
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
.dsl-who {
  color: var(--dsw-alias-label-tertiary, light-dark(#6d7178, #9da3ad));
  font: 640 9.5px/1.2 var(--dsw-font-family, system-ui, sans-serif);
  letter-spacing: .055em;
}
.dsl-hint-card {
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 12px 13px;
  border-radius: 15px;
  border: 1px dashed color-mix(in srgb, var(--dsl-a2) 26%, transparent);
  background: color-mix(in srgb, var(--dsl-a2) 4%, transparent);
}
.dsl-hint-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 30px;
  height: 30px;
  border-radius: 10px;
  background: linear-gradient(145deg, color-mix(in srgb, var(--dsl-a2) 22%, transparent), color-mix(in srgb, var(--dsl-a3) 18%, transparent));
  color: var(--dsl-a2);
  font-size: 14px;
}
.dsl-hint-card > div { flex: 1; min-width: 0; }
.dsl-hint-card strong {
  display: block;
  margin-bottom: 2px;
  font: 650 11.5px/1.3 var(--dsw-font-family, system-ui, sans-serif);
}
.dsl-hint {
  margin: 0;
  color: var(--dsw-alias-label-tertiary, light-dark(#6d7178, #9da3ad));
  font: 450 11px/1.5 var(--dsw-font-family, ui-sans-serif, system-ui, sans-serif);
}
.dsl-hint-shortcut {
  flex: none;
  padding: 4px 7px;
  border-radius: 7px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary, #111) 10%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-label-primary, #111) 3%, transparent);
  color: var(--dsw-alias-label-tertiary, light-dark(#6d7178, #9da3ad));
  font: 600 9px/1 var(--dsw-font-family, ui-monospace, SFMono-Regular, Menlo, monospace);
  white-space: nowrap;
}
.dsl-notice {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin-top: 9px;
  padding: 8px 11px;
  border-radius: 11px;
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
  gap: 8px;
  margin-top: 12px;
  padding-top: 12px;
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
  height: 36px;
  padding: 0 14px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary, #111) 11%, transparent);
  background: color-mix(in srgb, var(--dsw-specific-input-major, transparent) 64%, transparent);
  color: var(--dsw-alias-label-primary, light-dark(#101217, #f7f8fa));
  font: 640 12px/1 var(--dsw-font-family, ui-sans-serif, system-ui, sans-serif);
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
  background: linear-gradient(135deg, #111827, #312e81);
  color: #fff;
  box-shadow: 0 8px 18px -10px rgb(15 23 42 / 65%);
}
.dsl-btn.is-end:hover:not(:disabled) {
  background: linear-gradient(135deg, #b91c1c, #ef4444);
  box-shadow: 0 10px 22px -10px rgb(229 72 77 / 52%);
}
.dsl-btn.is-off { color: #e5484d; border-color: color-mix(in srgb, #e5484d 26%, transparent); }
.dsl-btn.is-off:hover:not(:disabled) { background: color-mix(in srgb, #e5484d 12%, transparent); }
.dsl-btn.is-ghost { background: transparent; }

@keyframes dsl-spin { to { transform: rotate(360deg); } }
@keyframes dsl-breathe { 0%, 100% { filter: brightness(1); } 50% { filter: brightness(1.24); } }
@keyframes dsl-twinkle { 0%, 100% { opacity: .35; transform: scale(.8); } 50% { opacity: 1; transform: scale(1.25); } }
@keyframes dsl-eq {
  0% { transform: scaleY(calc(.24 + var(--dsl-level, .2) * .42)); }
  100% { transform: scaleY(calc(.58 + var(--dsl-level, .2) * .42)); }
}
@keyframes dsl-hero-wave {
  0% { transform: scaleY(calc(.18 + var(--dsl-level, .2) * .36)); opacity: .48; }
  100% { transform: scaleY(calc(.5 + var(--dsl-level, .2) * .58 + var(--i) * .016)); opacity: .95; }
}
@keyframes dsl-halo { 0%, 100% { transform: scale(.94) rotate(0deg); opacity: .42; } 50% { transform: scale(1.08) rotate(8deg); opacity: .7; } }
@keyframes dsl-avatar-float { 0%, 100% { transform: translateY(0) rotate(-1deg); } 50% { transform: translateY(-4px) rotate(1.2deg); } }
@keyframes dsl-avatar-talk {
  0% { transform: translateY(0) rotate(-1.3deg) scale(1); }
  100% { transform: translateY(-2px) rotate(1.3deg) scale(calc(1.015 + var(--dsl-level, .4) * .025)); }
}
@keyframes dsl-avatar-think {
  0%, 100% { transform: translateY(1px) rotate(-1.5deg); }
  50% { transform: translateY(-2px) rotate(2deg); }
}
@keyframes dsl-eye-blink { 0%, 44%, 48%, 100% { transform: scaleY(1); } 46% { transform: scaleY(.12); } }
@keyframes dsl-mouth-talk { 0% { transform: scaleY(.45); } 100% { transform: scaleY(1.25); } }
@keyframes dsl-strip-in { from { opacity: 0; transform: translateY(4px) scale(.985); } to { opacity: 1; transform: translateY(0) scale(1); } }
@keyframes dsl-strip-sheen {
  0%, 45% { transform: translateX(-130%) skewX(-18deg); opacity: 0; }
  58% { opacity: .8; }
  82%, 100% { transform: translateX(330%) skewX(-18deg); opacity: 0; }
}
@keyframes dsl-hud-in {
  from { opacity: 0; transform: translateY(16px) scale(.955); filter: blur(5px); }
  to { opacity: 1; transform: translateY(0) scale(1); filter: blur(0); }
}
@keyframes dsl-panel-in {
  from { opacity: 0; transform: translateX(10px); }
  to { opacity: 1; transform: translateX(0); }
}
@keyframes dsl-settings-in { from { opacity: 0; transform: translateY(-7px) scale(.99); } to { opacity: 1; transform: translateY(0) scale(1); } }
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
@keyframes dsl-aurora {
  from { background-position: 200% 0; }
  to { background-position: -20% 0; }
}

@container dslhud (max-width: 640px) {
  .dsl-hud-subtitle { display: none; }
  .dsl-guard-chip { display: none; }
  .dsl-stage { grid-template-columns: 118px minmax(0, 1fr); gap: 12px; padding: 12px 14px 12px 8px; }
  .dsl-avatar { --dsl-avatar-size: 112px; }
  .dsl-avatar-head { width: 80px; height: 80px; }
  .dsl-avatar-hair { height: 34px; }
  .dsl-avatar-eyes { left: 19px; right: 19px; top: 33px; }
  .dsl-avatar-brows { left: 21px; right: 21px; top: 26px; }
  .dsl-avatar-cheeks { top: 49px; }
  .dsl-avatar-mouth { bottom: 11px; }
  .dsl-status-title { font-size: 24px; }
  .dsl-hud-asr { display: none; }
}
@container dslhud (max-width: 560px) {
  .dsl-voice-chip { display: none; }
  .dsl-settings-head > div > span { display: none; }
  .dsl-mode-grid { grid-template-columns: 1fr; }
  .dsl-stage { grid-template-columns: 98px minmax(0, 1fr); }
  .dsl-avatar { --dsl-avatar-size: 94px; }
  .dsl-avatar-head { width: 68px; height: 68px; }
  .dsl-avatar-hair { height: 29px; top: -7px; }
  .dsl-avatar-eyes { left: 16px; right: 16px; top: 28px; }
  .dsl-avatar-eyes .dsl-eye { width: 10px; height: 13px; }
  .dsl-avatar-brows { left: 18px; right: 18px; top: 22px; }
  .dsl-avatar-brows i { width: 11px; }
  .dsl-avatar-cheeks { top: 42px; left: 10px; right: 10px; }
  .dsl-avatar-mouth { bottom: 9px; }
  .dsl-status-title { font-size: 21px; }
  .dsl-status-sub { font-size: 12px; }
  .dsl-hero-wave { max-width: 120px; overflow: hidden; }
}
@container dslhud (max-width: 470px) {
  .dsl-keys { display: none; }
  .dsl-hud-foot .dsl-btn { flex: 1 1 auto; padding: 0 9px; }
  .dsl-hint-shortcut { display: none; }
  .dsl-stage { grid-template-columns: 1fr; }
  .dsl-avatar-wrap { display: none; }
  .dsl-level-row { display: none; }
}

/* ---------- Native DSH right-sidebar dock ---------- */
.dsl-tab-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-weight: 620;
  white-space: nowrap;
}
.dsl-tab-dot {
  flex: none;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #94a3b8;
  box-shadow: 0 0 0 2px color-mix(in srgb, #94a3b8 18%, transparent);
}
.dsl-tab-dot[data-active="true"] {
  background: #10b981;
  box-shadow: 0 0 0 2px color-mix(in srgb, #10b981 20%, transparent);
  animation: dsl-dot-pulse 2s ease-out infinite;
}
.dsl-tab-dot[data-active="true"][data-phase="speaking"] { background: #3b82f6; }
.dsl-tab-dot[data-active="true"][data-phase="thinking"],
.dsl-tab-dot[data-active="true"][data-phase="recognizing"] { background: #8b5cf6; }
.dsl-tab-dot[data-active="true"][data-phase="error"] { background: #e5484d; }

.dsl-hud.is-docked {
  position: relative;
  inset: auto;
  z-index: auto;
  left: auto !important;
  right: auto !important;
  top: auto !important;
  bottom: auto !important;
  width: auto !important;
  max-width: none !important;
  max-height: none !important;
  height: 100%;
  min-height: 100%;
  min-width: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  padding: 14px 14px 12px;
  border: 0;
  border-radius: 0;
  box-shadow: none;
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
  background:
    radial-gradient(105% 42% at 0% 0%, color-mix(in srgb, var(--dsl-a1) 13%, transparent) 0%, transparent 58%),
    radial-gradient(95% 38% at 100% 0%, color-mix(in srgb, var(--dsl-a2) 11%, transparent) 0%, transparent 54%);
  animation: dsl-panel-in .26s cubic-bezier(.2,.8,.2,1);
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--dsw-alias-label-primary, #111) 18%, transparent) transparent;
}
.dsl-hud.is-docked::before {
  left: 0;
  right: 0;
  height: 2px;
  border-radius: 0;
  opacity: .8;
}
.dsl-hud.is-docked .dsl-hud-head {
  flex: none;
  flex-wrap: wrap;
  align-items: flex-start;
  row-gap: 8px;
}
.dsl-hud.is-docked .dsl-head-copy { flex: 1 1 auto; margin-right: 0; }
.dsl-hud.is-docked .dsl-hud-meta {
  flex: 0 1 auto;
  flex-wrap: wrap;
  justify-content: flex-start;
}
.dsl-hud.is-docked .dsl-hud-asr { display: inline-flex; }
.dsl-hud.is-docked .dsl-stage {
  flex: none;
  margin-top: 10px;
}
.dsl-hud.is-docked .dsl-transcript {
  flex: 1 1 auto;
  min-height: 150px;
  max-height: none;
  margin-top: 10px;
  padding-bottom: 4px;
}
.dsl-hud.is-docked.is-settings-open .dsl-transcript { display: none; }
.dsl-hud.is-docked .dsl-settings { flex: none; }
.dsl-hud.is-docked .dsl-notice { flex: none; }
.dsl-hud.is-docked .dsl-hud-foot {
  flex: none;
  margin-top: auto;
  padding-top: 10px;
}
.dsl-hud.is-docked .dsl-hud-foot:first-child { margin-top: 0; }

.dsl-live-badge.is-ready {
  background: color-mix(in srgb, #6366f1 12%, transparent);
  color: #6366f1;
}
.dsl-hud[data-mode="idle"] .dsl-live-badge.is-ready::before {
  animation: dsl-twinkle 2.6s ease-in-out infinite;
}
.dsl-panel-start {
  margin-top: 11px;
  height: 38px;
  padding: 0 16px;
}
.dsl-hud.is-docked.dsl-panel-idle .dsl-stage { margin-top: 12px; }
.dsl-hud.is-docked.dsl-panel-idle .dsl-status-sub { margin-top: 6px; }
.dsl-panel-perks {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 8px;
  margin-top: 12px;
}
.dsl-perk {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  padding: 10px 11px;
  border-radius: 14px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary, #111) 8%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-label-primary, #111) 3%, transparent);
}
.dsl-perk > span {
  color: var(--dsl-a2);
  font: 720 8.5px/1 var(--dsw-font-family, system-ui, sans-serif);
  letter-spacing: .11em;
}
.dsl-perk b {
  font: 650 11.5px/1.35 var(--dsw-font-family, system-ui, sans-serif);
  overflow-wrap: anywhere;
}
.dsl-perk small {
  color: var(--dsw-alias-label-tertiary, light-dark(#6d7178, #9da3ad));
  font: 450 10px/1.45 var(--dsw-font-family, system-ui, sans-serif);
}
.dsl-panel-tip {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: auto;
  padding-top: 14px;
  color: var(--dsw-alias-label-tertiary, light-dark(#6d7178, #9da3ad));
  font: 450 10.5px/1.5 var(--dsw-font-family, system-ui, sans-serif);
}
.dsl-panel-tip > span { flex: none; color: var(--dsl-a2); }
.dsl-panel-tip p { flex: 1; min-width: 0; margin: 0; }
.dsl-panel-tip kbd {
  flex: none;
  padding: 4px 7px;
  border-radius: 7px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary, #111) 10%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-label-primary, #111) 3%, transparent);
  color: var(--dsw-alias-label-tertiary, light-dark(#6d7178, #9da3ad));
  font: 600 9px/1 var(--dsw-font-family, ui-monospace, SFMono-Regular, Menlo, monospace);
  white-space: nowrap;
}

@container dslhud (max-width: 470px) {
  .dsl-hud.is-docked .dsl-stage { grid-template-columns: 94px minmax(0, 1fr); }
  .dsl-hud.is-docked .dsl-avatar-wrap { display: grid; }
  .dsl-hud.is-docked .dsl-level-row { display: flex; }
  .dsl-hud.is-docked .dsl-hero-wave { max-width: 96px; overflow: hidden; }
  .dsl-hud.is-docked .dsl-panel-perks { grid-template-columns: 1fr; }
  .dsl-hud.is-docked .dsl-panel-tip kbd { display: none; }
}
@container dslhud (max-width: 540px) {
  .dsl-hud.is-docked .dsl-hud-asr { display: none; }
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
  .dsl-idle:hover:not(:disabled), .dsl-btn:hover:not(:disabled), .dsl-voice-chip:hover:not(.is-static), .dsl-mode-card:hover { transform: none; }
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
