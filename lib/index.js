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
function messageOf(error) {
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
	orphanTimer = null;
	stats = {
		streamsSeen: 0,
		streamsMatched: 0,
		lastStreamSession: "",
		lastStreamPurpose: "",
		sentences: 0,
		audioFrames: 0,
		ttsErrors: 0,
		interrupts: 0
	};
	setTts(tts) {
		this.tts = tts;
		this.broadcastAll("tts-info", { tts: readTtsInfo(tts) });
	}
	ttsInfo() {
		return readTtsInfo(this.tts);
	}
	activeSessionId() {
		return this.active?.sessionId ?? null;
	}
	isActive(sessionId) {
		return this.active?.sessionId === sessionId;
	}
	start(sessionId) {
		if (this.active?.sessionId === sessionId) return;
		if (this.active !== null) this.stop(this.active.sessionId);
		this.clearOrphanTimer();
		this.epoch++;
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
		this.publishSession(sessionId, "sentence", {
			sessionId,
			utteranceId,
			text: trimmed,
			tts: info.available
		});
		if (!info.available) return;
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
			tts: this.ttsInfo()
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
					for await (const chunk of tts.synthesize(spec, controller.signal)) {
						if (controller.signal.aborted || item.epoch !== this.epoch) break;
						const bytes = toBytes(chunk);
						for (let offset = 0; offset < bytes.byteLength; offset += FRAME_BYTES) {
							const slice = bytes.subarray(offset, Math.min(bytes.byteLength, offset + FRAME_BYTES));
							this.publishSession(item.sessionId, "audio", {
								sessionId: item.sessionId,
								utteranceId: item.utteranceId,
								seq: seq++,
								pcm: Buffer.from(slice).toString("base64")
							});
							this.stats.audioFrames++;
						}
					}
					if (!controller.signal.aborted && item.epoch === this.epoch) this.publishSession(item.sessionId, "audio-end", {
						sessionId: item.sessionId,
						utteranceId: item.utteranceId,
						frames: seq
					});
				} catch (error) {
					if (!controller.signal.aborted && item.epoch === this.epoch) {
						this.stats.ttsErrors++;
						this.publishSession(item.sessionId, "tts-error", {
							sessionId: item.sessionId,
							utteranceId: item.utteranceId,
							text: item.text,
							message: messageOf(error)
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
	if (typeof ctx.inject === "function") ctx.inject(["textToSpeech"], (scope) => {
		const service = scope.textToSpeech;
		hub.setTts(service ?? null);
		const effect = scope.effect;
		effect?.(() => () => hub.setTts(null), "dsh-live: textToSpeech lifetime");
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
				stats: hub.stats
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
					hub.start(sessionId);
					respondJson(res, 200, {
						ok: true,
						tts: hub.ttsInfo()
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
