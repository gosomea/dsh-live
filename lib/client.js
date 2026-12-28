window.__ModuleLoader__.load({
	id: "dsh-live",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		let react = require("react");
		let react_dom = require("react-dom");
		let react_jsx_runtime = require("react/jsx-runtime");
		// src/client/LiveControl.tsx
		/** Composer Live control (Codex-style bottom-right seat), active strip, and floating HUD. */
		const BARS = Array.from({ length: 26 }, (_, index) => ({
			index,
			weight: .72 + index * 37 % 13 / 26
		}));
		function MicIcon({ off = false }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
				viewBox: "0 0 16 16",
				width: "14",
				height: "14",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.4",
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": "true",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("rect", {
						x: "6",
						y: "2.2",
						width: "4",
						height: "7",
						rx: "2"
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M3.6 7.4a4.4 4.4 0 0 0 8.8 0M8 11.8v2M5.8 13.8h4.4" }),
					off && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M2.6 2.6l10.8 10.8" })
				]
			});
		}
		function StopIcon() {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
				viewBox: "0 0 16 16",
				width: "13",
				height: "13",
				fill: "currentColor",
				"aria-hidden": "true",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("rect", {
					x: "4",
					y: "4",
					width: "8",
					height: "8",
					rx: "2.2"
				})
			});
		}
		function InterruptIcon() {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
				viewBox: "0 0 16 16",
				width: "14",
				height: "14",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.5",
				strokeLinecap: "round",
				"aria-hidden": "true",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M4 3.5v9M8 2.5v11M12 4.5v7" })
			});
		}
		function CloseIcon() {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
				viewBox: "0 0 16 16",
				width: "13",
				height: "13",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.6",
				strokeLinecap: "round",
				"aria-hidden": "true",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M4 4l8 8M12 4l-8 8" })
			});
		}
		function RetryIcon() {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
				viewBox: "0 0 16 16",
				width: "13",
				height: "13",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.5",
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": "true",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M13 8a5 5 0 1 1-1.5-3.55M13 2.8v3h-3" })
			});
		}
		function copyFor(state) {
			if (state.phase === "error") return {
				title: "Live 暂时不可用",
				sub: state.error || "请稍后再试",
				short: "不可用",
				hint: ""
			};
			if (state.muted && state.active) return {
				title: "已静音",
				sub: "麦克风已暂停，点击下方按钮恢复聆听。",
				short: "已静音",
				hint: "当前不会收音，回答仍会继续朗读。"
			};
			switch (state.phase) {
				case "starting": return {
					title: "正在连接…",
					sub: "正在打开麦克风，请稍等。",
					short: "连接中",
					hint: "正在打开麦克风…"
				};
				case "listening": return {
					title: "我在听",
					sub: "说完稍停一下就会发送；回答时可以随时开口打断。",
					short: "在听",
					hint: "试着直接问我：这道题为什么这样做？"
				};
				case "recognizing": return {
					title: "正在识别…",
					sub: "把你刚才说的变成文字。",
					short: "识别中",
					hint: "正在识别你刚才说的话…"
				};
				case "thinking": return {
					title: "正在思考…",
					sub: "在当前 DSH 会话里继续处理，回答会直接读出来。",
					short: "思考中",
					hint: "正在当前会话里处理，回答会自动读出来。"
				};
				case "speaking": return {
					title: "正在回答",
					sub: "直接开口就能打断朗读，也可以点「打断」。",
					short: "回答中",
					hint: ""
				};
				default: return {
					title: "",
					sub: "",
					short: "",
					hint: ""
				};
			}
		}
		function formatElapsed(startedAt, now) {
			if (startedAt === null) return "00:00";
			const total = Math.max(0, Math.floor((now - startedAt) / 1e3));
			const minutes = Math.floor(total / 60);
			const seconds = total % 60;
			return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
		}
		function useNow(active) {
			const [now, setNow] = (0, react.useState)(() => Date.now());
			(0, react.useEffect)(() => {
				if (!active) return;
				setNow(Date.now());
				const timer = setInterval(() => setNow(Date.now()), 1e3);
				return () => clearInterval(timer);
			}, [active]);
			return now;
		}
		function useHudPosition(anchor, visible) {
			const [position, setPosition] = (0, react.useState)({
				left: 12,
				bottom: 96,
				width: 480
			});
			(0, react.useEffect)(() => {
				if (!visible) return;
				let frame = 0;
				const update = () => {
					const viewportWidth = window.innerWidth;
					const viewportHeight = window.innerHeight;
					if (anchor === null) {
						const width = Math.min(480, Math.max(280, viewportWidth - 24));
						setPosition({
							left: Math.max(12, (viewportWidth - width) / 2),
							bottom: 96,
							width
						});
						return;
					}
					const rect = anchor.getBoundingClientRect();
					const width = Math.min(Math.max(rect.width, 380), 560, Math.max(280, viewportWidth - 24));
					const left = Math.max(12, Math.min(viewportWidth - width - 12, rect.left + (rect.width - width) / 2));
					const bottom = Math.max(12, viewportHeight - rect.top + 12);
					setPosition((previous) => Math.abs(previous.left - left) < .5 && Math.abs(previous.bottom - bottom) < .5 && Math.abs(previous.width - width) < .5 ? previous : {
						left,
						bottom,
						width
					});
				};
				const schedule = () => {
					cancelAnimationFrame(frame);
					frame = requestAnimationFrame(update);
				};
				update();
				window.addEventListener("resize", schedule);
				window.addEventListener("scroll", schedule, true);
				const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(schedule) : null;
				if (anchor !== null) observer?.observe(anchor);
				return () => {
					cancelAnimationFrame(frame);
					window.removeEventListener("resize", schedule);
					window.removeEventListener("scroll", schedule, true);
					observer?.disconnect();
				};
			}, [anchor, visible]);
			return position;
		}
		function visualLevelFor(phase, level) {
			if (phase === "thinking") return Math.max(.3, level);
			if (phase === "starting") return Math.max(.16, level * .5);
			if (phase === "speaking") return Math.max(.22, level);
			return level;
		}
		function Equalizer({ active }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
				className: "dsl-eq",
				"aria-hidden": "true",
				children: [BARS.map((bar) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					className: "dsl-eq-bar",
					style: {
						"--i": bar.index,
						"--w": bar.weight,
						height: `${Math.round(7 + bar.weight * 11)}px`
					}
				}, bar.index)), !active && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { hidden: true })]
			});
		}
		function LiveControl(props) {
			const { sessionId, inputActions, locked = false, onActiveChange, runtime } = props;
			const state = (0, react.useSyncExternalStore)(runtime.subscribe, runtime.getSnapshot, runtime.getSnapshot);
			const activeHere = state.active && state.sessionId === sessionId;
			const errorHere = state.phase === "error" && state.error !== "" && runtime.currentSessionId === sessionId;
			const hudVisible = activeHere || errorHere;
			const now = useNow(activeHere);
			const [anchor, setAnchor] = (0, react.useState)(null);
			const probe = (0, react.useCallback)((node) => {
				setAnchor(node?.closest("[data-composer-card]") ?? null);
			}, []);
			const position = useHudPosition(anchor, hudVisible);
			(0, react.useEffect)(() => {
				if (sessionId === void 0) return;
				runtime.attach(sessionId, inputActions);
				return () => runtime.detach(sessionId);
			}, [
				runtime,
				sessionId,
				inputActions
			]);
			(0, react.useEffect)(() => {
				onActiveChange?.(activeHere);
				return () => onActiveChange?.(false);
			}, [activeHere, onActiveChange]);
			(0, react.useEffect)(() => {
				const onKey = (event) => {
					if (event.defaultPrevented) return;
					if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === "l") {
						event.preventDefault();
						if (state.active) runtime.stop("shortcut");
						else if (sessionId !== void 0 && !locked) runtime.start(sessionId, inputActions);
						return;
					}
					if (event.key === "Escape" && activeHere) {
						const target = event.target;
						const tag = target?.tagName?.toLowerCase();
						if (tag === "input" || tag === "textarea" || target?.isContentEditable === true) return;
						event.preventDefault();
						runtime.stop("escape");
					}
				};
				window.addEventListener("keydown", onKey, true);
				return () => window.removeEventListener("keydown", onKey, true);
			}, [
				activeHere,
				state.active,
				sessionId,
				locked,
				runtime,
				inputActions
			]);
			const copy = (0, react.useMemo)(() => copyFor(state), [
				state.phase,
				state.muted,
				state.active,
				state.error
			]);
			const rootStyle = { "--dsl-level": visualLevelFor(state.phase, state.level).toFixed(3) };
			const elapsed = formatElapsed(state.startedAt, now);
			if (sessionId === void 0) return null;
			const start = () => {
				if (locked) return;
				runtime.start(sessionId, inputActions);
			};
			const hud = hudVisible && typeof document !== "undefined" ? (0, react_dom.createPortal)(/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: "dsl-hud",
				"data-testid": "dsh-live-hud",
				"data-phase": state.phase,
				"data-active": activeHere ? "true" : "false",
				"data-muted": state.muted ? "true" : "false",
				"data-tts": state.ttsAvailable ? "true" : "false",
				role: "dialog",
				"aria-modal": "false",
				"aria-label": "Live 语音对话",
				style: {
					left: `${position.left}px`,
					bottom: `${position.bottom}px`,
					width: `${position.width}px`,
					maxHeight: "calc(100vh - 110px)"
				},
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("header", {
						className: "dsl-hud-head",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "dsl-live-badge",
								children: state.phase === "error" ? "OFFLINE" : "LIVE"
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "dsl-hud-name",
								children: "DSH Live"
							}),
							state.phase !== "error" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: `dsl-hud-engine${state.ttsAvailable ? " is-live" : ""}`,
								children: state.ttsAvailable ? "DeepSeek TTS" : "系统语音"
							}),
							state.phase !== "error" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "dsl-hud-timer",
								"aria-label": `已经进行 ${elapsed}`,
								children: elapsed
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "dsl-hud-body",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: `dsl-orb${state.muted ? " is-muted" : ""}`,
							"data-phase": state.phase,
							style: rootStyle,
							"aria-hidden": "true",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: "dsl-orb-ring dsl-ring-1" }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: "dsl-orb-ring dsl-ring-2" }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: "dsl-orb-ring dsl-ring-3" }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "dsl-orb-core",
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: "dsl-orb-gloss" })
								})
							]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "dsl-status",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", {
								className: "dsl-status-title",
								"data-testid": "dsh-live-title",
								"aria-live": "polite",
								children: copy.title
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: "dsl-status-sub",
								"data-testid": "dsh-live-sub",
								children: copy.sub
							})]
						})]
					}),
					state.phase !== "error" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "dsl-captions",
						"aria-live": "polite",
						children: [
							state.userText !== "" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "dsl-caption is-user",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "dsl-who",
									children: "你"
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									"data-testid": "dsh-live-user",
									children: state.userText
								})]
							}, `user-${state.userText}`),
							state.assistantText !== "" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "dsl-caption is-assistant",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "dsl-who",
									children: "助手"
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									"data-testid": "dsh-live-assistant",
									children: state.assistantText.length > 240 ? `…${state.assistantText.slice(-240)}` : state.assistantText
								})]
							}, `assistant-${state.assistantText.length}`),
							state.userText === "" && state.assistantText === "" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: "dsl-hint",
								children: copy.hint
							})
						]
					}),
					state.notice !== "" && state.phase !== "error" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "dsl-notice",
						"data-testid": "dsh-live-notice",
						children: state.notice
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("footer", {
						className: "dsl-hud-foot",
						children: state.phase === "error" ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "dsl-keys",
								children: "Live 模式需要麦克风与 DSH 语音输入"
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
								type: "button",
								className: "dsl-btn is-ghost",
								onClick: () => runtime.dismissError(),
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(CloseIcon, {}), "关闭"]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
								type: "button",
								className: "dsl-btn is-primary",
								onClick: start,
								disabled: locked,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(RetryIcon, {}), "重试"]
							})
						] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "dsl-keys",
								children: "Esc 结束 · 开口即打断"
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: `dsl-btn is-icon${state.muted ? " is-off" : ""}`,
								"aria-label": state.muted ? "恢复聆听" : "静音",
								"aria-pressed": state.muted,
								title: state.muted ? "恢复聆听" : "静音麦克风",
								onClick: () => runtime.toggleMute(),
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(MicIcon, { off: state.muted })
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
								type: "button",
								className: "dsl-btn",
								onClick: () => void runtime.interrupt("button"),
								disabled: state.phase !== "speaking",
								title: "停止当前朗读，继续听你说",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(InterruptIcon, {}), "打断"]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
								type: "button",
								className: "dsl-btn is-end",
								onClick: () => void runtime.stop("button"),
								title: "结束 Live（Esc）",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(StopIcon, {}), "结束 Live"]
							})
						] })
					})
				]
			}), document.body) : null;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: `dsl-root${activeHere ? " is-active" : ""}`,
				"data-testid": "dsh-live-root",
				"data-active": activeHere ? "true" : "false",
				"data-phase": state.phase,
				"data-tts": state.ttsAvailable ? "true" : "false",
				style: rootStyle,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						ref: probe,
						hidden: true,
						"aria-hidden": "true"
					}),
					activeHere ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: `dsl-strip${state.muted ? " is-muted" : ""}`,
						"data-testid": "dsh-live-strip",
						"data-phase": state.phase,
						role: "group",
						"aria-label": "Live 语音状态",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "dsl-strip-orb",
								"aria-hidden": "true"
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Equalizer, { active: state.phase !== "starting" }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: "dsl-strip-copy",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "dsl-strip-title",
									"data-testid": "dsh-live-strip-title",
									children: copy.short
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "dsl-strip-sub",
									children: state.phase === "listening" ? "直接说话，或开口打断回答" : state.notice || copy.sub
								})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "dsl-timer",
								"aria-label": `已经进行 ${elapsed}`,
								children: elapsed
							}),
							state.phase === "speaking" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: "dsl-strip-btn",
								"aria-label": "打断朗读",
								title: "打断朗读",
								onClick: () => void runtime.interrupt("button"),
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(InterruptIcon, {})
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: `dsl-strip-btn${state.muted ? " is-off" : ""}`,
								"aria-label": state.muted ? "恢复聆听" : "静音麦克风",
								"aria-pressed": state.muted,
								title: state.muted ? "恢复聆听" : "静音麦克风",
								onClick: () => runtime.toggleMute(),
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(MicIcon, { off: state.muted })
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: "dsl-strip-btn is-danger",
								"aria-label": "结束 Live",
								title: "结束 Live（Esc）",
								onClick: () => void runtime.stop("button"),
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(StopIcon, {})
							})
						]
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
						type: "button",
						className: "dsl-idle",
						"data-testid": "dsh-live-button",
						"aria-label": "开始 Live 语音对话",
						"aria-pressed": "false",
						disabled: locked,
						onClick: start,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "dsl-idle-orb",
								"aria-hidden": "true"
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "dsl-idle-label",
								children: "Live"
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "dsl-tip",
								role: "tooltip",
								children: "开始 Live 语音对话 · Ctrl+Shift+L"
							})
						]
					}),
					hud
				]
			});
		}
		// src/client/audio-dsp.ts
		/** Small pure DSP helpers shared by capture, playback and tests. */
		function rms(samples) {
			if (samples.length === 0) return 0;
			let sum = 0;
			for (let i = 0; i < samples.length; i++) {
				const value = samples[i];
				sum += value * value;
			}
			return Math.sqrt(sum / samples.length);
		}
		/** Linear resampling is sufficient for speech at mono 16 kHz. */
		function resampleLinear(input, inputRate, outputRate = 16e3) {
			if (inputRate === outputRate || input.length === 0) return input.slice();
			const ratio = inputRate / outputRate;
			const length = Math.max(1, Math.round(input.length / ratio));
			const output = new Float32Array(length);
			for (let i = 0; i < length; i++) {
				const position = i * ratio;
				const lower = Math.min(input.length - 1, Math.floor(position));
				const upper = Math.min(input.length - 1, lower + 1);
				const fraction = position - lower;
				output[i] = input[lower] * (1 - fraction) + input[upper] * fraction;
			}
			return output;
		}
		/** Canonical 16 kHz mono PCM16 WAV accepted by DSH's speech Remote. */
		function encodeWavPcm16(samples, sampleRate = 16e3) {
			const bytes = new Uint8Array(44 + samples.length * 2);
			const view = new DataView(bytes.buffer);
			const text = (at, value) => {
				for (let i = 0; i < value.length; i++) bytes[at + i] = value.charCodeAt(i);
			};
			text(0, "RIFF");
			view.setUint32(4, bytes.length - 8, true);
			text(8, "WAVE");
			text(12, "fmt ");
			view.setUint32(16, 16, true);
			view.setUint16(20, 1, true);
			view.setUint16(22, 1, true);
			view.setUint32(24, sampleRate, true);
			view.setUint32(28, sampleRate * 2, true);
			view.setUint16(32, 2, true);
			view.setUint16(34, 16, true);
			text(36, "data");
			view.setUint32(40, samples.length * 2, true);
			for (let i = 0; i < samples.length; i++) {
				const value = Math.max(-1, Math.min(1, samples[i]));
				view.setInt16(44 + i * 2, Math.round(value * (value < 0 ? 32768 : 32767)), true);
			}
			return bytes;
		}
		function bytesToBase64(bytes) {
			let binary = "";
			for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
			return btoa(binary);
		}
		/** Decode base64 little-endian signed 16-bit mono PCM into normalized floats. */
		function pcm16Base64ToFloat32(base64) {
			const binary = atob(base64);
			const byteLength = binary.length - binary.length % 2;
			if (byteLength <= 0) return /* @__PURE__ */ new Float32Array(0);
			const bytes = new Uint8Array(byteLength);
			for (let i = 0; i < byteLength; i++) bytes[i] = binary.charCodeAt(i);
			const view = new DataView(bytes.buffer);
			const samples = new Float32Array(byteLength / 2);
			for (let i = 0; i < samples.length; i++) samples[i] = view.getInt16(i * 2, true) / 32768;
			return samples;
		}
		// src/client/audio-capture.ts
		/**
		* Continuous microphone capture with an energy VAD. Frames are collected at
		* the browser's native AudioContext rate and resampled to 16 kHz only when an
		* utterance finishes, so normal capture never copies or resamples twice.
		*/
		const TARGET_RATE = 16e3;
		const PREROLL_MS = 450;
		const END_SILENCE_MS = 1e3;
		const MIN_UTTERANCE_MS = 320;
		const MAX_UTTERANCE_MS = 18e3;
		const START_FRAMES = 3;
		const CALIBRATION_MS = 600;
		function clamp(value, min, max) {
			return Math.min(max, Math.max(min, value));
		}
		function concatFrames(frames) {
			let length = 0;
			for (const frame of frames) length += frame.length;
			const out = new Float32Array(length);
			let offset = 0;
			for (const frame of frames) {
				out.set(frame, offset);
				offset += frame.length;
			}
			return out;
		}
		var MicCapture = class {
			events;
			stream = null;
			context = null;
			source = null;
			processor = null;
			inputRate = 48e3;
			frameMs = 42;
			running = false;
			muted = false;
			noiseFloor = .006;
			calibrationMs = 0;
			preRoll = [];
			preRollSamples = 0;
			utterance = [];
			utteranceSamples = 0;
			speaking = false;
			voicedFrames = 0;
			silentFrames = 0;
			smoothedLevel = 0;
			lastLevelAt = 0;
			deviceEnded = null;
			constructor(events) {
				this.events = events;
			}
			get level() {
				return this.smoothedLevel;
			}
			get active() {
				return this.running;
			}
			async start() {
				if (this.running) return;
				if (typeof navigator === "undefined" || navigator.mediaDevices?.getUserMedia === void 0) throw new Error("microphone-unavailable");
				const stream = await navigator.mediaDevices.getUserMedia({
					audio: {
						echoCancellation: true,
						noiseSuppression: true,
						autoGainControl: true,
						channelCount: 1
					},
					video: false
				});
				const Ctor = window.AudioContext ?? window.webkitAudioContext;
				if (Ctor === void 0) {
					stopTracks(stream);
					throw new Error("audio-context-unavailable");
				}
				let context;
				try {
					context = new Ctor();
				} catch (error) {
					stopTracks(stream);
					throw error;
				}
				try {
					await context.resume().catch(() => void 0);
					const source = context.createMediaStreamSource(stream);
					const processor = context.createScriptProcessor(2048, 1, 1);
					this.inputRate = context.sampleRate;
					this.frameMs = 2048 / context.sampleRate * 1e3;
					processor.onaudioprocess = (event) => {
						const input = event.inputBuffer.getChannelData(0);
						this.processFrame(new Float32Array(input));
					};
					source.connect(processor);
					processor.connect(context.destination);
					this.stream = stream;
					this.context = context;
					this.source = source;
					this.processor = processor;
					this.running = true;
				} catch (error) {
					stopTracks(stream);
					try {
						await context.close();
					} catch {}
					throw error;
				}
				const track = stream.getAudioTracks()[0];
				if (track !== void 0) {
					this.deviceEnded = () => {
						if (this.running) this.events.onError(/* @__PURE__ */ new Error("microphone-interrupted"));
					};
					track.addEventListener("ended", this.deviceEnded, { once: true });
				}
			}
			setMuted(muted) {
				this.muted = muted;
				if (muted) this.resetSpeech();
			}
			async stop() {
				if (!this.running && this.context === null) return;
				this.running = false;
				const track = this.stream?.getAudioTracks()[0];
				if (track !== void 0 && this.deviceEnded !== null) track.removeEventListener("ended", this.deviceEnded);
				this.deviceEnded = null;
				try {
					this.processor?.disconnect();
				} catch {}
				try {
					this.source?.disconnect();
				} catch {}
				if (this.processor !== null) this.processor.onaudioprocess = null;
				if (this.stream !== null) stopTracks(this.stream);
				this.stream = null;
				this.source = null;
				this.processor = null;
				const context = this.context;
				this.context = null;
				this.resetSpeech();
				this.preRoll = [];
				this.preRollSamples = 0;
				this.smoothedLevel = 0;
				if (context !== null) try {
					await context.close();
				} catch {}
			}
			processFrame(frame) {
				if (!this.running) return;
				const level = rms(frame);
				const target = clamp((Math.sqrt(level) - .045) * 4.4, 0, 1);
				this.smoothedLevel = this.smoothedLevel * .7 + target * .3;
				const now = performance.now();
				if (now - this.lastLevelAt >= 50) {
					this.lastLevelAt = now;
					this.events.onLevel(this.smoothedLevel);
				}
				if (this.muted) {
					this.resetSpeech();
					return;
				}
				const threshold = clamp(this.noiseFloor * 2.6 + .006, .013, .08);
				if (!this.speaking) {
					if (this.calibrationMs < CALIBRATION_MS) {
						this.calibrationMs += this.frameMs;
						if (level < threshold * 1.8) this.noiseFloor = this.noiseFloor * .9 + level * .1;
					} else if (level < threshold * .9) this.noiseFloor = this.noiseFloor * .985 + level * .015;
					this.appendPreRoll(frame);
					if (level > threshold) this.voicedFrames += 1;
					else this.voicedFrames = 0;
					if (this.voicedFrames >= START_FRAMES) {
						this.speaking = true;
						this.voicedFrames = 0;
						this.silentFrames = 0;
						this.utterance = this.preRoll.slice();
						this.utteranceSamples = this.preRollSamples;
						this.preRoll = [];
						this.preRollSamples = 0;
						try {
							this.events.onSpeechStart();
						} catch {}
					}
					return;
				}
				this.utterance.push(frame);
				this.utteranceSamples += frame.length;
				if (level < threshold * .72) this.silentFrames += 1;
				else this.silentFrames = 0;
				const durationMs = this.utteranceSamples / this.inputRate * 1e3;
				const silentMs = this.silentFrames * this.frameMs;
				if (silentMs >= END_SILENCE_MS || durationMs >= MAX_UTTERANCE_MS) this.finishUtterance(silentMs);
			}
			appendPreRoll(frame) {
				this.preRoll.push(frame);
				this.preRollSamples += frame.length;
				const limit = Math.round(PREROLL_MS / 1e3 * this.inputRate);
				while (this.preRollSamples > limit && this.preRoll.length > 1) {
					const removed = this.preRoll.shift();
					this.preRollSamples -= removed.length;
				}
			}
			finishUtterance(silentMs) {
				const keepTrailingFrames = Math.max(0, Math.round((silentMs - 120) / this.frameMs));
				const raw = concatFrames(keepTrailingFrames > 0 ? this.utterance.slice(0, Math.max(1, this.utterance.length - keepTrailingFrames)) : this.utterance.slice());
				const durationMs = raw.length / this.inputRate * 1e3;
				this.resetSpeech();
				if (durationMs < MIN_UTTERANCE_MS) return;
				const samples = resampleLinear(raw, this.inputRate, TARGET_RATE);
				try {
					this.events.onSpeechEnd(samples);
				} catch {}
			}
			resetSpeech() {
				this.speaking = false;
				this.voicedFrames = 0;
				this.silentFrames = 0;
				this.utterance = [];
				this.utteranceSamples = 0;
			}
		};
		function stopTracks(stream) {
			for (const track of stream.getTracks()) track.stop();
		}
		// src/client/pcm-player.ts
		/** Gapless scheduled playback for streamed 16-bit mono PCM, plus an output level meter. */
		var PcmPlayer = class {
			context = null;
			gain = null;
			analyser = null;
			sampleRate = 24e3;
			nextStart = 0;
			sources = /* @__PURE__ */ new Set();
			meter = /* @__PURE__ */ new Float32Array(512);
			async ensure(sampleRate) {
				if (sampleRate !== void 0 && sampleRate > 0) this.sampleRate = sampleRate;
				if (this.context !== null) {
					if (this.context.state === "suspended") await this.context.resume().catch(() => void 0);
					return;
				}
				const Ctor = window.AudioContext ?? window.webkitAudioContext;
				if (Ctor === void 0) throw new Error("audio-context-unavailable");
				const context = new Ctor();
				const gain = context.createGain();
				const analyser = context.createAnalyser();
				analyser.fftSize = 512;
				gain.connect(analyser);
				analyser.connect(context.destination);
				this.context = context;
				this.gain = gain;
				this.analyser = analyser;
				await context.resume().catch(() => void 0);
			}
			setSampleRate(sampleRate) {
				if (sampleRate > 0) this.sampleRate = sampleRate;
			}
			pushBase64(base64Pcm) {
				const context = this.context;
				const gain = this.gain;
				if (context === null || gain === null) return;
				const floats = pcm16Base64ToFloat32(base64Pcm);
				if (floats.length === 0) return;
				const buffer = context.createBuffer(1, floats.length, this.sampleRate);
				buffer.getChannelData(0).set(floats);
				const source = context.createBufferSource();
				source.buffer = buffer;
				source.connect(gain);
				const when = Math.max(context.currentTime + .035, this.nextStart);
				source.start(when);
				this.nextStart = when + buffer.duration;
				this.sources.add(source);
				source.onended = () => {
					this.sources.delete(source);
				};
			}
			/** True once every scheduled frame has finished playing. */
			isIdle() {
				const context = this.context;
				if (context === null) return true;
				if (this.sources.size > 0) return false;
				return context.currentTime >= this.nextStart - .02;
			}
			level() {
				const analyser = this.analyser;
				if (analyser === null) return 0;
				analyser.getFloatTimeDomainData(this.meter);
				const value = rms(this.meter);
				return Math.max(0, Math.min(1, (Math.sqrt(value) - .02) * 3.6));
			}
			stopAll() {
				for (const source of this.sources) {
					try {
						source.onended = null;
						source.stop();
					} catch {}
					try {
						source.disconnect();
					} catch {}
				}
				this.sources.clear();
				this.nextStart = 0;
				if (this.meter.length > 0) this.meter.fill(0);
			}
			async close() {
				this.stopAll();
				const context = this.context;
				this.context = null;
				this.gain = null;
				this.analyser = null;
				if (context !== null) try {
					await context.close();
				} catch {}
			}
		};
		// src/client/runtime.ts
		/**
		* Browser state machine for Live voice mode.
		*
		* Audio capture and playback stay in the browser. Transcription goes through
		* the official Voice Input speech Remote and the transcript enters THIS DSH
		* Session through its SessionFace (or the composer fallback). Spoken replies
		* arrive from the dsh-live Host as streamed PCM frames over authenticated SSE.
		*/
		const API_BASE = "/dsh-live";
		const TURN_WATCHDOG_MS = 9e4;
		const ERROR_DISMISS_MS = 8e3;
		const INITIAL_STATE = {
			phase: "idle",
			active: false,
			sessionId: null,
			startedAt: null,
			level: 0,
			muted: false,
			userText: "",
			assistantText: "",
			notice: "",
			error: "",
			ttsAvailable: true
		};
		function messageOf(error) {
			if (error instanceof Error) return error.message;
			return String(error);
		}
		function describeStartError(error) {
			const name = error?.name ?? "";
			const message = messageOf(error);
			if (name === "NotAllowedError" || name === "SecurityError") return "需要麦克风权限：请在浏览器地址栏允许麦克风后重试";
			if (name === "NotFoundError" || name === "OverconstrainedError") return "没有找到可用的麦克风";
			if (name === "NotReadableError") return "麦克风正被其他程序占用";
			if (message === "microphone-unavailable") return "当前页面无法使用麦克风（需要 localhost 或 HTTPS）";
			if (message === "audio-context-unavailable") return "浏览器不支持 Web Audio 音频播放";
			if (message === "microphone-interrupted") return "麦克风连接中断";
			return message || "无法启动 Live 模式";
		}
		var LiveRuntime = class {
			state = INITIAL_STATE;
			listeners = /* @__PURE__ */ new Set();
			player = new PcmPlayer();
			ctx;
			mic = null;
			eventSource = null;
			ticker = null;
			errorTimer = null;
			watchdog = null;
			detachTimer = null;
			attachedSession = null;
			currentSession = null;
			inputActions = null;
			ticket = 0;
			starting = false;
			audioOpen = false;
			turnEnded = false;
			ttsIdle = true;
			synthQueue = [];
			synthBusy = false;
			currentSynth = null;
			synthVoice = null;
			speechService;
			constructor(ctx) {
				this.ctx = ctx;
			}
			subscribe = (listener) => {
				this.listeners.add(listener);
				return () => {
					this.listeners.delete(listener);
				};
			};
			getSnapshot = () => this.state;
			/** Session whose composer currently owns this runtime; used only for local error presentation. */
			get currentSessionId() {
				return this.currentSession;
			}
			/** Injected `remote.speech` service; set when the official Voice Input client is mounted. */
			setSpeechRemote(service) {
				this.speechService = service;
			}
			attach(sessionId, inputActions) {
				if (this.detachTimer !== null) {
					clearTimeout(this.detachTimer);
					this.detachTimer = null;
				}
				this.attachedSession = sessionId;
				this.currentSession = sessionId;
				if (inputActions !== void 0) this.inputActions = inputActions;
				if (this.state.active && this.state.sessionId !== null && this.state.sessionId !== sessionId) this.stop("session-switch");
			}
			detach(sessionId) {
				if (this.attachedSession !== sessionId) return;
				this.attachedSession = null;
				this.detachTimer = setTimeout(() => {
					this.detachTimer = null;
					if (this.attachedSession === null && this.state.active) this.stop("left-session");
				}, 0);
			}
			async start(sessionId, inputActions) {
				if (this.starting) return;
				if (this.state.active && this.state.sessionId === sessionId) return;
				if (this.state.active) await this.stop("switch");
				this.attachedSession = sessionId;
				this.currentSession = sessionId;
				if (inputActions !== void 0) this.inputActions = inputActions;
				const ticket = ++this.ticket;
				this.starting = true;
				this.audioOpen = false;
				this.turnEnded = false;
				this.ttsIdle = true;
				this.stopSynth();
				this.player.stopAll();
				this.patch({
					active: true,
					phase: "starting",
					sessionId,
					startedAt: Date.now(),
					level: 0,
					muted: false,
					userText: "",
					assistantText: "",
					notice: "",
					error: ""
				});
				try {
					await this.player.ensure(24e3);
					const started = await this.post("start", { sessionId });
					if (ticket !== this.ticket) return;
					const startedTts = started.tts;
					this.patch({ ttsAvailable: startedTts?.available === true });
					this.openEvents(sessionId);
					const mic = new MicCapture({
						onLevel: (level) => {
							if (this.mic !== mic || !this.state.active || this.state.phase === "starting") return;
							const visible = Math.max(level, this.player.level());
							if (Math.abs(visible - this.state.level) >= .015) this.patch({ level: visible });
						},
						onSpeechStart: () => {
							if (this.mic !== mic || !this.state.active || this.state.muted) return;
							if (this.state.phase === "speaking" || this.state.phase === "thinking") this.interrupt("barge-in");
							else if (this.state.notice !== "") this.patch({ notice: "" });
						},
						onSpeechEnd: (samples) => {
							if (this.mic !== mic) return;
							this.handleUtterance(samples);
						},
						onError: (error) => {
							if (this.mic !== mic) return;
							this.failLive(describeStartError(error));
						}
					});
					this.mic = mic;
					await mic.start();
					if (ticket !== this.ticket) {
						await mic.stop().catch(() => void 0);
						return;
					}
					this.patch({
						phase: "listening",
						level: 0
					});
					this.startTicker();
				} catch (error) {
					if (ticket !== this.ticket) return;
					await this.cleanupAudio();
					this.post("stop", { sessionId }).catch(() => void 0);
					this.patch({
						active: false,
						phase: "error",
						sessionId: null,
						startedAt: null,
						error: describeStartError(error),
						level: 0
					});
					this.scheduleErrorDismiss();
				} finally {
					if (ticket === this.ticket) this.starting = false;
				}
			}
			async stop(_reason = "user") {
				const sessionId = this.state.sessionId ?? this.currentSession;
				this.ticket++;
				this.starting = false;
				await this.cleanupAudio();
				if (sessionId !== null) this.post("stop", { sessionId }).catch(() => void 0);
				this.patch({
					active: false,
					phase: "idle",
					sessionId: null,
					startedAt: null,
					level: 0,
					muted: false,
					notice: "",
					error: ""
				});
			}
			async interrupt(_reason = "user") {
				const sessionId = this.state.sessionId;
				if (sessionId === null || !this.state.active) return;
				this.stopSynth();
				this.player.stopAll();
				this.audioOpen = false;
				this.ttsIdle = true;
				if (this.state.phase === "speaking" || this.state.phase === "thinking") this.patch({
					phase: "listening",
					level: 0
				});
				try {
					await this.post("interrupt", { sessionId });
				} catch {}
			}
			toggleMute() {
				if (!this.state.active) return;
				const muted = !this.state.muted;
				this.mic?.setMuted(muted);
				this.patch({
					muted,
					level: 0
				});
				if (muted) this.stopSynth();
			}
			dismissError() {
				if (this.errorTimer !== null) {
					clearTimeout(this.errorTimer);
					this.errorTimer = null;
				}
				if (this.state.phase === "error") this.patch({
					phase: "idle",
					error: ""
				});
				else if (this.state.error !== "") this.patch({ error: "" });
			}
			async dispose() {
				this.ticket++;
				this.detachTimers();
				await this.cleanupAudio();
				await this.player.close();
			}
			patch(partial) {
				let changed = false;
				for (const key of Object.keys(partial)) if (this.state[key] !== partial[key]) {
					changed = true;
					break;
				}
				if (!changed) return;
				this.state = {
					...this.state,
					...partial
				};
				for (const listener of [...this.listeners]) try {
					listener();
				} catch {}
			}
			detachTimers() {
				if (this.detachTimer !== null) clearTimeout(this.detachTimer);
				this.detachTimer = null;
			}
			service(name) {
				const ctx = this.ctx;
				if (ctx === null || ctx === void 0) return void 0;
				try {
					if (typeof ctx.get === "function") {
						const value = ctx.get(name);
						if (value !== void 0) return value;
					}
				} catch {}
				try {
					return ctx[name];
				} catch {
					return;
				}
			}
			speechRemote() {
				if (this.speechService !== void 0) return this.speechService;
				const remote = this.service("remote");
				try {
					return remote?.speech;
				} catch {
					return;
				}
			}
			async post(action, body) {
				const response = await fetch(`${API_BASE}/${action}`, {
					method: "POST",
					credentials: "same-origin",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(body),
					keepalive: action === "stop" || action === "interrupt"
				});
				if (!response.ok) throw new Error(`dsh-live ${action} failed (HTTP ${response.status})`);
				const parsed = await response.json().catch(() => ({}));
				return parsed !== null && typeof parsed === "object" ? parsed : {};
			}
			async cleanupAudio() {
				this.stopTicker();
				this.clearWatchdog();
				this.stopSynth();
				this.player.stopAll();
				this.audioOpen = false;
				this.turnEnded = false;
				this.ttsIdle = true;
				const mic = this.mic;
				this.mic = null;
				if (mic !== null) try {
					await mic.stop();
				} catch {}
				const source = this.eventSource;
				this.eventSource = null;
				if (source !== null) try {
					source.close();
				} catch {}
			}
			async failLive(message) {
				const sessionId = this.state.sessionId ?? this.currentSession;
				this.ticket++;
				await this.cleanupAudio();
				if (sessionId !== null) this.post("stop", { sessionId }).catch(() => void 0);
				this.patch({
					active: false,
					phase: "error",
					sessionId: null,
					startedAt: null,
					level: 0,
					error: message
				});
				this.scheduleErrorDismiss();
			}
			scheduleErrorDismiss() {
				if (this.errorTimer !== null) clearTimeout(this.errorTimer);
				this.errorTimer = setTimeout(() => {
					this.errorTimer = null;
					if (this.state.phase === "error") this.patch({
						phase: "idle",
						error: ""
					});
				}, ERROR_DISMISS_MS);
			}
			async handleUtterance(samples) {
				const sessionId = this.state.sessionId;
				if (!this.state.active || sessionId === null || this.state.muted || samples.length === 0) return;
				const ticket = this.ticket;
				if (this.state.phase === "thinking" || this.state.phase === "speaking") await this.interrupt("new-utterance");
				if (ticket !== this.ticket || this.state.sessionId !== sessionId) return;
				this.patch({
					phase: "recognizing",
					userText: "",
					notice: "",
					error: ""
				});
				const speech = this.speechRemote();
				if (speech === void 0 || typeof speech.transcribe !== "function") {
					this.patch({
						phase: "listening",
						notice: "语音输入不可用：请在 DSH 插件中启用 Voice Input"
					});
					return;
				}
				let text = "";
				try {
					const audioBase64 = bytesToBase64(encodeWavPcm16(samples, 16e3));
					const result = await speech.transcribe({ audioBase64 }, AbortSignal.timeout(3e4));
					if (ticket !== this.ticket || this.state.sessionId !== sessionId) return;
					if (result !== void 0 && result.ok === false) throw new Error(result.error?.message ?? result.error?.details?.code ?? "识别失败");
					text = String(result?.value?.text ?? result?.text ?? "").trim();
				} catch (error) {
					if (ticket !== this.ticket) return;
					this.patch({
						phase: "listening",
						notice: `识别失败：${messageOf(error)}`
					});
					return;
				}
				if (text === "") {
					this.patch({
						phase: "listening",
						notice: "没听清，再说一次"
					});
					return;
				}
				this.patch({
					userText: text,
					phase: "thinking",
					notice: "",
					assistantText: ""
				});
				let accepted = false;
				try {
					accepted = await this.sendPrompt(sessionId, text);
				} catch (error) {
					this.patch({
						phase: "listening",
						notice: `发送失败：${messageOf(error)}`
					});
					return;
				}
				if (!accepted) {
					this.patch({
						phase: "listening",
						notice: "发送失败：请先确认当前会话已选择模型"
					});
					return;
				}
				this.armWatchdog(sessionId);
			}
			async sendPrompt(sessionId, text) {
				const sessions = this.service("sessions");
				let session;
				try {
					session = sessions?.binding?.(sessionId)?.session;
				} catch {
					session = void 0;
				}
				if (session !== void 0 && typeof session.prompt === "function") {
					let running = false;
					try {
						running = session.getSnapshot?.()?.running === true;
					} catch {
						running = false;
					}
					try {
						const result = await session.prompt([{
							type: "text",
							text
						}], running ? "steer" : "queue");
						if (result === void 0 || result.ok !== false) return true;
						this.patch({ notice: `发送被拒绝：${result.error?.message ?? "未知原因"}` });
					} catch (error) {
						this.patch({ notice: `直接发送失败：${messageOf(error)}` });
					}
				}
				const actions = this.inputActions;
				if (actions !== null && typeof actions.setDraft === "function" && typeof actions.submit === "function") try {
					actions.setDraft(text);
					actions.submit();
					return true;
				} catch {
					return false;
				}
				return false;
			}
			openEvents(sessionId) {
				try {
					this.eventSource?.close();
				} catch {}
				let source;
				try {
					source = new EventSource(`${API_BASE}/events?sessionId=${encodeURIComponent(sessionId)}`);
				} catch (error) {
					throw new Error(`无法连接语音通道：${messageOf(error)}`);
				}
				this.eventSource = source;
				const on = (event, handler) => {
					source.addEventListener(event, (raw) => {
						if (this.eventSource !== source || this.state.sessionId !== sessionId) return;
						let data = {};
						try {
							const parsed = JSON.parse(raw.data);
							if (parsed !== null && typeof parsed === "object") data = parsed;
						} catch {
							return;
						}
						try {
							handler(data);
						} catch (error) {
							console.error("[dsh-live] event handler failed", event, error);
						}
					});
				};
				on("hello", (data) => {
					const tts = data.tts;
					this.patch({ ttsAvailable: tts?.available === true });
					if (!this.state.active) return;
					if (data.activeSessionId !== sessionId) this.post("start", { sessionId }).then((started) => {
						if (this.eventSource !== source) return;
						const info = started.tts;
						this.patch({ ttsAvailable: info?.available === true });
					}).catch(() => void 0);
					if (this.state.notice === "语音通道重连中…") this.patch({ notice: "" });
				});
				on("live", (data) => {
					if (!this.state.active) return;
					if (data.sessionId === sessionId && data.active === false) this.stop("ended-by-host");
				});
				on("turn-state", (data) => {
					if (!this.state.active || data.sessionId !== sessionId) return;
					if (data.state === "thinking" && this.state.phase !== "recognizing" && this.state.phase !== "starting") {
						this.turnEnded = false;
						this.clearWatchdog();
						this.patch({
							phase: "thinking",
							notice: ""
						});
					}
				});
				on("sentence", (data) => {
					if (!this.state.active || data.sessionId !== sessionId) return;
					const text = typeof data.text === "string" ? data.text.trim() : "";
					if (text === "") return;
					this.turnEnded = false;
					this.ttsIdle = false;
					this.clearWatchdog();
					const assistantText = this.state.assistantText === "" ? text : `${this.state.assistantText} ${text}`;
					this.patch({
						assistantText: assistantText.slice(-900),
						notice: ""
					});
					if (data.tts !== true || !this.state.ttsAvailable) this.speakFallback(text);
				});
				on("audio-start", (data) => {
					if (!this.state.active || data.sessionId !== sessionId) return;
					this.audioOpen = true;
					this.ttsIdle = false;
					this.clearWatchdog();
					if (this.synthBusy || this.synthQueue.length > 0) this.stopSynth();
					this.player.setSampleRate(typeof data.sampleRate === "number" && data.sampleRate > 0 ? data.sampleRate : 24e3);
					this.patch({
						phase: "speaking",
						ttsAvailable: true,
						notice: ""
					});
				});
				on("audio", (data) => {
					if (!this.state.active || data.sessionId !== sessionId) return;
					if (typeof data.pcm !== "string") return;
					this.player.pushBase64(data.pcm);
				});
				on("audio-end", (data) => {
					if (!this.state.active || data.sessionId !== sessionId) return;
					this.audioOpen = false;
				});
				on("tts-idle", (data) => {
					if (!this.state.active || data.sessionId !== sessionId) return;
					this.ttsIdle = true;
				});
				on("tts-error", (data) => {
					if (!this.state.active || data.sessionId !== sessionId) return;
					this.patch({ ttsAvailable: false });
					const text = typeof data.text === "string" ? data.text : "";
					if (text !== "") this.speakFallback(text);
					else this.patch({ notice: `语音合成不可用：${String(data.message ?? "unknown")}` });
				});
				on("turn-end", (data) => {
					if (!this.state.active || data.sessionId !== sessionId) return;
					this.turnEnded = true;
					this.clearWatchdog();
					if (this.state.phase === "thinking" && !this.audioOpen && !this.synthBusy && this.player.isIdle()) this.patch({ phase: "listening" });
				});
				on("tts-info", (data) => {
					const tts = data.tts;
					this.patch({ ttsAvailable: tts?.available === true });
				});
				source.onerror = () => {
					if (this.eventSource === source && this.state.active) this.patch({ notice: "语音通道重连中…" });
				};
				source.onopen = () => {
					if (this.eventSource === source && this.state.notice === "语音通道重连中…") this.patch({ notice: "" });
				};
			}
			speakFallback(text) {
				if (typeof window === "undefined" || window.speechSynthesis === void 0 || typeof SpeechSynthesisUtterance === "undefined") {
					this.patch({ notice: "当前浏览器没有可用的系统朗读" });
					return;
				}
				this.synthQueue.push(text);
				this.pumpSynth();
			}
			pumpSynth() {
				if (this.synthBusy) return;
				const next = this.synthQueue.shift();
				if (next === void 0) return;
				const synth = window.speechSynthesis;
				const utterance = new SpeechSynthesisUtterance(next);
				utterance.lang = "zh-CN";
				utterance.rate = 1.05;
				utterance.pitch = 1;
				try {
					if (this.synthVoice === null) {
						const voices = synth.getVoices();
						this.synthVoice = voices.find((voice) => /zh[-_]CN/i.test(voice.lang) && /Xiaoxiao|Huihui|Yaoyao|Xiaoyi|Yunxi|Natural/i.test(voice.name)) ?? voices.find((voice) => /zh/i.test(voice.lang)) ?? null;
					}
					if (this.synthVoice !== null) utterance.voice = this.synthVoice;
				} catch {}
				this.synthBusy = true;
				this.currentSynth = utterance;
				const done = () => {
					if (this.currentSynth !== utterance) return;
					this.currentSynth = null;
					this.synthBusy = false;
					this.pumpSynth();
				};
				utterance.onend = done;
				utterance.onerror = done;
				this.patch({
					phase: "speaking",
					notice: ""
				});
				try {
					synth.speak(utterance);
				} catch {
					done();
				}
			}
			stopSynth() {
				this.synthQueue = [];
				if (this.currentSynth !== null) this.currentSynth = null;
				this.synthBusy = false;
				try {
					window.speechSynthesis?.cancel();
				} catch {}
			}
			startTicker() {
				this.stopTicker();
				this.ticker = setInterval(() => this.tick(), 90);
			}
			stopTicker() {
				if (this.ticker !== null) clearInterval(this.ticker);
				this.ticker = null;
			}
			tick() {
				if (!this.state.active) return;
				const level = Math.max(this.mic?.level ?? 0, this.player.level());
				if (Math.abs(level - this.state.level) >= .015) this.patch({ level });
				const playbackIdle = !this.audioOpen && !this.synthBusy && this.player.isIdle();
				if (this.state.phase === "speaking" && playbackIdle) this.patch({
					phase: this.turnEnded ? "listening" : "thinking",
					level
				});
				else if (this.state.phase === "thinking" && this.turnEnded && playbackIdle) this.patch({
					phase: "listening",
					level
				});
			}
			armWatchdog(sessionId) {
				this.clearWatchdog();
				this.watchdog = setTimeout(() => {
					this.watchdog = null;
					if (this.state.active && this.state.sessionId === sessionId && this.state.phase === "thinking") this.patch({
						phase: "listening",
						notice: "等了一会儿仍没有回复，我先继续听你说"
					});
				}, TURN_WATCHDOG_MS);
			}
			clearWatchdog() {
				if (this.watchdog !== null) clearTimeout(this.watchdog);
				this.watchdog = null;
			}
		};
		// src/client/styles.ts
		/** Styles are injected once into the page head so the client bundle stays a single classic script. */
		const LIVE_STYLE_ID = "dsh-live-styles";
		const LIVE_STYLES = `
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
`;
		/** Insert the stylesheet once per document. */
		function ensureLiveStyles() {
			if (typeof document === "undefined") return;
			if (document.getElementById("dsh-live-styles") !== null) return;
			const style = document.createElement("style");
			style.id = LIVE_STYLE_ID;
			style.textContent = LIVE_STYLES;
			document.head.appendChild(style);
		}
		// src/client.tsx
		/**
		* dsh-live — browser entry.
		*
		* Registers the Live control in the composer's activity seat (right side,
		* immediately before Send, matching Codex's live voice placement) and owns the
		* runtime lifetime for the browser page.
		*/
		const name = "dsh-live";
		/** Services required for the slot registration and the official speech Remote. */
		const inject = [
			"slots",
			"sessions",
			"remote"
		];
		function apply(ctx) {
			ensureLiveStyles();
			const runtime = new LiveRuntime(ctx);
			try {
				ctx.inject?.(["remote.speech"], (scope) => {
					runtime.setSpeechRemote(scope.remote?.speech);
					scope.effect?.(() => () => runtime.setSpeechRemote(void 0), "dsh-live: speech remote lifetime");
				});
			} catch (error) {
				console.warn("[dsh-live] speech Remote is not available", error);
			}
			try {
				ctx.slots.inject("conversation.input.activity", () => ctx.slots.register({
					name: "conversation.input.activity",
					id: "dsh-live",
					priority: -20,
					inject: () => ({ runtime })
				}, LiveControl));
			} catch (error) {
				console.warn("[dsh-live] failed to register the composer Live control", error);
			}
			ctx.effect?.(() => () => {
				runtime.dispose();
			}, "dsh-live: browser runtime disposal");
		}
		exports.apply = apply;
		exports.inject = inject;
		exports.name = name;
		return module.exports;
	}
});
