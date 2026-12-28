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
.dsl-idle {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 32px;
  padding: 0 12px 0 6px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, #5b7cfa 34%, transparent);
  background:
    linear-gradient(180deg, color-mix(in srgb, #6d8bff 13%, var(--dsw-specific-input-major, light-dark(#ffffff, #181b22))) 0%, color-mix(in srgb, #8b5cf6 6%, var(--dsw-specific-input-major, light-dark(#ffffff, #181b22))) 100%);
  color: var(--dsw-alias-label-primary, light-dark(#101217, #f7f8fa));
  font: 650 12px/1 var(--dsw-font-family, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif);
  letter-spacing: 0.035em;
  cursor: pointer;
  user-select: none;
  white-space: nowrap;
  box-shadow: 0 1px 2px rgb(0 0 0 / 8%), inset 0 1px 0 rgb(255 255 255 / 35%);
  transition: transform .2s cubic-bezier(.2,.8,.2,1), box-shadow .25s ease, border-color .25s ease, background .25s ease, opacity .2s ease;
}
.dsl-idle:hover:not(:disabled) {
  transform: translateY(-1px);
  border-color: color-mix(in srgb, #6d8bff 62%, transparent);
  box-shadow: 0 6px 20px -8px rgb(91 124 250 / 70%), 0 1px 2px rgb(0 0 0 / 8%), inset 0 1px 0 rgb(255 255 255 / 40%);
}
.dsl-idle:active:not(:disabled) { transform: translateY(0) scale(.96); }
.dsl-idle:disabled { opacity: .45; cursor: default; }
.dsl-idle:focus-visible,
.dsl-strip button:focus-visible,
.dsl-btn:focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color, #5b7cfa);
  outline-offset: 2px;
}
.dsl-idle-orb {
  position: relative;
  width: 20px;
  height: 20px;
  flex: none;
  border-radius: 50%;
  background: conic-gradient(from 200deg, #4f7dff, #8b5cf6, #22d3ee, #4f7dff);
  box-shadow: inset 0 0 0 1px rgb(255 255 255 / 35%), 0 0 12px rgb(91 124 250 / 45%);
  animation: dsl-spin 7s linear infinite;
}
.dsl-idle-orb::after {
  content: "";
  position: absolute;
  inset: 5px;
  border-radius: 50%;
  background: radial-gradient(circle at 32% 28%, #fff, rgb(255 255 255 / 55%) 40%, rgb(255 255 255 / 8%) 100%);
  mix-blend-mode: screen;
}
.dsl-idle-label { line-height: 1; }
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

.dsl-strip {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  min-width: 0;
  height: 32px;
  padding: 0 3px 0 9px;
  box-sizing: border-box;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, #5b7cfa 30%, transparent);
  background: linear-gradient(90deg, color-mix(in srgb, #5b7cfa 10%, var(--dsw-specific-input-major, light-dark(#fff, #181b22))) 0%, color-mix(in srgb, #8b5cf6 7%, var(--dsw-specific-input-major, light-dark(#fff, #181b22))) 100%);
  color: var(--dsw-alias-label-primary, light-dark(#101217, #f7f8fa));
  overflow: hidden;
  animation: dsl-strip-in .24s cubic-bezier(.2,.8,.2,1);
}
.dsl-strip[data-phase="thinking"] { border-color: color-mix(in srgb, #8b5cf6 34%, transparent); }
.dsl-strip[data-phase="speaking"] { border-color: color-mix(in srgb, #22a7f0 40%, transparent); }
.dsl-strip[data-phase="recognizing"] { border-color: color-mix(in srgb, #22c1a5 34%, transparent); }
.dsl-strip.is-muted { opacity: .78; }
.dsl-strip-orb {
  position: relative;
  width: 18px;
  height: 18px;
  flex: none;
  border-radius: 50%;
  background: conic-gradient(from 160deg, #4f7dff, #8b5cf6, #22d3ee, #4f7dff);
  box-shadow: 0 0 10px rgb(91 124 250 / 50%);
  animation: dsl-spin 6s linear infinite, dsl-breathe 2.4s ease-in-out infinite;
}
.dsl-strip[data-phase="thinking"] .dsl-strip-orb { background: conic-gradient(from 160deg, #8b5cf6, #6366f1, #e879f9, #8b5cf6); }
.dsl-strip[data-phase="listening"] .dsl-strip-orb { background: conic-gradient(from 160deg, #22d3ee, #4f7dff, #34d399, #22d3ee); }
.dsl-eq { display: inline-flex; align-items: center; gap: 2px; height: 18px; flex: none; }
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
.dsl-strip[data-phase="thinking"] .dsl-eq-bar { animation-duration: 1.9s; opacity: .72; }
.dsl-strip[data-phase="speaking"] .dsl-eq-bar { animation-duration: .72s; }
.dsl-strip[data-phase="recognizing"] .dsl-eq-bar { animation-duration: 1.3s; }
.dsl-strip.is-muted .dsl-eq-bar { animation-play-state: paused; transform: scaleY(.16); opacity: .35; }
.dsl-strip-copy { display: flex; align-items: baseline; gap: 8px; min-width: 0; flex: 1 1 auto; overflow: hidden; }
.dsl-strip-title {
  flex: none;
  font: 650 12px/1 var(--dsw-font-family, system-ui, sans-serif);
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
  font: 600 11px/1 var(--dsw-font-family, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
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
.dsl-strip-btn:active:not(:disabled) { transform: scale(.92); }
.dsl-strip-btn:disabled { opacity: .32; cursor: default; }
.dsl-strip-btn.is-off { color: #e5484d; }
.dsl-strip-btn.is-danger:hover:not(:disabled) { background: color-mix(in srgb, #e5484d 14%, transparent); color: #e5484d; }
.dsl-strip-btn svg,
.dsl-btn svg { display: block; }

.dsl-hud {
  position: fixed;
  z-index: 90;
  box-sizing: border-box;
  padding: 15px 17px 13px;
  border-radius: 22px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary, light-dark(#111, #fff)) 12%, transparent);
  background:
    radial-gradient(120% 120% at 12% 0%, color-mix(in srgb, #6d8bff 16%, transparent) 0%, transparent 46%),
    radial-gradient(100% 120% at 100% 8%, color-mix(in srgb, #a855f7 12%, transparent) 0%, transparent 42%),
    color-mix(in srgb, var(--dsw-specific-menu, light-dark(#ffffff, #1b1e26)) 89%, transparent);
  -webkit-backdrop-filter: blur(26px) saturate(1.5);
  backdrop-filter: blur(26px) saturate(1.5);
  color: var(--dsw-alias-label-primary, light-dark(#101217, #f7f8fa));
  box-shadow:
    0 24px 70px -22px rgb(0 0 0 / 55%),
    0 8px 24px -14px rgb(30 50 120 / 35%),
    0 0 0 1px rgb(255 255 255 / 5%) inset,
    0 1px 0 rgb(255 255 255 / 22%) inset;
  animation: dsl-hud-in .28s cubic-bezier(.2,.8,.2,1);
  transform-origin: 50% 100%;
  overflow: auto;
  overscroll-behavior: contain;
}
.dsl-hud-head { display: flex; align-items: center; gap: 8px; min-height: 22px; }
.dsl-live-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 21px;
  padding: 0 8px;
  border-radius: 999px;
  background: color-mix(in srgb, #ef4444 13%, transparent);
  color: #e5484d;
  font: 750 10px/1 var(--dsw-font-family, system-ui, sans-serif);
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
.dsl-hud[data-phase="listening"] .dsl-live-badge { background: color-mix(in srgb, #0ea5e9 13%, transparent); color: #0ea5e9; }
.dsl-hud[data-phase="speaking"] .dsl-live-badge { background: color-mix(in srgb, #2563eb 13%, transparent); color: #3b82f6; }
.dsl-hud[data-phase="error"] .dsl-live-badge { background: color-mix(in srgb, #ef4444 13%, transparent); color: #e5484d; }
.dsl-hud-name {
  font: 650 12.5px/1 var(--dsw-font-family, system-ui, sans-serif);
  letter-spacing: .01em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dsl-hud-engine {
  margin-left: auto;
  flex: none;
  height: 21px;
  padding: 0 8px;
  display: inline-flex;
  align-items: center;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary, #111) 10%, transparent);
  color: var(--dsw-alias-label-tertiary, light-dark(#6d7178, #9da3ad));
  font: 550 10.5px/1 var(--dsw-font-family, system-ui, sans-serif);
  letter-spacing: .015em;
  white-space: nowrap;
}
.dsl-hud-engine.is-live { color: var(--dsw-alias-label-secondary, light-dark(#4b5058, #c9ced6)); }
.dsl-hud-timer {
  flex: none;
  font: 600 11px/1 var(--dsw-font-family, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-tertiary, light-dark(#6d7178, #9da3ad));
}

.dsl-hud-body { display: flex; align-items: center; gap: 15px; margin-top: 12px; }
.dsl-status { flex: 1; min-width: 0; }
.dsl-status-title {
  margin: 0;
  font: 680 16px/1.28 var(--dsw-font-family, ui-sans-serif, system-ui, "Segoe UI", sans-serif);
  letter-spacing: -0.01em;
}
.dsl-status-sub {
  margin: 4px 0 0;
  color: var(--dsw-alias-label-secondary, light-dark(#4b5058, #c9ced6));
  font: 450 12px/1.55 var(--dsw-font-family, ui-sans-serif, system-ui, "Segoe UI", sans-serif);
  text-wrap: pretty;
}
.dsl-hud[data-phase="error"] .dsl-status-sub { color: var(--dsw-alias-label-secondary, light-dark(#4b5058, #c9ced6)); }

.dsl-orb {
  --dsl-a1: #4f7dff;
  --dsl-a2: #8b5cf6;
  --dsl-a3: #22d3ee;
  position: relative;
  width: 72px;
  height: 72px;
  flex: none;
  display: grid;
  place-items: center;
  isolation: isolate;
}
.dsl-orb[data-phase="listening"] { --dsl-a1: #22d3ee; --dsl-a2: #4f7dff; --dsl-a3: #34d399; }
.dsl-orb[data-phase="thinking"] { --dsl-a1: #8b5cf6; --dsl-a2: #6366f1; --dsl-a3: #e879f9; }
.dsl-orb[data-phase="speaking"] { --dsl-a1: #3b82f6; --dsl-a2: #06b6d4; --dsl-a3: #8b5cf6; }
.dsl-orb[data-phase="recognizing"] { --dsl-a1: #14b8a6; --dsl-a2: #22d3ee; --dsl-a3: #60a5fa; }
.dsl-orb[data-phase="error"] { --dsl-a1: #ef4444; --dsl-a2: #f97316; --dsl-a3: #ec4899; }
.dsl-orb.is-muted { filter: saturate(.12) brightness(.92); }
.dsl-orb-ring {
  position: absolute;
  inset: 4px;
  border-radius: 50%;
  border: 1.5px solid color-mix(in srgb, var(--dsl-a2) 52%, transparent);
  opacity: 0;
  pointer-events: none;
}
.dsl-orb[data-phase="listening"] .dsl-ring-1 { animation: dsl-ripple 2.9s cubic-bezier(.2,.6,.3,1) infinite; }
.dsl-orb[data-phase="listening"] .dsl-ring-2 { animation: dsl-ripple 2.9s cubic-bezier(.2,.6,.3,1) 1.45s infinite; }
.dsl-orb[data-phase="thinking"] .dsl-ring-1 { animation: dsl-ripple 3.4s cubic-bezier(.2,.6,.3,1) infinite; }
.dsl-orb[data-phase="thinking"] .dsl-ring-2 { animation: dsl-ripple 3.4s cubic-bezier(.2,.6,.3,1) 1.7s infinite; }
.dsl-orb[data-phase="speaking"] .dsl-ring-1 { animation: dsl-ripple 2.1s cubic-bezier(.2,.6,.3,1) infinite; }
.dsl-orb[data-phase="speaking"] .dsl-ring-2 { animation: dsl-ripple 2.1s cubic-bezier(.2,.6,.3,1) .7s infinite; }
.dsl-orb[data-phase="speaking"] .dsl-ring-3 { animation: dsl-ripple 2.1s cubic-bezier(.2,.6,.3,1) 1.4s infinite; }
.dsl-orb[data-phase="recognizing"] .dsl-ring-1 { animation: dsl-ripple 1.6s cubic-bezier(.2,.6,.3,1) infinite; }
.dsl-orb-core {
  position: relative;
  width: 58px;
  height: 58px;
  border-radius: 50%;
  overflow: hidden;
  background: conic-gradient(from 0deg, var(--dsl-a1), var(--dsl-a2), var(--dsl-a3), var(--dsl-a1));
  box-shadow:
    0 10px 28px -6px color-mix(in srgb, var(--dsl-a2) 52%, transparent),
    0 3px 10px rgb(0 0 0 / 20%),
    inset 0 0 0 1px rgb(255 255 255 / 36%),
    inset 0 -10px 18px rgb(0 0 0 / 20%);
  transform: scale(calc(1 + var(--dsl-level, 0) * .085));
  transition: transform .14s linear;
  animation: dsl-spin 8.5s linear infinite;
}
.dsl-orb[data-phase="thinking"] .dsl-orb-core { animation-duration: 5.2s; }
.dsl-orb[data-phase="starting"] .dsl-orb-core { animation-duration: 2.6s; }
.dsl-orb[data-phase="speaking"] .dsl-orb-core { animation-duration: 6.4s; }
.dsl-orb-core::before {
  content: "";
  position: absolute;
  inset: 5px;
  border-radius: 50%;
  background:
    radial-gradient(circle at 31% 26%, rgb(255 255 255 / 95%) 0%, rgb(255 255 255 / 42%) 24%, rgb(255 255 255 / 4%) 52%, transparent 68%),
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
  background: rgb(255 255 255 / 55%);
  filter: blur(4px);
  transform: rotate(-24deg);
  pointer-events: none;
}

.dsl-captions {
  display: flex;
  flex-direction: column;
  gap: 7px;
  margin-top: 11px;
  min-height: 42px;
}
.dsl-caption {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 12px;
  font: 450 12.5px/1.58 var(--dsw-font-family, ui-sans-serif, system-ui, "Segoe UI", sans-serif);
  animation: dsl-caption-in .22s ease-out;
}
.dsl-caption.is-user { background: color-mix(in srgb, #5b7cfa 9%, transparent); }
.dsl-caption.is-assistant { background: color-mix(in srgb, var(--dsw-alias-label-primary, #111) 5.5%, transparent); }
.dsl-who {
  flex: none;
  padding-top: 2px;
  font: 700 10px/1.2 var(--dsw-font-family, system-ui, sans-serif);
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
  border-radius: 12px;
  border: 1px dashed color-mix(in srgb, var(--dsw-alias-label-primary, #111) 15%, transparent);
  color: var(--dsw-alias-label-tertiary, light-dark(#6d7178, #9da3ad));
  font: 450 12.5px/1.55 var(--dsw-font-family, ui-sans-serif, system-ui, sans-serif);
}
.dsl-notice {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin-top: 8px;
  color: #c27803;
  font: 500 11.5px/1.45 var(--dsw-font-family, system-ui, sans-serif);
}
.dsl-notice::before {
  content: "";
  flex: none;
  width: 6px;
  height: 6px;
  margin-top: 4px;
  border-radius: 50%;
  background: currentColor;
}
.dsl-hud-foot { display: flex; align-items: center; gap: 7px; margin-top: 12px; }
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
  height: 32px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary, #111) 11%, transparent);
  background: color-mix(in srgb, var(--dsw-specific-input-major, transparent) 70%, transparent);
  color: var(--dsw-alias-label-primary, light-dark(#101217, #f7f8fa));
  font: 620 12px/1 var(--dsw-font-family, ui-sans-serif, system-ui, sans-serif);
  cursor: pointer;
  white-space: nowrap;
  transition: transform .16s cubic-bezier(.2,.8,.2,1), background .2s ease, border-color .2s ease, opacity .2s ease, box-shadow .2s ease;
}
.dsl-btn:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-label-primary, #111) 8%, transparent); transform: translateY(-1px); }
.dsl-btn:active:not(:disabled) { transform: translateY(0) scale(.97); }
.dsl-btn:disabled { opacity: .36; cursor: default; }
.dsl-btn.is-icon { width: 32px; padding: 0; }
.dsl-btn.is-primary {
  border-color: transparent;
  background: linear-gradient(135deg, #4f7dff, #7c3aed);
  color: #fff;
  box-shadow: 0 7px 18px -7px rgb(79 125 255 / 70%);
}
.dsl-btn.is-primary:hover:not(:disabled) { background: linear-gradient(135deg, #5b86ff, #8b4bf2); box-shadow: 0 9px 22px -7px rgb(79 125 255 / 78%); }
.dsl-btn.is-end { background: var(--dsw-alias-label-primary, #111318); color: var(--dsw-alias-label-on-color, #fff); border-color: transparent; }
.dsl-btn.is-end:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-label-primary, #111318) 88%, #e5484d); }
.dsl-btn.is-off { color: #e5484d; border-color: color-mix(in srgb, #e5484d 26%, transparent); }
.dsl-btn.is-off:hover:not(:disabled) { background: color-mix(in srgb, #e5484d 12%, transparent); }
.dsl-btn.is-ghost { background: transparent; }

@keyframes dsl-spin { to { transform: rotate(360deg); } }
@keyframes dsl-spin-rev { to { transform: rotate(-360deg); } }
@keyframes dsl-breathe { 0%, 100% { filter: brightness(1); } 50% { filter: brightness(1.22); } }
@keyframes dsl-eq {
  0% { transform: scaleY(calc(.24 + var(--dsl-level, .2) * .42)); }
  100% { transform: scaleY(calc(.58 + var(--dsl-level, .2) * .42)); }
}
@keyframes dsl-strip-in { from { opacity: 0; transform: translateY(4px) scale(.985); } to { opacity: 1; transform: translateY(0) scale(1); } }
@keyframes dsl-hud-in { from { opacity: 0; transform: translateY(12px) scale(.96); } to { opacity: 1; transform: translateY(0) scale(1); } }
@keyframes dsl-caption-in { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: translateY(0); } }
@keyframes dsl-dot-pulse {
  0% { box-shadow: 0 0 0 0 color-mix(in srgb, currentColor 55%, transparent); }
  70% { box-shadow: 0 0 0 6px transparent; }
  100% { box-shadow: 0 0 0 0 transparent; }
}
@keyframes dsl-ripple {
  0% { transform: scale(.86); opacity: .55; }
  70% { opacity: .14; }
  100% { transform: scale(calc(1.16 + var(--dsl-level, 0) * .16)); opacity: 0; }
}

@media (max-width: 640px) {
  .dsl-hud { padding: 13px 14px 11px; border-radius: 19px; }
  .dsl-orb { width: 58px; height: 58px; }
  .dsl-orb-core { width: 47px; height: 47px; }
  .dsl-status-title { font-size: 15px; }
  .dsl-keys { display: none; }
  .dsl-strip-sub { display: none; }
}

@media (prefers-reduced-motion: reduce) {
  .dsl-idle, .dsl-idle *, .dsl-strip, .dsl-strip *, .dsl-hud, .dsl-hud * {
    animation-duration: .001ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: .001ms !important;
  }
  .dsl-idle:hover:not(:disabled), .dsl-btn:hover:not(:disabled) { transform: none; }
}
`

/** Insert the stylesheet once per document. */
export function ensureLiveStyles(): void {
  if (typeof document === 'undefined') return
  if (document.getElementById(LIVE_STYLE_ID) !== null) return
  const style = document.createElement('style')
  style.id = LIVE_STYLE_ID
  style.textContent = LIVE_STYLES
  document.head.appendChild(style)
}

