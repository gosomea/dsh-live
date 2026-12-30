import { spawn } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
// src/host/live-hub.ts
/** PCM bytes per SSE audio frame (100 ms at 24 kHz, 16-bit mono). */
const FRAME_BYTES = 4800;
function readTtsInfo(tts) {
	if (tts === null) return {
		available: false,
		reason: "text-to-speech-unmounted"
	};
	let snapshot;
	try {
		snapshot = tts.snapshot();
	} catch {
		return {
			available: false,
			reason: "snapshot-failed"
		};
	}
	const provider = snapshot.providers?.find((item) => item.id === snapshot.selected) ?? snapshot.providers?.[0];
	if (provider === void 0) return {
		available: false,
		reason: "provider-not-registered"
	};
	const phase = provider.availability?.phase ?? "ready";
	const available = phase === "ready";
	return {
		available,
		phase,
		...available ? {} : { reason: provider.availability?.reason ?? "unavailable" },
		...provider.id === void 0 ? {} : { provider: provider.id },
		...provider.voice === void 0 ? {} : { voice: provider.voice },
		...provider.voices === void 0 ? {} : { voices: provider.voices },
		...provider.audio?.sampleRate === void 0 ? {} : { sampleRate: provider.audio.sampleRate }
	};
}
function messageOf$1(error) {
	if (error instanceof Error) return error.message;
	return String(error);
}
function writeEvent(res, event, data) {
	if (res.writableEnded || res.destroyed) return false;
	try {
		res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
		return true;
	} catch {
		return false;
	}
}
function toBytes(chunk) {
	if (chunk instanceof Uint8Array) return chunk;
	if (chunk instanceof ArrayBuffer) return new Uint8Array(chunk);
	if (ArrayBuffer.isView(chunk)) return new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength);
	if (typeof chunk === "string") return Buffer.from(chunk, "binary");
	return /* @__PURE__ */ new Uint8Array(0);
}
var LiveHub = class {
	clients = /* @__PURE__ */ new Set();
	active = null;
	epoch = 0;
	utteranceCounter = 0;
	queue = [];
	pumping = false;
	currentAbort = null;
	tts = null;
	ttsMode = "official";
	orphanTimer = null;
	stats = {
		streamsSeen: 0,
		streamsMatched: 0,
		lastStreamSession: "",
		lastStreamPurpose: "",
		sentences: 0,
		audioFrames: 0,
		rawChunks: 0,
		oddRawChunks: 0,
		partialFrames: 0,
		ttsErrors: 0,
		interrupts: 0,
		ttsMode: "official"
	};
	setTts(tts) {
		this.tts = tts;
		this.broadcastAll("tts-info", { tts: readTtsInfo(tts) });
	}
	ttsInfo() {
		return readTtsInfo(this.tts);
	}
	currentTtsMode() {
		return this.ttsMode;
	}
	activeSessionId() {
		return this.active?.sessionId ?? null;
	}
	isActive(sessionId) {
		return this.active?.sessionId === sessionId;
	}
	start(sessionId, ttsMode = "official") {
		if (this.active?.sessionId === sessionId) return;
		if (this.active !== null) this.stop(this.active.sessionId);
		this.clearOrphanTimer();
		this.epoch++;
		this.ttsMode = ttsMode;
		this.stats.ttsMode = ttsMode;
		this.active = { sessionId };
		this.orphanTimer = setTimeout(() => {
			this.orphanTimer = null;
			if (this.clients.size === 0 && this.active?.sessionId === sessionId) this.stop(sessionId);
		}, 15e3);
		this.orphanTimer.unref?.();
		this.broadcastAll("live", {
			active: true,
			sessionId
		});
	}
	stop(sessionId) {
		if (this.active === null) return;
		if (sessionId !== void 0 && this.active.sessionId !== sessionId) return;
		const previous = this.active.sessionId;
		this.clearOrphanTimer();
		this.epoch++;
		this.queue = [];
		try {
			this.currentAbort?.abort();
		} catch {}
		this.currentAbort = null;
		this.active = null;
		this.broadcastAll("live", {
			active: false,
			sessionId: previous
		});
	}
	interrupt(sessionId) {
		if (this.active?.sessionId !== sessionId) return;
		this.stats.interrupts++;
		this.epoch++;
		this.queue = [];
		try {
			this.currentAbort?.abort();
		} catch {}
		this.currentAbort = null;
		this.publishSession(sessionId, "interrupted", { sessionId });
	}
	/**
	* Switch the spoken-output path without invalidating the current model
	* stream's epoch, so later sentences in the same reply keep working.
	*/
	setTtsMode(sessionId, mode) {
		if (this.active?.sessionId !== sessionId) throw new Error("Live mode is not active for this session");
		if (this.ttsMode === mode) return this.ttsMode;
		this.ttsMode = mode;
		this.stats.ttsMode = mode;
		this.queue = [];
		try {
			this.currentAbort?.abort();
		} catch {}
		this.currentAbort = null;
		this.broadcastAll("tts-mode", {
			sessionId,
			ttsMode: mode,
			tts: this.ttsInfo()
		});
		return this.ttsMode;
	}
	/** Switch the saved TTS voice for the active Live session and notify every subscriber. */
	async setVoice(sessionId, voice) {
		if (this.active?.sessionId !== sessionId) throw new Error("Live mode is not active for this session");
		const tts = this.tts;
		if (tts === null) throw new Error("text-to-speech is unavailable");
		if (!readTtsInfo(tts).voices?.includes(voice)) throw new Error(`unknown voice: ${voice}`);
		if (typeof tts.configure !== "function") throw new Error("the configured TTS provider cannot switch voices");
		await tts.configure({ voice });
		const updated = readTtsInfo(tts);
		this.broadcastAll("tts-info", { tts: updated });
		return updated;
	}
	/** Called at the start of a main model stream for the active session. */
	beginStream(sessionId) {
		if (this.active?.sessionId !== sessionId) return null;
		this.stats.streamsMatched++;
		this.publishSession(sessionId, "turn-state", {
			sessionId,
			state: "thinking"
		});
		return this.epoch;
	}
	/** Queue one speakable sentence. Captions are emitted even without a TTS provider. */
	speak(sessionId, epoch, text) {
		if (this.active?.sessionId !== sessionId || epoch !== this.epoch) return;
		const trimmed = text.trim();
		if (trimmed === "") return;
		const utteranceId = `u${++this.utteranceCounter}`;
		this.stats.sentences++;
		const info = readTtsInfo(this.tts);
		const useOfficial = this.ttsMode === "official" && info.available;
		this.publishSession(sessionId, "sentence", {
			sessionId,
			utteranceId,
			text: trimmed,
			tts: useOfficial,
			ttsMode: this.ttsMode
		});
		if (!useOfficial) return;
		this.queue.push({
			sessionId,
			epoch,
			utteranceId,
			text: trimmed,
			sampleRate: info.sampleRate ?? 24e3
		});
		this.pump();
	}
	turnEnded(sessionId) {
		if (this.active?.sessionId !== sessionId) return;
		this.publishSession(sessionId, "turn-end", { sessionId });
		if (this.queue.length === 0 && !this.pumping) this.publishSession(sessionId, "tts-idle", { sessionId });
	}
	subscribe(sessionId, res) {
		this.clearOrphanTimer();
		const client = {
			sessionId,
			res
		};
		this.clients.add(client);
		writeEvent(res, "hello", {
			sessionId,
			protocol: 1,
			active: this.active?.sessionId === sessionId,
			activeSessionId: this.active?.sessionId ?? null,
			tts: this.ttsInfo(),
			ttsMode: this.ttsMode
		});
		return () => {
			this.clients.delete(client);
			if (this.clients.size === 0 && this.active !== null) this.stop(this.active.sessionId);
		};
	}
	ping() {
		for (const client of [...this.clients]) if (!client.res.writableEnded && !client.res.destroyed) try {
			client.res.write(": ping\n\n");
		} catch {
			this.clients.delete(client);
		}
		else this.clients.delete(client);
	}
	dispose() {
		this.clearOrphanTimer();
		try {
			this.currentAbort?.abort();
		} catch {}
		this.currentAbort = null;
		this.queue = [];
		this.active = null;
		for (const client of this.clients) try {
			client.res.end();
		} catch {}
		this.clients.clear();
	}
	publishSession(sessionId, event, data) {
		for (const client of [...this.clients]) {
			if (client.sessionId !== sessionId) continue;
			if (!writeEvent(client.res, event, data)) this.clients.delete(client);
		}
	}
	broadcastAll(event, data) {
		for (const client of [...this.clients]) if (!writeEvent(client.res, event, data)) this.clients.delete(client);
	}
	clearOrphanTimer() {
		if (this.orphanTimer !== null) clearTimeout(this.orphanTimer);
		this.orphanTimer = null;
	}
	async pump() {
		if (this.pumping) return;
		this.pumping = true;
		try {
			while (this.queue.length > 0) {
				const item = this.queue.shift();
				if (item.epoch !== this.epoch || this.active?.sessionId !== item.sessionId) continue;
				const tts = this.tts;
				const info = readTtsInfo(tts);
				if (tts === null || !info.available) {
					this.publishSession(item.sessionId, "tts-error", {
						sessionId: item.sessionId,
						utteranceId: item.utteranceId,
						text: item.text,
						message: info.reason ?? "text-to-speech-unavailable"
					});
					continue;
				}
				const controller = new AbortController();
				this.currentAbort = controller;
				this.publishSession(item.sessionId, "audio-start", {
					sessionId: item.sessionId,
					utteranceId: item.utteranceId,
					sampleRate: info.sampleRate ?? item.sampleRate
				});
				try {
					const spec = tts.resolve({ text: item.text });
					let seq = 0;
					let pending = Buffer.alloc(0);
					for await (const chunk of tts.synthesize(spec, controller.signal)) {
						if (controller.signal.aborted || item.epoch !== this.epoch) break;
						const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(toBytes(chunk));
						if (bytes.byteLength === 0) continue;
						this.stats.rawChunks++;
						if (bytes.byteLength % 2 !== 0) this.stats.oddRawChunks++;
						pending = pending.byteLength === 0 ? bytes : Buffer.concat([pending, bytes]);
						while (pending.byteLength >= FRAME_BYTES) {
							const frame = pending.subarray(0, FRAME_BYTES);
							pending = pending.subarray(FRAME_BYTES);
							this.publishAudioFrame(item, seq++, frame);
						}
					}
					if (!controller.signal.aborted && item.epoch === this.epoch) {
						const usable = pending.byteLength - pending.byteLength % 2;
						if (usable >= 2) {
							this.stats.partialFrames++;
							this.publishAudioFrame(item, seq++, pending.subarray(0, usable));
						}
						this.publishSession(item.sessionId, "audio-end", {
							sessionId: item.sessionId,
							utteranceId: item.utteranceId,
							frames: seq
						});
					}
				} catch (error) {
					if (!controller.signal.aborted && item.epoch === this.epoch) {
						this.stats.ttsErrors++;
						this.publishSession(item.sessionId, "tts-error", {
							sessionId: item.sessionId,
							utteranceId: item.utteranceId,
							text: item.text,
							message: messageOf$1(error)
						});
					}
				} finally {
					if (this.currentAbort === controller) this.currentAbort = null;
				}
			}
		} finally {
			this.pumping = false;
			if (this.queue.length > 0 && this.active !== null) this.pump();
			else if (this.active !== null) this.publishSession(this.active.sessionId, "tts-idle", { sessionId: this.active.sessionId });
		}
	}
	publishAudioFrame(item, seq, frame) {
		this.publishSession(item.sessionId, "audio", {
			sessionId: item.sessionId,
			utteranceId: item.utteranceId,
			seq,
			pcm: frame.toString("base64")
		});
		this.stats.audioFrames++;
	}
};
// src/host/speech-text.ts
/**
* Turn model Markdown into text that sounds natural when read by a Chinese
* voice. This is intentionally dependency-free: it removes what should not be
* spoken (code blocks, tables, HTML, images, long display formulas), keeps
* prose, and transliterates small inline formulas into short spoken Chinese.
*/
const SUPERSCRIPT = {
	"2": "的平方",
	"3": "的立方"
};
function superscript(exponent) {
	const e = exponent.trim();
	if (SUPERSCRIPT[e] !== void 0) return ` ${SUPERSCRIPT[e]} `;
	return ` 的 ${e} 次方 `;
}
/** Convert one inline formula into short Chinese speech. Unknown commands are dropped. */
function speakFormula(formula) {
	let s = formula;
	for (let i = 0; i < 5; i++) {
		const before = s;
		s = s.replace(/\\frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, " $1 除以 $2 ");
		s = s.replace(/\\sqrt\s*\{([^{}]+)\}/g, " 根号 $1 ");
		s = s.replace(/\\(?:text|mathrm|mathbf|operatorname)\s*\{([^{}]+)\}/g, " $1 ");
		if (s === before) break;
	}
	s = s.replace(/\\(?:left|right|displaystyle|textstyle|quad|qquad|,|;|!|:|\s)/g, " ").replace(/\\(?:cdot|times)\b/g, " 乘 ").replace(/\\div\b/g, " 除以 ").replace(/\\pm\b/g, " 正负 ").replace(/\\(?:leq?|le)\b/g, " 小于等于 ").replace(/\\(?:geq?|ge)\b/g, " 大于等于 ").replace(/\\(?:neq?|ne)\b/g, " 不等于 ").replace(/\\approx\b/g, " 约等于 ").replace(/\\infty\b/g, " 无穷大 ").replace(/\\angle\b/g, " 角 ").replace(/\\triangle\b/g, " 三角形 ").replace(/\\alpha\b/g, " 阿尔法 ").replace(/\\beta\b/g, " 贝塔 ").replace(/\\gamma\b/g, " 伽马 ").replace(/\\delta\b/g, " 德尔塔 ").replace(/\\Delta\b/g, " 德尔塔 ").replace(/\\theta\b/g, " 西塔 ").replace(/\\lambda\b/g, " 兰姆达 ").replace(/\\mu\b/g, " 缪 ").replace(/\\pi\b/g, " 派 ").replace(/\\(sin|cos|tan|cot|log|ln|max|min)\b/g, " $1 ").replace(/\^\s*\{\s*([^{}]+?)\s*\}/g, (_m, exponent) => superscript(exponent)).replace(/\^\s*([0-9A-Za-z+\-])/g, (_m, exponent) => superscript(exponent)).replace(/_\s*\{\s*([^{}]+?)\s*\}/g, " $1 ").replace(/_\s*([0-9A-Za-z])/g, " $1 ").replace(/\\[a-zA-Z]+/g, " ").replace(/[{}]/g, " ").replace(/=/g, " 等于 ").replace(/\+/g, " 加 ").replace(/(?<=[\p{L}\p{N})\]])\s*[-−–—]\s*(?=[\p{L}\p{N}(])/gu, " 减 ").replace(/[−–—]/g, " ").replace(/×/g, " 乘 ").replace(/÷/g, " 除以 ").replace(/±/g, " 正负 ").replace(/≤/g, " 小于等于 ").replace(/≥/g, " 大于等于 ").replace(/≠/g, " 不等于 ").replace(/≈/g, " 约等于 ").replace(/</g, " 小于 ").replace(/>/g, " 大于 ").replace(/-/g, " ").replace(/\s+/g, " ").trim();
	return s;
}
/**
* Reduce one chunk of model Markdown to readable prose. Stateful streaming
* concerns (fenced code across chunks) are handled by SpeechStream.
*/
function cleanForSpeech(input) {
	if (input === "") return "";
	let text = input.replace(/\r\n?/g, "\n");
	text = text.replace(/```[\s\S]*?```/g, "\n");
	const unclosed = text.indexOf("```");
	if (unclosed >= 0) text = text.slice(0, unclosed);
	text = text.replace(/<think[\s\S]*?<\/think>/gi, " ");
	text = text.replace(/<[^>]+>/g, " ");
	text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, " ");
	text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
	text = text.split("\n").filter((line) => {
		const t = line.trim();
		if (t === "") return false;
		if (/^\|.*\|$/.test(t)) return false;
		if (/^[-*_]{3,}$/.test(t)) return false;
		return true;
	}).join("\n");
	text = text.replace(/\$\$[\s\S]+?\$\$/g, " ");
	text = text.replace(/(?<!\\)\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\d)/g, (_m, inner) => ` ${speakFormula(inner)} `);
	text = text.split("\n").map((line) => line.replace(/^\s{0,3}>\s?/, "").replace(/^\s{0,3}#{1,6}\s+/, "").replace(/^\s{0,3}[-*+]\s+/, "").replace(/^\s{0,3}\d{1,3}[.)、]\s+/, "")).join("\n");
	text = text.replace(/`([^`\n]+)`/g, "$1");
	text = text.replace(/\*\*|__|~~/g, "");
	text = text.replace(/(?<![\w*])\*(?!\s)([^*\n]+?)\*(?![\w*])/g, "$1");
	text = text.replace(/\\([\\`*_{}\[\]()#+\-.!>])/g, "$1");
	text = text.replace(/\$/g, " ");
	return text.replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{2,}/g, "\n").trim();
}
// src/host/speech-stream.ts
/**
* Incremental Markdown-to-speech extraction for a streaming model reply.
* It recognises fenced code blocks and table rows line by line, splits prose
* at sentence boundaries as soon as a sentence is complete (so TTS can start
* before the whole answer finishes), and flushes the tail at stream end.
*/
const STRONG = /* @__PURE__ */ new Set([
	"。",
	"！",
	"？",
	"!",
	"?",
	"…",
	"；",
	";"
]);
const CLOSERS = /* @__PURE__ */ new Set([
	"”",
	"’",
	"」",
	"』",
	"）",
	")",
	"】",
	"]",
	"》",
	"\"",
	"'"
]);
const WEAK = /* @__PURE__ */ new Set([
	"，",
	",",
	"、",
	"：",
	":"
]);
/** First sentence boundary in text, or undefined. */
function findBoundary(text) {
	for (let i = 0; i < text.length; i++) {
		const char = text[i];
		if (char === "\n") return {
			end: i + 1,
			strong: true
		};
		if (STRONG.has(char)) {
			let end = i + 1;
			while (end < text.length && (STRONG.has(text[end]) || CLOSERS.has(text[end]))) end++;
			return {
				end,
				strong: true
			};
		}
		if (char === ".") {
			const next = text[i + 1];
			if (next === void 0) return void 0;
			if (/[\s\u3000]/.test(next) || /[\u2E80-\u9FFF\uF900-\uFAFF]/.test(next)) {
				let end = i + 1;
				while (end < text.length && CLOSERS.has(text[end])) end++;
				return {
					end,
					strong: true
				};
			}
		}
	}
}
function findWeakCut(text, limit) {
	for (let i = Math.min(limit, text.length) - 1; i >= Math.floor(limit * .45); i--) {
		const char = text[i];
		if (WEAK.has(char) || char === " " || char === "\n") return i + 1;
	}
	return Math.min(limit, text.length);
}
/** Stateful reader for one model stream. */
var SpeechStream = class {
	maxChars;
	pending = "";
	line = "";
	inFence = false;
	constructor(options = {}) {
		this.maxChars = Math.max(48, options.maxChars ?? 180);
	}
	/** Feed one text delta. Returns zero or more complete sentences ready for TTS. */
	feed(delta) {
		if (!delta) return [];
		const out = [];
		this.line += delta.replace(/\r\n?/g, "\n");
		let newline = this.line.indexOf("\n");
		while (newline >= 0) {
			const rawLine = this.line.slice(0, newline);
			this.line = this.line.slice(newline + 1);
			this.consumeLine(rawLine);
			newline = this.line.indexOf("\n");
		}
		this.extractPending(out);
		this.extractLine(out);
		return out;
	}
	/** Finish the stream. Drops an unclosed code fence and speaks the remaining prose tail. */
	flush() {
		const out = [];
		if (this.inFence) {
			this.inFence = false;
			this.line = "";
			this.pending = "";
			return out;
		}
		const trimmed = this.line.trimStart();
		if (trimmed !== "" && !trimmed.startsWith("```") && !trimmed.startsWith("|")) this.pending += this.line + "\n";
		this.line = "";
		this.extractPending(out);
		if (this.pending.trim() !== "") {
			this.emit(out, this.pending);
			this.pending = "";
		}
		return out;
	}
	consumeLine(rawLine) {
		const trimmed = rawLine.trim();
		if (trimmed.startsWith("```")) {
			this.inFence = !this.inFence;
			return;
		}
		if (this.inFence) return;
		if (trimmed === "") {
			this.pending += "\n";
			return;
		}
		if (/^\|.*\|$/.test(trimmed)) return;
		if (/^[-*_]{3,}$/.test(trimmed)) return;
		this.pending += rawLine + "\n";
	}
	extractPending(out) {
		for (;;) {
			const boundary = findBoundary(this.pending);
			if (boundary !== void 0) {
				this.emit(out, this.pending.slice(0, boundary.end));
				this.pending = this.pending.slice(boundary.end).replace(/^[ \t\n]+/, "");
				continue;
			}
			if (this.pending.length > this.maxChars) {
				const cut = findWeakCut(this.pending, this.maxChars);
				this.emit(out, this.pending.slice(0, cut));
				this.pending = this.pending.slice(cut).replace(/^[ \t\n]+/, "");
				continue;
			}
			break;
		}
	}
	extractLine(out) {
		const trimmed = this.line.trimStart();
		if (trimmed === "" || trimmed.startsWith("```") || trimmed.startsWith("|")) return;
		for (;;) {
			const boundary = findBoundary(this.line);
			if (boundary !== void 0) {
				this.emit(out, this.line.slice(0, boundary.end));
				this.line = this.line.slice(boundary.end).replace(/^[ \t]+/, "");
				continue;
			}
			if (this.line.length > this.maxChars) {
				const cut = findWeakCut(this.line, this.maxChars);
				this.emit(out, this.line.slice(0, cut));
				this.line = this.line.slice(cut).replace(/^[ \t]+/, "");
				continue;
			}
			break;
		}
	}
	emit(out, raw) {
		const cleaned = cleanForSpeech(raw);
		if (cleaned !== "") out.push(cleaned);
	}
};
// src/host/qwen3-asr.ts
/**
* Qwen3-ASR provider for DSH's official speech-to-text service.
*
* The model runs in a long-lived Python sidecar on the local GPU. Presence of
* the interpreter and model is checked at startup; when either is missing the
* provider is simply not registered, so Voice Input's automatic selection
* falls back to its other providers (SenseVoice by default).
*/
const QWEN3_ASR_ID = "qwen3-asr";
const QWEN3_LANGUAGES = [
	"auto",
	"zh",
	"en",
	"yue"
];
function isFile(path) {
	try {
		return existsSync(path) && statSync(path).isFile();
	} catch {
		return false;
	}
}
function isDirectory(path) {
	try {
		return existsSync(path) && statSync(path).isDirectory();
	} catch {
		return false;
	}
}
function messageOf(error) {
	if (error instanceof Error) return error.message;
	return String(error);
}
function modelLabel(model) {
	const name = basename(model.replace(/[\\/]+$/, ""));
	if (/1\.7[Bb]/i.test(name)) return "Qwen3-ASR 1.7B";
	if (/0\.6[Bb]/i.test(name)) return "Qwen3-ASR 0.6B";
	if (name === "" || name === "model") return "Qwen3-ASR";
	return name;
}
function defaultDshHome(env) {
	return resolve(env.DSH_HOME && env.DSH_HOME.trim() !== "" ? env.DSH_HOME : join(homedir(), ".dsh"));
}
function bundledSidecar() {
	return fileURLToPath(new URL("../python/qwen3_asr_sidecar.py", import.meta.url));
}
/** Resolve the local installation and return either a binding or the reason it is unavailable. */
function resolveQwen3Asr(options = {}) {
	const env = options.env ?? process.env;
	const config = options.config ?? {};
	if (config.enabled === false || env.DSH_QWEN3_ASR_DISABLED === "1" || env.DSH_QWEN3_ASR_DISABLED === "true") return {
		available: false,
		reason: "disabled"
	};
	const dshHome = defaultDshHome(env);
	const root = join(dshHome, "qwen3-asr");
	const script = config.script ?? env.DSH_QWEN3_ASR_SCRIPT ?? options.defaultScript ?? bundledSidecar();
	if (!isFile(script)) return {
		available: false,
		reason: "sidecar-script-not-found"
	};
	const python = [
		config.python,
		env.DSH_QWEN3_ASR_PYTHON,
		process.platform === "win32" ? join(root, "venv", "Scripts", "python.exe") : join(root, "venv", "bin", "python")
	].filter((item) => typeof item === "string" && item.trim() !== "").find(isFile);
	if (python === void 0) return {
		available: false,
		reason: "python-not-found"
	};
	let model = config.model ?? env.DSH_QWEN3_ASR_MODEL;
	if (model === void 0 || model.trim() === "") model = [join(root, "Qwen3-ASR-1.7B"), join(root, "Qwen3-ASR-0.6B")].find((item) => isFile(join(item, "config.json")));
	if (model === void 0 || model.trim() === "") return {
		available: false,
		reason: "model-not-found"
	};
	const localModel = isDirectory(model) && isFile(join(model, "config.json"));
	if ((isDirectory(model) || /[\\/]/.test(model)) && !localModel) return {
		available: false,
		reason: "model-not-found"
	};
	const explicitModel = config.model !== void 0 || env.DSH_QWEN3_ASR_MODEL !== void 0 && env.DSH_QWEN3_ASR_MODEL !== "";
	if (!localModel && !explicitModel) return {
		available: false,
		reason: "model-not-found"
	};
	const device = config.device ?? env.DSH_QWEN3_ASR_DEVICE ?? "cuda:0";
	const dtype = config.dtype ?? env.DSH_QWEN3_ASR_DTYPE ?? "bfloat16";
	const maxNewTokens = config.maxNewTokens ?? 512;
	const startupTimeoutMs = config.startupTimeoutMs ?? 24e4;
	const requestTimeoutMs = config.requestTimeoutMs ?? 12e4;
	const label = `${modelLabel(model)} (local GPU)`;
	const client = new Qwen3AsrClient({
		python,
		script,
		model,
		localModel,
		device,
		dtype,
		maxNewTokens,
		startupTimeoutMs,
		requestTimeoutMs,
		label
	}, options.logger);
	return {
		available: true,
		provider: {
			info: {
				id: QWEN3_ASR_ID,
				name: label,
				location: "host-local",
				languages: QWEN3_LANGUAGES
			},
			transcribe: async (input, signal) => await client.transcribe(input.audio, input.language, signal)
		},
		client,
		label,
		model,
		device
	};
}
var Qwen3AsrClient = class {
	child = null;
	reader = null;
	readyPromise = null;
	resolveReady = null;
	rejectReady = null;
	isReady = false;
	starting = false;
	disposed = false;
	nextId = 0;
	pending = /* @__PURE__ */ new Map();
	stderrTail = [];
	loadMs = null;
	lastInferenceMs = null;
	lastError = null;
	spec;
	logger;
	constructor(spec, logger) {
		this.spec = spec;
		this.logger = logger;
	}
	status() {
		return {
			available: true,
			providerId: QWEN3_ASR_ID,
			state: this.isReady ? "ready" : this.starting ? "loading" : this.lastError === null ? "cold" : "failed",
			label: this.spec.label,
			model: modelLabel(this.spec.model),
			device: this.spec.device,
			dtype: this.spec.dtype,
			loadMs: this.loadMs,
			lastInferenceMs: this.lastInferenceMs,
			lastError: this.lastError
		};
	}
	/** Start loading the model in the background; safe to call repeatedly. */
	warm() {
		this.ensureReady().catch((error) => {
			this.lastError = messageOf(error);
			this.logger?.warn?.(`[dsh-live] Qwen3-ASR warm-up failed: ${this.lastError}`);
		});
	}
	async transcribe(wav, language, signal) {
		signal.throwIfAborted();
		await this.ensureReady();
		signal.throwIfAborted();
		const child = this.child;
		if (child === null || !this.isReady) throw new Error("Qwen3-ASR sidecar is not ready");
		const id = `q${++this.nextId}`;
		const hint = QWEN3_LANGUAGES.includes(language) ? language : "auto";
		const wav_b64 = Buffer.from(wav).toString("base64");
		const reply = await new Promise((resolve, reject) => {
			const timer = setTimeout(() => {
				this.pending.delete(id);
				reject(/* @__PURE__ */ new Error("Qwen3-ASR request timed out"));
			}, this.spec.requestTimeoutMs);
			timer.unref?.();
			const onAbort = () => {
				clearTimeout(timer);
				this.pending.delete(id);
				reject(/* @__PURE__ */ new Error("Qwen3-ASR request aborted"));
			};
			signal.addEventListener("abort", onAbort, { once: true });
			this.pending.set(id, {
				resolve: (value) => {
					clearTimeout(timer);
					signal.removeEventListener("abort", onAbort);
					resolve(value);
				},
				reject: (error) => {
					clearTimeout(timer);
					signal.removeEventListener("abort", onAbort);
					reject(error);
				}
			});
			try {
				child.stdin.write(`${JSON.stringify({
					id,
					wav_b64,
					language: hint
				})}\n`);
			} catch (error) {
				this.pending.delete(id);
				clearTimeout(timer);
				signal.removeEventListener("abort", onAbort);
				reject(error instanceof Error ? error : new Error(String(error)));
			}
		});
		if (!reply.ok) throw new Error(reply.error ?? "Qwen3-ASR failed");
		const inferenceMs = Number(reply.inference_ms ?? 0);
		this.lastInferenceMs = inferenceMs;
		return {
			text: String(reply.text ?? ""),
			audioSeconds: Number(reply.audio_seconds ?? 0),
			inferenceSeconds: inferenceMs / 1e3
		};
	}
	async dispose() {
		if (this.disposed) return;
		this.disposed = true;
		this.isReady = false;
		this.starting = false;
		const error = /* @__PURE__ */ new Error("Qwen3-ASR provider disposed");
		for (const pending of this.pending.values()) pending.reject(error);
		this.pending.clear();
		this.rejectReady?.(error);
		this.rejectReady = null;
		this.resolveReady = null;
		const child = this.child;
		this.child = null;
		this.reader?.close();
		this.reader = null;
		if (child !== null && child.exitCode === null) {
			try {
				child.stdin.write("{\"type\":\"shutdown\"}\n");
			} catch {}
			const killTimer = setTimeout(() => {
				try {
					child.kill();
				} catch {}
			}, 1500);
			killTimer.unref?.();
			await new Promise((resolve) => {
				if (child.exitCode !== null) {
					resolve();
					return;
				}
				const timer = setTimeout(() => {
					try {
						child.kill();
					} catch {}
					resolve();
				}, 2500);
				timer.unref?.();
				child.once("exit", () => {
					clearTimeout(timer);
					clearTimeout(killTimer);
					resolve();
				});
			});
		}
	}
	ensureReady() {
		if (this.disposed) return Promise.reject(/* @__PURE__ */ new Error("Qwen3-ASR provider disposed"));
		if (this.isReady && this.child !== null) return Promise.resolve();
		if (this.readyPromise !== null) return this.readyPromise;
		this.readyPromise = this.start().finally(() => {
			this.readyPromise = null;
		});
		return this.readyPromise;
	}
	start() {
		this.stopChild();
		this.isReady = false;
		this.starting = true;
		this.lastError = null;
		const args = [
			this.spec.script,
			"--model",
			this.spec.model,
			"--device",
			this.spec.device,
			"--dtype",
			this.spec.dtype,
			"--max-new-tokens",
			String(this.spec.maxNewTokens)
		];
		const env = {
			...process.env,
			...this.spec.localModel ? { HF_HUB_OFFLINE: "1" } : {},
			PYTHONIOENCODING: "utf-8",
			PYTHONUTF8: "1",
			TRANSFORMERS_VERBOSITY: "error"
		};
		return new Promise((resolve, reject) => {
			let settled = false;
			const finish = (error) => {
				if (settled) return;
				settled = true;
				clearTimeout(timer);
				this.resolveReady = null;
				this.rejectReady = null;
				this.starting = false;
				if (error !== void 0) {
					this.lastError = error.message;
					reject(error);
				} else resolve();
			};
			const timer = setTimeout(() => {
				const error = /* @__PURE__ */ new Error(`Qwen3-ASR start timed out after ${this.spec.startupTimeoutMs} ms`);
				this.stopChild();
				finish(error);
			}, this.spec.startupTimeoutMs);
			timer.unref?.();
			let child;
			try {
				child = spawn(this.spec.python, args, {
					stdio: [
						"pipe",
						"pipe",
						"pipe"
					],
					windowsHide: true,
					env
				});
			} catch (error) {
				finish(error instanceof Error ? error : new Error(String(error)));
				return;
			}
			this.child = child;
			this.stderrTail = [];
			this.resolveReady = () => finish();
			this.rejectReady = (error) => finish(error);
			const reader = createInterface({
				input: child.stdout,
				crlfDelay: Infinity
			});
			this.reader = reader;
			reader.on("line", (line) => {
				if (line.trim() === "") return;
				let message;
				try {
					const parsed = JSON.parse(line);
					if (parsed === null || typeof parsed !== "object") return;
					message = parsed;
				} catch {
					return;
				}
				if (message.event === "ready") {
					this.isReady = true;
					this.loadMs = typeof message.load_ms === "number" ? message.load_ms : null;
					this.lastError = null;
					const resolveReady = this.resolveReady;
					this.resolveReady = null;
					this.rejectReady = null;
					this.starting = false;
					resolveReady?.();
					return;
				}
				if (message.event === "fatal") {
					const error = new Error(typeof message.error === "string" ? message.error : "Qwen3-ASR sidecar failed to start");
					this.lastError = error.message;
					this.rejectReady?.(error);
					return;
				}
				const id = message.id;
				if (typeof id !== "string") return;
				const pending = this.pending.get(id);
				if (pending !== void 0) {
					this.pending.delete(id);
					pending.resolve(message);
				}
			});
			child.stderr.on("data", (chunk) => {
				const text = chunk.toString("utf8");
				for (const line of text.split(/\r?\n/)) {
					if (line.trim() === "") continue;
					this.stderrTail.push(line.trim());
					if (this.stderrTail.length > 24) this.stderrTail.shift();
				}
			});
			child.on("error", (error) => {
				this.handleExit(child, /* @__PURE__ */ new Error(`Qwen3-ASR sidecar error: ${error.message}`));
			});
			child.on("exit", (code, signal) => {
				const tail = this.stderrTail.length > 0 ? `: ${this.stderrTail.slice(-3).join(" | ").slice(0, 400)}` : "";
				this.handleExit(child, /* @__PURE__ */ new Error(`Qwen3-ASR sidecar exited (code=${String(code)}, signal=${String(signal)})${tail}`));
			});
		});
	}
	handleExit(child, error) {
		if (this.child !== child) return;
		this.child = null;
		this.isReady = false;
		this.starting = false;
		this.lastError = error.message;
		this.reader?.close();
		this.reader = null;
		const rejectReady = this.rejectReady;
		this.resolveReady = null;
		this.rejectReady = null;
		for (const pending of this.pending.values()) pending.reject(error);
		this.pending.clear();
		rejectReady?.(error);
	}
	stopChild() {
		const child = this.child;
		this.child = null;
		this.reader?.close();
		this.reader = null;
		this.isReady = false;
		if (child !== null && child.exitCode === null) try {
			child.kill();
		} catch {}
	}
};
// src/index.ts
const name = "dsh-live";
/** Only the web server is required: TTS is optional and falls back to browser voices. */
const inject = ["webServer"];
const PREFIX = "/dsh-live";
const BODY_LIMIT = 65536;
function respondJson(res, status, body) {
	if (res.writableEnded) return;
	const payload = JSON.stringify(body);
	res.writeHead(status, {
		"Content-Type": "application/json; charset=utf-8",
		"Content-Length": Buffer.byteLength(payload),
		"Cache-Control": "no-store"
	});
	res.end(payload);
}
function readJson(req) {
	return new Promise((resolve, reject) => {
		let size = 0;
		const chunks = [];
		req.on("data", (chunk) => {
			size += chunk.byteLength;
			if (size > BODY_LIMIT) {
				reject(/* @__PURE__ */ new Error("request body too large"));
				req.destroy();
				return;
			}
			chunks.push(chunk);
		});
		req.on("end", () => {
			try {
				const text = Buffer.concat(chunks).toString("utf8").trim();
				const parsed = text === "" ? {} : JSON.parse(text);
				if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
					reject(/* @__PURE__ */ new Error("JSON object expected"));
					return;
				}
				resolve(parsed);
			} catch (error) {
				reject(error instanceof Error ? error : new Error(String(error)));
			}
		});
		req.on("error", reject);
	});
}
function sessionIdOf(body) {
	const value = body.sessionId;
	if (typeof value !== "string" || value.length === 0 || value.length > 512) throw new Error("sessionId must be a non-empty string");
	return value;
}
function ttsModeOf(value) {
	if (value === "official" || value === "system") return value;
	throw new Error("ttsMode must be \"official\" or \"system\"");
}
async function* observeStream(inner, sessionId, epoch, hub) {
	const speech = new SpeechStream({ maxChars: 180 });
	let finishReason = null;
	const emit = (sentences) => {
		for (const sentence of sentences) hub.speak(sessionId, epoch, sentence);
	};
	try {
		for await (const chunk of inner) {
			if (chunk?.type === "text-delta" && typeof chunk.text === "string" && chunk.text !== "") {
				if (hub.isActive(sessionId)) emit(speech.feed(chunk.text));
			}
			if (chunk?.type === "finish") finishReason = chunk.reason;
			yield chunk;
		}
	} finally {
		if (!(finishReason !== null && typeof finishReason === "object" && finishReason.kind === "aborted") && hub.isActive(sessionId)) {
			const flushed = speech.flush();
			for (const sentence of flushed) hub.speak(sessionId, epoch, sentence);
		}
	}
}
function apply(ctx, config = {}) {
	const hub = new LiveHub();
	const keepaliveMs = config.keepaliveMs ?? 15e3;
	let keepalive;
	let qwen3Binding = null;
	let qwen3Reason = null;
	let qwen3Registered = false;
	const qwen3Status = () => {
		if (qwen3Binding !== null) return {
			...qwen3Binding.client.status(),
			registered: qwen3Registered
		};
		return {
			available: false,
			registered: false,
			reason: qwen3Reason ?? "not-initialized"
		};
	};
	if (typeof ctx.inject === "function") ctx.inject(["textToSpeech"], (scope) => {
		const service = scope.textToSpeech;
		hub.setTts(service ?? null);
		const effect = scope.effect;
		effect?.(() => () => hub.setTts(null), "dsh-live: textToSpeech lifetime");
	});
	if (typeof ctx.inject === "function") ctx.inject(["speechToText"], (scope) => {
		const registry = scope.speechToText;
		if (registry === void 0 || typeof registry.register !== "function") return;
		const resolved = resolveQwen3Asr({
			config: config.qwen3Asr,
			env: process.env,
			logger: ctx.logger
		});
		if (!resolved.available) {
			qwen3Reason = resolved.reason;
			return;
		}
		try {
			const unregister = registry.register(resolved.provider);
			qwen3Binding = resolved;
			qwen3Registered = true;
			qwen3Reason = null;
			ctx.logger?.info?.(`[dsh-live] ${resolved.label} speech provider registered`);
			if (config.qwen3Asr?.warmOnLoad !== false) resolved.client.warm();
			const effect = scope.effect;
			effect?.(() => async () => {
				qwen3Registered = false;
				if (qwen3Binding === resolved) qwen3Binding = null;
				await resolved.client.dispose();
				await Promise.resolve(unregister());
			}, "dsh-live: qwen3-asr provider lifetime");
		} catch (error) {
			qwen3Reason = `register-failed: ${error instanceof Error ? error.message : String(error)}`;
			qwen3Binding = null;
			qwen3Registered = false;
			ctx.logger?.warn?.(`[dsh-live] Qwen3-ASR provider registration failed: ${qwen3Reason}`);
			resolved.client.dispose();
		}
	});
	ctx.on?.("llm/stream", ((options, next) => {
		const sessionId = options?.sessionId;
		hub.stats.streamsSeen++;
		hub.stats.lastStreamSession = typeof sessionId === "string" ? sessionId : String(sessionId);
		hub.stats.lastStreamPurpose = options?.purpose === void 0 ? "" : String(options.purpose);
		if (typeof sessionId !== "string" || options?.purpose !== void 0) return next();
		const epoch = hub.beginStream(sessionId);
		if (epoch === null) return next();
		return observeStream(next(), sessionId, epoch, hub);
	}));
	const turnEnd = (payload) => {
		const id = payload?.agent?.id;
		if (typeof id === "string") hub.turnEnded(id);
	};
	ctx.on?.("agent/turn-stopping", turnEnd);
	ctx.on?.("agent/error", turnEnd);
	const handler = (req, res) => {
		let url;
		try {
			url = new URL(req.url ?? "/", "http://localhost");
		} catch {
			respondJson(res, 400, {
				ok: false,
				error: "bad-url"
			});
			return;
		}
		const path = url.pathname;
		if (req.method === "GET" && path === `${PREFIX}/health`) {
			respondJson(res, 200, {
				ok: true,
				name: "dsh-live",
				activeSessionId: hub.activeSessionId(),
				tts: hub.ttsInfo(),
				ttsMode: hub.currentTtsMode(),
				stats: hub.stats,
				qwen3Asr: qwen3Status()
			});
			return;
		}
		if (req.method === "GET" && path === `${PREFIX}/events`) {
			const sessionId = url.searchParams.get("sessionId");
			if (sessionId === null || sessionId === "" || sessionId.length > 512) {
				respondJson(res, 400, {
					ok: false,
					error: "sessionId required"
				});
				return;
			}
			res.writeHead(200, {
				"Content-Type": "text/event-stream; charset=utf-8",
				"Cache-Control": "no-cache, no-transform",
				Connection: "keep-alive",
				"X-Accel-Buffering": "no"
			});
			res.flushHeaders?.();
			res.write("retry: 2000\n\n");
			const unsubscribe = hub.subscribe(sessionId, res);
			let closed = false;
			const close = () => {
				if (closed) return;
				closed = true;
				unsubscribe();
			};
			req.on("close", close);
			res.on("close", close);
			return;
		}
		if (req.method === "POST" && path.startsWith(`${PREFIX}/`)) {
			const action = path.slice(10);
			return readJson(req).then((body) => {
				if (action === "start") {
					const sessionId = sessionIdOf(body);
					const ttsMode = body.ttsMode === void 0 ? "official" : ttsModeOf(body.ttsMode);
					hub.start(sessionId, ttsMode);
					qwen3Binding?.client.warm();
					respondJson(res, 200, {
						ok: true,
						tts: hub.ttsInfo(),
						ttsMode: hub.currentTtsMode(),
						asr: qwen3Status()
					});
					return;
				}
				if (action === "stop") {
					hub.stop(typeof body.sessionId === "string" ? body.sessionId : void 0);
					respondJson(res, 200, { ok: true });
					return;
				}
				if (action === "interrupt") {
					hub.interrupt(sessionIdOf(body));
					respondJson(res, 200, { ok: true });
					return;
				}
				if (action === "tts-mode") {
					const sessionId = sessionIdOf(body);
					respondJson(res, 200, {
						ok: true,
						ttsMode: hub.setTtsMode(sessionId, ttsModeOf(body.ttsMode)),
						tts: hub.ttsInfo()
					});
					return;
				}
				if (action === "voice") {
					const sessionId = sessionIdOf(body);
					const voice = body.voice;
					if (typeof voice !== "string" || voice.length === 0 || voice.length > 128) {
						respondJson(res, 400, {
							ok: false,
							error: "voice must be a non-empty string"
						});
						return;
					}
					return hub.setVoice(sessionId, voice).then((tts) => {
						respondJson(res, 200, {
							ok: true,
							tts
						});
					}).catch((error) => {
						respondJson(res, 400, {
							ok: false,
							error: error instanceof Error ? error.message : String(error)
						});
					});
				}
				respondJson(res, 404, {
					ok: false,
					error: "unknown-action"
				});
			}).catch((error) => {
				respondJson(res, 400, {
					ok: false,
					error: error instanceof Error ? error.message : String(error)
				});
			});
		}
		respondJson(res, 404, {
			ok: false,
			error: "not-found"
		});
	};
	const mount = () => {
		const dispose = ctx.webServer.register({
			kind: "prefix",
			path: PREFIX,
			handler
		});
		keepalive = setInterval(() => hub.ping(), keepaliveMs);
		keepalive.unref?.();
		return () => {
			if (keepalive !== void 0) clearInterval(keepalive);
			hub.dispose();
			dispose();
		};
	};
	if (typeof ctx.effect === "function") ctx.effect(mount, "dsh-live: authenticated routes and stream tap");
	else mount();
}
export { apply, inject, name };
