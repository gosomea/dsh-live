window.__ModuleLoader__.load({
	id: "dsh-live",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		let react = require("react");
		let react_dom = require("react-dom");
		let react_jsx_runtime = require("react/jsx-runtime");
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
		// src/client/aec.ts
		const DEFAULT_FILTER_LENGTH = 1024;
		const DEFAULT_DELAY = 0;
		const DEFAULT_STEP = .1;
		const DEFAULT_EPSILON = 1e-6;
		const MIN_REF_NORM = 1e-7;
		var NlmsAec = class {
			weights;
			reference;
			filterLength;
			delay;
			step;
			epsilon;
			cursor = 0;
			filled = 0;
			frozen = false;
			constructor(options = {}) {
				this.filterLength = Math.max(16, Math.floor(options.filterLength ?? DEFAULT_FILTER_LENGTH));
				this.delay = Math.max(0, Math.floor(options.delay ?? DEFAULT_DELAY));
				this.step = Math.min(1.5, Math.max(.01, options.step ?? DEFAULT_STEP));
				this.epsilon = Math.max(1e-12, options.epsilon ?? DEFAULT_EPSILON);
				this.weights = new Float32Array(this.filterLength);
				this.reference = new Float32Array(this.delay + this.filterLength);
			}
			setFrozen(frozen) {
				this.frozen = frozen;
			}
			reset() {
				this.weights.fill(0);
				this.reference.fill(0);
				this.cursor = 0;
				this.filled = 0;
				this.frozen = false;
			}
			process(microphone, speakerReference) {
				const length = microphone.length;
				const output = new Float32Array(length);
				if (length === 0) return output;
				const bufferLength = this.reference.length;
				let cursor = this.cursor;
				for (let index = 0; index < length; index++) {
					let value = index < speakerReference.length ? speakerReference[index] : 0;
					if (!Number.isFinite(value) && !Number.isNaN(value)) value = 0;
					this.reference[cursor] = value;
					cursor = (cursor + 1) % bufferLength;
					this.filled = Math.min(this.filled + 1, bufferLength);
					const desired = microphone[index];
					if (this.filled < this.delay + this.filterLength) {
						output[index] = Number.isFinite(desired) ? desired : 0;
						continue;
					}
					let estimate = 0;
					let norm = 0;
					let tap = (cursor - 1 - this.delay + bufferLength) % bufferLength;
					for (let filter = 0; filter < this.filterLength; filter++) {
						const sample = this.reference[tap];
						estimate += this.weights[filter] * sample;
						norm += sample * sample;
						tap = (tap - 1 + bufferLength) % bufferLength;
					}
					const error = desired - estimate;
					const safeError = Number.isFinite(error) ? error : 0;
					output[index] = safeError;
					if (norm > MIN_REF_NORM && !this.frozen) {
						const gain = this.step * safeError / (norm + this.epsilon);
						tap = (cursor - 1 - this.delay + bufferLength) % bufferLength;
						for (let filter = 0; filter < this.filterLength; filter++) {
							this.weights[filter] = this.weights[filter] + gain * this.reference[tap];
							tap = (tap - 1 + bufferLength) % bufferLength;
						}
					}
				}
				this.cursor = cursor;
				for (let filter = 0; filter < this.filterLength; filter++) if (!Number.isFinite(this.weights[filter])) {
					this.weights.fill(0);
					break;
				}
				return output;
			}
		};
		/**
		* Estimate how many samples later the speaker echo appears in the microphone.
		* The returned peak is normalized to 0..1 and callers should reject weak peaks.
		*/
		function estimateBulkDelay(microphone, reference, options = {}) {
			const sampleRate = options.sampleRate ?? 16e3;
			const factor = Math.max(1, Math.floor(options.downsample ?? 4));
			const minLag = Math.max(0, Math.floor(options.minLag ?? 0));
			const maxLag = Math.max(minLag, Math.floor(options.maxLag ?? Math.round(sampleRate * .32)));
			const length = Math.min(microphone.length, reference.length);
			if (length < factor * 64) return {
				lag: 0,
				peak: 0
			};
			const reducedLength = Math.floor(length / factor);
			const maxLagReduced = Math.floor(maxLag / factor);
			const minLagReduced = Math.floor(minLag / factor);
			if (maxLagReduced >= reducedLength) return {
				lag: 0,
				peak: 0
			};
			const mic = new Float32Array(reducedLength);
			const ref = new Float32Array(reducedLength);
			let micSum = 0;
			let refSum = 0;
			for (let index = 0; index < reducedLength; index++) {
				let micValue = 0;
				let refValue = 0;
				for (let offset = 0; offset < factor; offset++) {
					micValue += microphone[index * factor + offset];
					refValue += reference[index * factor + offset];
				}
				micValue /= factor;
				refValue /= factor;
				mic[index] = micValue;
				ref[index] = refValue;
				micSum += micValue;
				refSum += refValue;
			}
			const micMean = micSum / reducedLength;
			const refMean = refSum / reducedLength;
			let micEnergy = 0;
			let refEnergy = 0;
			for (let index = 0; index < reducedLength; index++) {
				const micValue = mic[index] - micMean;
				const refValue = ref[index] - refMean;
				mic[index] = micValue;
				ref[index] = refValue;
				micEnergy += micValue * micValue;
				refEnergy += refValue * refValue;
			}
			if (micEnergy < 1e-9 || refEnergy < 1e-9) return {
				lag: 0,
				peak: 0
			};
			const micPrefix = new Float32Array(reducedLength + 1);
			const refPrefix = new Float32Array(reducedLength + 1);
			for (let index = 0; index < reducedLength; index++) {
				const micValue = mic[index];
				const refValue = ref[index];
				micPrefix[index + 1] = micPrefix[index] + micValue * micValue;
				refPrefix[index + 1] = refPrefix[index] + refValue * refValue;
			}
			let bestLag = 0;
			let bestPeak = -Infinity;
			const peaks = options.preferEarly ? new Float32Array(maxLagReduced - minLagReduced + 1) : void 0;
			for (let lag = minLagReduced; lag <= maxLagReduced; lag++) {
				let correlation = 0;
				for (let index = lag; index < reducedLength; index++) correlation += mic[index] * ref[index - lag];
				const micWindow = micPrefix[reducedLength] - micPrefix[lag];
				const refWindow = refPrefix[reducedLength - lag];
				const peak = micWindow > 1e-12 && refWindow > 1e-12 ? correlation / Math.sqrt(micWindow * refWindow) : 0;
				if (peaks !== void 0) peaks[lag - minLagReduced] = peak;
				if (peak > bestPeak) {
					bestPeak = peak;
					bestLag = lag;
				}
			}
			if (peaks !== void 0 && Number.isFinite(bestPeak) && bestPeak > .25) {
				const earlyThreshold = Math.max(.25, bestPeak * .82);
				for (let offset = 0; offset < peaks.length; offset++) if (peaks[offset] >= earlyThreshold) {
					bestLag = minLagReduced + offset;
					break;
				}
			}
			return {
				lag: bestLag * factor,
				peak: Number.isFinite(bestPeak) ? Math.max(-1, Math.min(1, bestPeak)) : 0
			};
		}
		// src/client/echo-guard.ts
		/**
		* Full-duplex echo guard.
		*
		* Keeps the microphone live while the assistant speaks, subtracts the page's
		* own playback from the microphone with NLMS, and only labels strong residual
		* energy as double-talk when it is not explained by the speaker reference.
		*/
		const SAMPLE_RATE = 16e3;
		const HISTORY_MS = 42e3;
		const ESTIMATE_WINDOW_SAMPLES = 8e3;
		const FIRST_ESTIMATE_SAMPLES = 7200;
		const HISTORY_FOR_CORRELATION = 2048;
		const LOCK_TRAIN_MS = 900;
		function clamp$1(value, min, max) {
			return Math.min(max, Math.max(min, value));
		}
		function normalizedCorrelation(left, right) {
			const length = Math.min(left.length, right.length);
			if (length === 0) return 0;
			let leftMean = 0;
			let rightMean = 0;
			for (let index = 0; index < length; index++) {
				leftMean += left[index];
				rightMean += right[index];
			}
			leftMean /= length;
			rightMean /= length;
			let product = 0;
			let leftEnergy = 0;
			let rightEnergy = 0;
			for (let index = 0; index < length; index++) {
				const leftValue = left[index] - leftMean;
				const rightValue = right[index] - rightMean;
				product += leftValue * rightValue;
				leftEnergy += leftValue * leftValue;
				rightEnergy += rightValue * rightValue;
			}
			if (leftEnergy < 1e-10 || rightEnergy < 1e-10) return 0;
			return clamp$1(product / Math.sqrt(leftEnergy * rightEnergy), -1, 1);
		}
		var EchoGuard = class {
			sampleRate;
			tailMs;
			gateRatio;
			warmupMs;
			calibrationMs;
			minAbsoluteRms;
			aec;
			segments = [];
			referenceSamples = 0;
			playing = false;
			playbackBeganAt = 0;
			playbackEndedAt = 0;
			suppressUntilMs = 0;
			lastActiveAt = 0;
			delaySamples = 0;
			delayLocked = false;
			lastEstimateAt = 0;
			floorFastUntilMs = 0;
			lockTrainMs = 0;
			estimateMic = [];
			estimateRef = [];
			echoFloorRms = 0;
			peakRms = 0;
			noiseFloorRms = .004;
			residualHistory = [];
			referenceHistory = [];
			lastDelayPeak = 0;
			lastReferenceRms = 0;
			lastCorrelation = 0;
			lastResidualRms = 0;
			lastRawRms = 0;
			lastDoubleTalk = false;
			candidateStreak = 0;
			doubleTalkHoldUntilMs = 0;
			lastActive = false;
			lastTails = false;
			echoReductionDb = 0;
			trace = [];
			constructor(options = {}) {
				this.sampleRate = Math.max(8e3, options.sampleRate ?? SAMPLE_RATE);
				this.tailMs = Math.max(0, options.tailMs ?? 420);
				this.gateRatio = Math.pow(10, (options.gateDb ?? 6) / 20);
				this.warmupMs = Math.max(0, options.warmupMs ?? 620);
				this.calibrationMs = Math.max(0, options.calibrationMs ?? 900);
				this.minAbsoluteRms = Math.max(.002, options.minAbsoluteRms ?? .04);
				this.aec = new NlmsAec({
					filterLength: 1280,
					delay: 0,
					step: .1
				});
			}
			reset() {
				this.segments = [];
				this.referenceSamples = 0;
				this.playing = false;
				this.playbackBeganAt = 0;
				this.playbackEndedAt = 0;
				this.suppressUntilMs = 0;
				this.lastActiveAt = 0;
				this.delaySamples = 0;
				this.delayLocked = false;
				this.lastEstimateAt = 0;
				this.floorFastUntilMs = 0;
				this.lockTrainMs = 0;
				this.estimateMic = [];
				this.estimateRef = [];
				this.echoFloorRms = 0;
				this.peakRms = 0;
				this.noiseFloorRms = .004;
				this.residualHistory = [];
				this.referenceHistory = [];
				this.lastDelayPeak = 0;
				this.lastReferenceRms = 0;
				this.lastCorrelation = 0;
				this.lastResidualRms = 0;
				this.lastRawRms = 0;
				this.lastDoubleTalk = false;
				this.candidateStreak = 0;
				this.doubleTalkHoldUntilMs = 0;
				this.lastActive = false;
				this.lastTails = false;
				this.echoReductionDb = 0;
				this.trace = [];
				this.aec.reset();
			}
			/**
			* Add PCM that is scheduled to leave the speakers at `startWallMs`.
			* Times use the same clock as `performance.now()`.
			*/
			addReference(samples, startWallMs) {
				if (samples.length === 0 || !Number.isFinite(startWallMs)) return;
				const copy = new Float32Array(samples);
				const previous = this.segments.at(-1);
				let alignedStart = startWallMs;
				if (previous !== void 0) {
					const previousEnd = previous.startWallMs + previous.samples.length / this.sampleRate * 1e3;
					if (alignedStart - previousEnd <= 0) alignedStart = previousEnd;
				}
				this.segments.push({
					startWallMs: alignedStart,
					samples: copy
				});
				this.referenceSamples += copy.length;
				const historySamples = Math.round(HISTORY_MS / 1e3 * this.sampleRate);
				while (this.referenceSamples - (this.segments[0]?.samples.length ?? 0) > historySamples && this.segments.length > 1) {
					const removed = this.segments.shift();
					this.referenceSamples -= removed.samples.length;
				}
			}
			setPlaybackActive(active, nowMs = performance.now()) {
				if (active) {
					if (!this.playing) {
						this.playing = true;
						this.playbackBeganAt = nowMs;
						if (this.delayLocked && nowMs - this.lastActiveAt > 1200) {
							this.lockTrainMs = 0;
							this.aec.reset();
							this.peakRms = 0;
							this.candidateStreak = 0;
							this.lastDoubleTalk = false;
						}
					}
					this.lastActiveAt = nowMs;
				} else if (this.playing) {
					this.playing = false;
					this.playbackEndedAt = nowMs;
					this.lastActiveAt = nowMs;
				}
			}
			/** True while playback or its residual echo tail is still active. */
			isActive(nowMs = performance.now()) {
				if (this.playing) return true;
				return this.playbackEndedAt > 0 && nowMs < this.playbackEndedAt + this.tailMs;
			}
			/** Diagnostics for tests and the optional browser debug surface. */
			snapshot() {
				return {
					active: this.lastActive,
					tails: this.lastTails,
					doubleTalk: this.lastDoubleTalk,
					residualRms: this.lastResidualRms,
					rawRms: this.lastRawRms,
					echoFloorRms: this.echoFloorRms,
					peakRms: this.peakRms,
					delayMs: this.delaySamples / this.sampleRate * 1e3,
					delayLocked: this.delayLocked,
					delayPeak: this.lastDelayPeak,
					referenceRms: this.lastReferenceRms,
					correlation: this.lastCorrelation,
					echoReductionDb: this.echoReductionDb
				};
			}
			recentFrames(limit = 500) {
				return this.trace.slice(-limit);
			}
			getReferenceTimeline() {
				return this.segments.map((segment) => ({
					startWallMs: segment.startWallMs,
					length: segment.samples.length
				}));
			}
			/**
			* Consume one microphone frame. `frameStartWallMs` is the wall-clock time of
			* the first sample in the frame, not the callback completion time.
			*/
			process(microphone, frameStartWallMs = performance.now()) {
				const length = microphone.length;
				if (length === 0) return {
					samples: /* @__PURE__ */ new Float32Array(0),
					active: false,
					tails: false,
					doubleTalk: false,
					residualRms: 0,
					rawRms: 0,
					echoFloorRms: this.echoFloorRms,
					peakRms: 0,
					delayMs: this.delaySamples / this.sampleRate * 1e3,
					referenceRms: 0,
					correlation: 0,
					echoReductionDb: 0
				};
				const raw = new Float32Array(length);
				let invalid = false;
				for (let index = 0; index < length; index++) {
					const value = microphone[index];
					if (Number.isFinite(value)) raw[index] = value;
					else invalid = true;
				}
				const rawRms = rms(raw);
				const durationMs = length / this.sampleRate * 1e3;
				const active = this.isActive(frameStartWallMs);
				const tails = !this.playing && active;
				const activeForMs = this.playing ? Math.max(0, frameStartWallMs + durationMs - this.playbackBeganAt) : 0;
				if (!active) {
					if (!invalid && rawRms < Math.max(.025, this.noiseFloorRms * 2.5)) this.noiseFloorRms = this.noiseFloorRms * .975 + rawRms * .025;
					this.peakRms = 0;
					this.residualHistory = [];
					this.referenceHistory = [];
					this.aec.setFrozen(false);
					this.candidateStreak = 0;
					const samples = raw;
					this.lastActive = false;
					this.lastTails = false;
					this.lastDoubleTalk = false;
					this.lastResidualRms = rawRms;
					this.lastRawRms = rawRms;
					this.lastReferenceRms = 0;
					this.lastCorrelation = 0;
					this.echoReductionDb = 0;
					return {
						samples,
						active: false,
						tails: false,
						doubleTalk: false,
						residualRms: rawRms,
						rawRms,
						echoFloorRms: this.echoFloorRms,
						peakRms: 0,
						delayMs: this.delaySamples / this.sampleRate * 1e3,
						referenceRms: 0,
						correlation: 0,
						echoReductionDb: 0
					};
				}
				const rawReference = this.referenceWindowAt(frameStartWallMs, length);
				if (this.playing && rawRms > 5e-4) this.collectDelayEstimate(raw, rawReference, frameStartWallMs);
				const alignedReference = this.delaySamples > 0 ? this.referenceWindowAt(frameStartWallMs - this.delaySamples / this.sampleRate * 1e3, length) : rawReference;
				const referenceEnergy = rms(alignedReference);
				this.lastReferenceRms = referenceEnergy;
				if (this.delayLocked && referenceEnergy > .002) this.lockTrainMs = Math.min(901, this.lockTrainMs + durationMs);
				const useAec = this.delayLocked && referenceEnergy > 5e-4;
				let cleaned = useAec ? this.aec.process(raw, alignedReference) : raw;
				let residualRms = rms(cleaned);
				if (useAec && residualRms > rawRms * 1.18) {
					cleaned = raw;
					residualRms = rawRms;
				}
				const echoReductionDb = useAec && referenceEnergy > 5e-4 ? 20 * Math.log10(Math.max(1e-5, rawRms) / Math.max(1e-5, residualRms)) : 0;
				this.echoReductionDb = Number.isFinite(echoReductionDb) ? clamp$1(echoReductionDb, -30, 40) : 0;
				this.residualHistory.push(...cleaned);
				this.referenceHistory.push(...alignedReference);
				while (this.residualHistory.length > HISTORY_FOR_CORRELATION) {
					this.residualHistory.shift();
					this.referenceHistory.shift();
				}
				const correlation = normalizedCorrelation(Float32Array.from(this.residualHistory), Float32Array.from(this.referenceHistory));
				this.lastCorrelation = correlation;
				const peakDecay = Math.pow(.82, durationMs / 64);
				const floorAlpha = 1 - Math.pow(.965, durationMs / 64);
				const calibrationAlpha = Math.pow(.72, durationMs / 64);
				this.peakRms = Math.max(this.peakRms * peakDecay, residualRms);
				const delayRelock = frameStartWallMs + durationMs < this.suppressUntilMs;
				const lockTraining = this.delayLocked && this.lockTrainMs < LOCK_TRAIN_MS;
				const inWarmup = activeForMs < this.warmupMs || delayRelock || lockTraining;
				const isCalibrating = activeForMs < this.calibrationMs;
				const echoFloor = Math.max(this.echoFloorRms, this.noiseFloorRms * 1.8);
				const threshold = Math.max(echoFloor * this.gateRatio, this.noiseFloorRms * 2.8, this.minAbsoluteRms);
				const echoCorrelated = referenceEnergy > .004 && Math.abs(correlation) > .22;
				const aecExplainsSignal = useAec && referenceEnergy > .012 && this.echoReductionDb > 2.5;
				const candidateRaw = !inWarmup && !invalid && this.peakRms > threshold && residualRms > threshold * .58 && !echoCorrelated && !aecExplainsSignal;
				this.candidateStreak = candidateRaw ? this.candidateStreak + 1 : 0;
				const doubleTalk = frameStartWallMs < this.doubleTalkHoldUntilMs || candidateRaw && (this.lastDoubleTalk || this.candidateStreak >= 3);
				if (candidateRaw && doubleTalk) this.doubleTalkHoldUntilMs = Math.max(this.doubleTalkHoldUntilMs, frameStartWallMs + 420);
				if (!invalid) {
					const baseNoise = this.noiseFloorRms * 1.6;
					const fastFloor = isCalibrating || lockTraining || frameStartWallMs < this.floorFastUntilMs;
					const hasReference = referenceEnergy > 8e-4;
					if (this.echoFloorRms === 0) this.echoFloorRms = Math.max(residualRms, baseNoise);
					else if (!candidateRaw && !doubleTalk) {
						if (this.delayLocked && hasReference) {
							const alpha = fastFloor ? .12 : floorAlpha;
							if (residualRms > this.echoFloorRms) {
								const rise = fastFloor ? alpha : Math.min(.018, alpha * .45);
								this.echoFloorRms += (residualRms - this.echoFloorRms) * rise;
							} else {
								const quietReference = referenceEnergy < .005;
								const fall = fastFloor ? alpha : Math.min(.06, alpha * 1.25) * (quietReference ? .12 : 1);
								this.echoFloorRms += (residualRms - this.echoFloorRms) * fall;
							}
							if (this.echoFloorRms < baseNoise) this.echoFloorRms = baseNoise;
						} else if (inWarmup) this.echoFloorRms = Math.max(this.echoFloorRms * Math.pow(.992, durationMs / 64), residualRms * .92, this.echoFloorRms * (1 - calibrationAlpha) + residualRms * calibrationAlpha);
						else {
							const slowDecay = Math.pow(.995, durationMs / 64);
							const next = this.echoFloorRms + (residualRms - this.echoFloorRms) * floorAlpha;
							this.echoFloorRms = Math.max(this.echoFloorRms * slowDecay, residualRms > this.echoFloorRms ? this.echoFloorRms + (residualRms - this.echoFloorRms) * .35 : next, residualRms > this.echoFloorRms ? residualRms * .86 : 0, baseNoise);
						}
					}
				}
				this.aec.setFrozen(doubleTalk || !this.delayLocked);
				if (doubleTalk) this.peakRms = Math.max(this.peakRms, residualRms);
				this.lastActive = true;
				this.lastTails = tails;
				this.lastDoubleTalk = doubleTalk;
				this.lastResidualRms = residualRms;
				this.lastRawRms = rawRms;
				this.trace.push({
					wallMs: frameStartWallMs,
					referenceRms: referenceEnergy,
					rawRms,
					residualRms,
					echoFloorRms: this.echoFloorRms,
					peakRms: this.peakRms,
					correlation,
					echoReductionDb: this.echoReductionDb,
					delayMs: this.delaySamples / this.sampleRate * 1e3,
					doubleTalk,
					candidate: candidateRaw,
					streak: this.candidateStreak,
					frozen: doubleTalk || !this.delayLocked
				});
				if (this.trace.length > 700) this.trace.splice(0, this.trace.length - 700);
				return {
					samples: cleaned,
					active: true,
					tails,
					doubleTalk,
					residualRms,
					rawRms,
					echoFloorRms: this.echoFloorRms,
					peakRms: this.peakRms,
					delayMs: this.delaySamples / this.sampleRate * 1e3,
					referenceRms: referenceEnergy,
					correlation,
					echoReductionDb: this.echoReductionDb
				};
			}
			collectDelayEstimate(microphone, reference, nowMs) {
				if (this.delayLocked) return;
				for (let index = 0; index < microphone.length; index++) {
					this.estimateMic.push(microphone[index]);
					this.estimateRef.push(reference[index]);
				}
				if (this.estimateMic.length > ESTIMATE_WINDOW_SAMPLES) {
					const drop = this.estimateMic.length - ESTIMATE_WINDOW_SAMPLES;
					this.estimateMic.splice(0, drop);
					this.estimateRef.splice(0, drop);
				}
				const firstWindow = this.lastEstimateAt === 0 && this.estimateMic.length >= FIRST_ESTIMATE_SAMPLES;
				const due = this.lastEstimateAt !== 0 && nowMs - this.lastEstimateAt >= 500;
				if (!firstWindow && !due || this.estimateMic.length < FIRST_ESTIMATE_SAMPLES * .75) return;
				const estimate = estimateBulkDelay(Float32Array.from(this.estimateMic), Float32Array.from(this.estimateRef), {
					sampleRate: this.sampleRate,
					maxLag: Math.round(this.sampleRate * .3),
					downsample: 4,
					preferEarly: true
				});
				this.lastEstimateAt = nowMs;
				this.lastDelayPeak = estimate.peak;
				if (estimate.peak > .38) {
					this.delaySamples = Math.max(0, estimate.lag - 384);
					this.delayLocked = true;
					this.aec.reset();
					this.echoFloorRms = 0;
					this.peakRms = 0;
					this.suppressUntilMs = nowMs + 760;
					this.floorFastUntilMs = nowMs + 680;
					this.lockTrainMs = 0;
				}
				this.estimateMic = [];
				this.estimateRef = [];
			}
			referenceWindowAt(wallMs, length) {
				const output = new Float32Array(length);
				if (this.segments.length === 0) return output;
				const requestedStart = wallMs / 1e3 * this.sampleRate;
				const requestedEnd = requestedStart + length;
				for (let index = 0; index < this.segments.length; index++) {
					const segment = this.segments[index];
					const segmentStart = segment.startWallMs / 1e3 * this.sampleRate;
					const segmentEnd = segmentStart + segment.samples.length;
					if (segmentEnd <= requestedStart || segmentStart >= requestedEnd) continue;
					const copyStart = Math.max(requestedStart, segmentStart);
					const copyEnd = Math.min(requestedEnd, segmentEnd);
					const sourceOffset = Math.floor(copyStart - segmentStart);
					const destinationOffset = Math.round(copyStart - requestedStart);
					const count = Math.min(Math.floor(copyEnd - copyStart), segment.samples.length - sourceOffset, length - destinationOffset);
					if (count > 0) output.set(segment.samples.subarray(sourceOffset, sourceOffset + count), destinationOffset);
				}
				return output;
			}
		};
		// src/client/audio-capture.ts
		/**
		* Continuous 16 kHz microphone capture with an energy VAD and EchoGuard.
		*
		* The microphone stays live while the assistant speaks. EchoGuard subtracts
		* this page's playback from the microphone and exposes only real double-talk
		* as a barge-in candidate.
		*/
		const TARGET_RATE = 16e3;
		const PREROLL_MS = 450;
		const END_SILENCE_MS = 1e3;
		const MIN_UTTERANCE_MS = 320;
		const MAX_UTTERANCE_MS = 18e3;
		const START_MS = 140;
		const BARGE_CONFIRM_MS = 110;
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
			echoGuard;
			stream = null;
			context = null;
			source = null;
			processor = null;
			frameMs = 64;
			running = false;
			muted = false;
			noiseFloor = .006;
			calibrationMs = 0;
			preRoll = [];
			preRollSamples = 0;
			utterance = [];
			utteranceSamples = 0;
			speaking = false;
			voicedMs = 0;
			silentFrames = 0;
			bargeFrames = [];
			bargeSamples = 0;
			bargeMs = 0;
			smoothedLevel = 0;
			lastLevelAt = 0;
			deviceEnded = null;
			constructor(events, echoGuard = new EchoGuard()) {
				this.events = events;
				this.echoGuard = echoGuard;
			}
			get level() {
				return this.smoothedLevel;
			}
			get active() {
				return this.running;
			}
			get echoSnapshot() {
				return this.echoGuard.snapshot();
			}
			get echoTrace() {
				return this.echoGuard.recentFrames(500);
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
					context = new Ctor({ sampleRate: TARGET_RATE });
				} catch (primaryError) {
					try {
						context = new Ctor();
					} catch {
						stopTracks(stream);
						throw primaryError instanceof Error ? primaryError : new Error(String(primaryError));
					}
				}
				try {
					await context.resume().catch(() => void 0);
					const source = context.createMediaStreamSource(stream);
					const processor = context.createScriptProcessor(1024, 1, 1);
					const contextRate = context.sampleRate;
					processor.onaudioprocess = (event) => {
						const input = event.inputBuffer.getChannelData(0);
						const raw = new Float32Array(input);
						const frame = contextRate === TARGET_RATE ? raw : resampleLinear(raw, contextRate, TARGET_RATE);
						this.processFrame(frame);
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
				if (muted) {
					this.resetSpeech();
					this.clearBarge();
				}
			}
			/**
			* Inform EchoGuard whether assistant audio (official PCM or system speech)
			* is currently playing. Capture keeps running in both states.
			*/
			setPlaybackActive(active) {
				this.echoGuard.setPlaybackActive(active, performance.now());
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
				this.clearBarge();
				this.preRoll = [];
				this.preRollSamples = 0;
				this.smoothedLevel = 0;
				this.echoGuard.reset();
				if (context !== null) try {
					await context.close();
				} catch {}
			}
			processFrame(frame) {
				if (!this.running || frame.length === 0) return;
				const now = performance.now();
				const durationMs = frame.length / TARGET_RATE * 1e3;
				this.frameMs = durationMs;
				const echo = this.echoGuard.process(frame, now - durationMs);
				const cleaned = echo.samples;
				const cleanedRms = rms(cleaned);
				const level = echo.active && !echo.doubleTalk ? Math.min(cleanedRms, .008) : cleanedRms;
				const target = clamp((Math.sqrt(level) - .045) * 4.4, 0, 1);
				this.smoothedLevel = this.smoothedLevel * .7 + target * .3;
				if (now - this.lastLevelAt >= 50) {
					this.lastLevelAt = now;
					this.events.onLevel(this.smoothedLevel);
				}
				if (this.muted) {
					this.resetSpeech();
					this.clearBarge();
					return;
				}
				const threshold = clamp(this.noiseFloor * 2.6 + .006, .013, .08);
				if (!this.speaking && echo.active) {
					if (echo.doubleTalk) {
						this.bargeFrames.push(cleaned);
						this.bargeSamples += cleaned.length;
						this.bargeMs += durationMs;
						this.trimBarge();
						if (this.bargeMs >= BARGE_CONFIRM_MS) {
							this.speaking = true;
							this.voicedMs = 0;
							this.silentFrames = 0;
							this.utterance = this.bargeFrames.slice();
							this.utteranceSamples = this.bargeSamples;
							this.preRoll = [];
							this.preRollSamples = 0;
							this.clearBarge();
							try {
								this.events.onSpeechStart();
							} catch {}
						}
					} else this.clearBarge();
					return;
				}
				if (!this.speaking) {
					if (this.calibrationMs < CALIBRATION_MS) {
						this.calibrationMs += durationMs;
						if (level < threshold * 1.8) this.noiseFloor = this.noiseFloor * .9 + level * .1;
					} else if (level < threshold * .9) this.noiseFloor = this.noiseFloor * .985 + level * .015;
					this.appendPreRoll(cleaned);
					if (level > threshold) this.voicedMs += durationMs;
					else this.voicedMs = 0;
					if (this.voicedMs >= START_MS) {
						this.speaking = true;
						this.voicedMs = 0;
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
				this.utterance.push(cleaned);
				this.utteranceSamples += cleaned.length;
				if (level < threshold * .72) this.silentFrames += 1;
				else this.silentFrames = 0;
				const utteranceDurationMs = this.utteranceSamples / TARGET_RATE * 1e3;
				const silentMs = this.silentFrames * this.frameMs;
				if (silentMs >= END_SILENCE_MS || utteranceDurationMs >= MAX_UTTERANCE_MS) this.finishUtterance(silentMs);
			}
			appendPreRoll(frame) {
				this.preRoll.push(frame);
				this.preRollSamples += frame.length;
				const limit = Math.round(PREROLL_MS / 1e3 * TARGET_RATE);
				while (this.preRollSamples > limit && this.preRoll.length > 1) {
					const removed = this.preRoll.shift();
					this.preRollSamples -= removed.length;
				}
			}
			trimBarge() {
				const limit = Math.round(PREROLL_MS / 1e3 * TARGET_RATE);
				while (this.bargeSamples > limit && this.bargeFrames.length > 1) {
					const removed = this.bargeFrames.shift();
					this.bargeSamples -= removed.length;
				}
			}
			clearBarge() {
				this.bargeFrames = [];
				this.bargeSamples = 0;
				this.bargeMs = 0;
			}
			finishUtterance(silentMs) {
				const keepTrailingFrames = Math.max(0, Math.round((silentMs - 120) / this.frameMs));
				const raw = concatFrames(keepTrailingFrames > 0 ? this.utterance.slice(0, Math.max(1, this.utterance.length - keepTrailingFrames)) : this.utterance.slice());
				const durationMs = raw.length / TARGET_RATE * 1e3;
				this.resetSpeech();
				if (durationMs < MIN_UTTERANCE_MS) return;
				try {
					this.events.onSpeechEnd(raw);
				} catch {}
			}
			resetSpeech() {
				this.speaking = false;
				this.voicedMs = 0;
				this.silentFrames = 0;
				this.utterance = [];
				this.utteranceSamples = 0;
			}
		};
		function stopTracks(stream) {
			for (const track of stream.getTracks()) track.stop();
		}
		// src/client/pcm-player.ts
		/**
		* Continuous streamed PCM playback.
		*
		* Preferred path: an AudioContext opened at the TTS sample rate (24 kHz) feeds
		* an AudioWorklet ring consumer. The audio thread pulls whole PCM frames from
		* one continuous queue, so there are no per-frame buffer boundaries, no
		* per-buffer resampling resets, and no scheduling gaps inside a reply.
		*
		* Fallback path: when AudioWorklet is unavailable (or the browser refuses the
		* requested sample rate) the same frames are scheduled as tightly contiguous
		* AudioBuffers with a slightly larger jitter lead.
		*/
		const WORKLET_NAME = "dsh-live-pcm-tap";
		const WORKLET_SOURCE = `
class DshLivePcmTap extends AudioWorkletProcessor {
  constructor() {
    super()
    this.chunks = []
    this.current = null
    this.offset = 0
    this.idle = true
    this.port.onmessage = (event) => {
      const data = event.data
      if (!data || typeof data !== 'object') return
      if (data.type === 'reset') {
        this.chunks = []
        this.current = null
        this.offset = 0
        this.idle = true
        this.port.postMessage({ type: 'idle' })
        return
      }
      if (data.type === 'push' && data.samples && data.samples.length > 0) {
        this.chunks.push(data.samples)
        this.idle = false
      }
    }
  }
  process(_inputs, outputs) {
    const output = outputs[0] && outputs[0][0]
    if (!output) return true
    let index = 0
    while (index < output.length) {
      if (this.current === null) {
        if (this.chunks.length === 0) {
          output.fill(0, index)
          if (!this.idle) {
            this.idle = true
            this.port.postMessage({ type: 'idle' })
          }
          break
        }
        this.current = this.chunks.shift()
        this.offset = 0
      }
      const available = this.current.length - this.offset
      const take = Math.min(available, output.length - index)
      output.set(this.current.subarray(this.offset, this.offset + take), index)
      this.offset += take
      index += take
      if (this.offset >= this.current.length) {
        this.current = null
        this.offset = 0
      }
    }
    return true
  }
}
registerProcessor('${WORKLET_NAME}', DshLivePcmTap)
`;
		var PcmPlayer = class {
			context = null;
			gain = null;
			analyser = null;
			worklet = null;
			workletIdle = true;
			workletUnavailable = false;
			sampleRate = 24e3;
			nextStart = 0;
			sources = /* @__PURE__ */ new Set();
			meter = /* @__PURE__ */ new Float32Array(512);
			referenceListener = null;
			workletClockArmed = false;
			workletEndWallMs = 0;
			setReferenceListener(listener) {
				this.referenceListener = listener;
			}
			async ensure(sampleRate) {
				if (sampleRate !== void 0 && sampleRate > 0) this.sampleRate = sampleRate;
				if (this.context !== null) {
					if (this.context.state === "suspended") await this.context.resume().catch(() => void 0);
					return;
				}
				const Ctor = window.AudioContext ?? window.webkitAudioContext;
				if (Ctor === void 0) throw new Error("audio-context-unavailable");
				let context = null;
				try {
					context = new Ctor({ sampleRate: this.sampleRate });
				} catch {
					context = null;
				}
				if (context === null) try {
					context = new Ctor();
				} catch (error) {
					throw error instanceof Error ? error : new Error(String(error));
				}
				const gain = context.createGain();
				const analyser = context.createAnalyser();
				analyser.fftSize = 512;
				gain.connect(analyser);
				analyser.connect(context.destination);
				this.context = context;
				this.gain = gain;
				this.analyser = analyser;
				this.worklet = await this.createWorklet(context, gain);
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
				if (this.worklet !== null && context.sampleRate === this.sampleRate) {
					const reference = resampleLinear(floats, this.sampleRate, 16e3);
					const startWallMs = this.reserveWorkletStart(context, floats.length);
					try {
						this.workletIdle = false;
						this.worklet.port.postMessage({
							type: "push",
							samples: floats
						}, [floats.buffer]);
						this.emitReference(reference, startWallMs);
						return;
					} catch {
						this.workletClockArmed = false;
						this.workletEndWallMs = 0;
						const again = pcm16Base64ToFloat32(base64Pcm);
						if (again.length > 0) this.scheduleBuffer(context, gain, again);
						return;
					}
				}
				this.scheduleBuffer(context, gain, floats);
			}
			scheduleBuffer(context, gain, samples) {
				const buffer = context.createBuffer(1, samples.length, this.sampleRate);
				buffer.getChannelData(0).set(samples);
				const source = context.createBufferSource();
				source.buffer = buffer;
				source.connect(gain);
				const when = Math.max(context.currentTime + .1, this.nextStart);
				source.start(when);
				this.nextStart = when + buffer.duration;
				const outputLatencyMs = Math.max(0, (context.outputLatency ?? context.baseLatency ?? 0) * 1e3);
				const startWallMs = performance.now() + Math.max(0, when - context.currentTime) * 1e3 + outputLatencyMs;
				this.emitReference(resampleLinear(samples, this.sampleRate, 16e3), startWallMs);
				this.sources.add(source);
				source.onended = () => {
					this.sources.delete(source);
				};
			}
			/** True once every scheduled sample has finished playing. */
			isIdle() {
				const context = this.context;
				if (context === null) return true;
				if (this.worklet !== null && context.sampleRate === this.sampleRate) return this.workletIdle;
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
				if (this.worklet !== null) try {
					this.worklet.port.postMessage({ type: "reset" });
				} catch {}
				this.workletIdle = true;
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
				this.workletClockArmed = false;
				this.workletEndWallMs = 0;
				if (this.meter.length > 0) this.meter.fill(0);
			}
			async close() {
				this.stopAll();
				const context = this.context;
				const worklet = this.worklet;
				this.context = null;
				this.gain = null;
				this.analyser = null;
				this.worklet = null;
				this.workletUnavailable = false;
				try {
					worklet?.disconnect();
				} catch {}
				if (context !== null) try {
					await context.close();
				} catch {}
			}
			async createWorklet(context, gain) {
				if (this.workletUnavailable) return null;
				if (typeof Blob === "undefined" || typeof URL === "undefined" || typeof AudioWorkletNode === "undefined" || context.audioWorklet === void 0 || typeof context.audioWorklet.addModule !== "function") {
					this.workletUnavailable = true;
					return null;
				}
				let url = null;
				try {
					url = URL.createObjectURL(new Blob([WORKLET_SOURCE], { type: "application/javascript" }));
					await context.audioWorklet.addModule(url);
					const node = new AudioWorkletNode(context, WORKLET_NAME, {
						numberOfInputs: 0,
						numberOfOutputs: 1,
						outputChannelCount: [1]
					});
					node.port.onmessage = (event) => {
						if (event.data?.type === "idle") {
							this.workletIdle = true;
							this.workletClockArmed = false;
							this.workletEndWallMs = 0;
						}
					};
					node.connect(gain);
					this.workletIdle = true;
					return node;
				} catch {
					this.workletUnavailable = true;
					return null;
				} finally {
					if (url !== null) try {
						URL.revokeObjectURL(url);
					} catch {}
				}
			}
			reserveWorkletStart(context, sampleCount) {
				const now = performance.now();
				const latencyMs = Math.min(300, Math.max(12, ((context.baseLatency ?? 0) + (context.outputLatency ?? 0)) * 1e3));
				let startWallMs;
				if (!this.workletClockArmed || this.workletEndWallMs <= now + 4) {
					startWallMs = now + latencyMs;
					this.workletClockArmed = true;
				} else startWallMs = this.workletEndWallMs;
				this.workletEndWallMs = startWallMs + sampleCount / this.sampleRate * 1e3;
				return startWallMs;
			}
			emitReference(samples, startWallMs) {
				const listener = this.referenceListener;
				if (listener === null || samples.length === 0) return;
				try {
					listener(samples, startWallMs);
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
		const TTS_MODE_STORAGE_KEY = "dsh-live:tts-mode";
		const SYSTEM_VOICE_STORAGE_KEY = "dsh-live:system-voice";
		function readSetting(key) {
			try {
				return typeof localStorage === "undefined" ? "" : localStorage.getItem(key) ?? "";
			} catch {
				return "";
			}
		}
		function writeSetting(key, value) {
			try {
				if (typeof localStorage !== "undefined") localStorage.setItem(key, value);
			} catch {}
		}
		function initialTtsMode() {
			return readSetting(TTS_MODE_STORAGE_KEY) === "system" ? "system" : "official";
		}
		function shortAsrName(providerId, name) {
			const haystack = `${providerId ?? ""} ${name ?? ""}`;
			if (/qwen3/i.test(haystack)) {
				if (/1\.7B/i.test(haystack)) return "Qwen3-ASR 1.7B";
				if (/0\.6B/i.test(haystack)) return "Qwen3-ASR 0.6B";
				return "Qwen3-ASR";
			}
			if (/sensevoice/i.test(haystack)) return "SenseVoice 本地";
			if (/deepseek/i.test(haystack)) return "DeepSeek ASR";
			return name?.trim() || providerId || "";
		}
		function voiceLabel(voice) {
			if (voice === "stella") return "女声 · Stella";
			if (voice === "tide") return "男声 · Tide";
			if (voice === "") return "默认音色";
			return voice.charAt(0).toUpperCase() + voice.slice(1);
		}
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
			ttsAvailable: true,
			asrProvider: "",
			ttsVoice: "",
			ttsVoices: [],
			ttsMode: initialTtsMode(),
			systemVoice: readSetting(SYSTEM_VOICE_STORAGE_KEY),
			systemVoices: []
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
			echoGuard = new EchoGuard();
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
			speechCatalog = null;
			systemVoicesBound = false;
			systemVoicesChanged = null;
			sidebarEnabled = false;
			constructor(ctx) {
				this.ctx = ctx;
				this.player.setReferenceListener((samples, startWallMs) => {
					this.echoGuard.addReference(samples, startWallMs);
				});
				if (readSetting("dsh-live:debug") === "1" && typeof window !== "undefined") window.__dshLiveDebug = {
					getState: () => this.state,
					getEcho: () => this.mic?.echoSnapshot ?? this.echoGuard.snapshot(),
					getEchoTrace: () => this.echoGuard.recentFrames(500),
					getReferences: () => this.echoGuard.getReferenceTimeline(),
					getPlayback: () => ({
						idle: this.player.isIdle(),
						audioOpen: this.audioOpen,
						synthBusy: this.synthBusy,
						playerLevel: this.player.level()
					})
				};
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
			/** True once the DSH right-sidebar tab registration succeeded. */
			get sidebarAvailable() {
				return this.sidebarEnabled;
			}
			setSidebarAvailable(enabled) {
				this.sidebarEnabled = enabled;
			}
			/** Open/focus the Live workspace tab in DSH's native right sidebar. */
			showSidebarPanel(sessionId = this.state.sessionId ?? this.currentSession) {
				if (!this.sidebarEnabled || sessionId === null) return false;
				const sidebar = this.service("sidebarRight");
				if (sidebar === void 0) return false;
				try {
					if (sidebar.mounted?.getSnapshot?.() === sessionId && typeof sidebar.openTab === "function") {
						sidebar.openTab("dsh-live", { revealIfOpened: true });
						return true;
					}
					if (typeof sidebar.openTabIn === "function") {
						sidebar.openTabIn(sessionId, "dsh-live", { revealIfOpened: true });
						return true;
					}
					if (typeof sidebar.openTab === "function") {
						sidebar.openTab("dsh-live", { revealIfOpened: true });
						return true;
					}
				} catch (error) {
					console.warn("[dsh-live] could not open the right-sidebar panel", error);
				}
				return false;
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
				this.echoGuard.reset();
				this.bindSystemVoices();
				this.refreshSystemVoices();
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
					error: "",
					asrProvider: ""
				});
				this.showSidebarPanel(sessionId);
				try {
					await this.player.ensure(24e3);
					const started = await this.post("start", {
						sessionId,
						ttsMode: this.state.ttsMode
					});
					if (ticket !== this.ticket) return;
					this.applyTtsInfo(started.tts);
					const hostMode = this.ttsModeValue(started.ttsMode);
					if (hostMode !== null && hostMode !== this.state.ttsMode) this.commitTtsMode(hostMode);
					const asr = started.asr;
					if (asr?.available === true && (asr.state === "loading" || asr.state === "cold")) this.patch({ notice: "Qwen3-ASR 正在加载模型，第一次识别可能要等十几秒…" });
					this.openEvents(sessionId);
					this.refreshSpeechInfo();
					const mic = new MicCapture({
						onLevel: (level) => {
							if (this.mic !== mic || !this.state.active || this.state.phase === "starting") return;
							const visible = Math.max(level, this.player.level());
							if (Math.abs(visible - this.state.level) >= .015) this.patch({ level: visible });
						},
						onSpeechStart: () => {
							if (this.mic !== mic || !this.state.active || this.state.muted) return;
							if (this.state.phase === "speaking" || this.state.phase === "thinking" || this.isPlaybackActive()) this.interrupt("barge-in");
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
					}, this.echoGuard);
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
					this.refreshPlaybackSignal();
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
				this.refreshPlaybackSignal();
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
				if (muted) {
					this.stopSynth();
					this.refreshPlaybackSignal();
				}
			}
			/** Switch between billable DeepSeek TTS and the browser's free local voices. */
			async setTtsMode(mode) {
				if (mode !== "official" && mode !== "system") return;
				if (this.state.ttsMode === mode) return;
				this.commitTtsMode(mode);
				this.stopSynth();
				this.player.stopAll();
				this.audioOpen = false;
				this.ttsIdle = true;
				this.synthVoice = null;
				if (this.state.phase === "speaking") this.patch({
					phase: this.turnEnded ? "listening" : "thinking",
					level: 0
				});
				this.refreshPlaybackSignal();
				if (mode === "system") this.refreshSystemVoices();
				const sessionId = this.state.sessionId;
				if (sessionId !== null && this.state.active) try {
					const response = await this.post("tts-mode", {
						sessionId,
						ttsMode: mode
					});
					this.applyTtsInfo(response.tts);
				} catch (error) {
					this.patch({ notice: `切换朗读方式失败：${messageOf(error)}` });
				}
			}
			selectSystemVoice(uri) {
				if (!this.state.systemVoices.some((voice) => voice.uri === uri)) return;
				writeSetting(SYSTEM_VOICE_STORAGE_KEY, uri);
				this.synthVoice = null;
				this.stopSynth();
				this.refreshPlaybackSignal();
				this.patch({ systemVoice: uri });
			}
			/** Cycle through the voices of the active speech engine. */
			async cycleVoice() {
				if (this.state.ttsMode === "system") {
					const voices = this.state.systemVoices;
					if (voices.length < 2) return;
					const next = voices[(voices.findIndex((voice) => voice.uri === this.state.systemVoice) + 1) % voices.length];
					if (next !== void 0) this.selectSystemVoice(next.uri);
					return;
				}
				const sessionId = this.state.sessionId;
				const voices = this.state.ttsVoices;
				if (sessionId === null || !this.state.active || !this.state.ttsAvailable || voices.length < 2) return;
				const next = voices[(voices.indexOf(this.state.ttsVoice) + 1) % voices.length];
				await this.selectOfficialVoice(next);
			}
			async selectOfficialVoice(voice) {
				const sessionId = this.state.sessionId;
				if (sessionId === null || !this.state.active || !this.state.ttsAvailable || !this.state.ttsVoices.includes(voice)) return;
				try {
					const response = await this.post("voice", {
						sessionId,
						voice
					});
					this.applyTtsInfo(response.tts);
				} catch (error) {
					this.patch({ notice: `切换音色失败：${messageOf(error)}` });
				}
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
				if (this.systemVoicesBound && this.systemVoicesChanged !== null) try {
					window.speechSynthesis?.removeEventListener?.("voiceschanged", this.systemVoicesChanged);
				} catch {}
				this.systemVoicesBound = false;
				this.systemVoicesChanged = null;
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
			applyTtsInfo(value) {
				if (value === null || typeof value !== "object") return;
				const info = value;
				const voices = Array.isArray(info.voices) ? info.voices.filter((item) => typeof item === "string") : this.state.ttsVoices;
				const voice = typeof info.voice === "string" ? info.voice : this.state.ttsVoice;
				this.patch({
					ttsAvailable: info.available === true,
					ttsVoice: voice,
					ttsVoices: voices
				});
			}
			ttsModeValue(value) {
				return value === "official" || value === "system" ? value : null;
			}
			commitTtsMode(mode) {
				writeSetting(TTS_MODE_STORAGE_KEY, mode);
				this.patch({ ttsMode: mode });
			}
			bindSystemVoices() {
				if (this.systemVoicesBound || typeof window === "undefined" || window.speechSynthesis === void 0) return;
				const synth = window.speechSynthesis;
				if (typeof synth.addEventListener !== "function") return;
				this.systemVoicesChanged = () => this.refreshSystemVoices();
				try {
					synth.addEventListener("voiceschanged", this.systemVoicesChanged);
					this.systemVoicesBound = true;
				} catch {
					this.systemVoicesChanged = null;
				}
			}
			refreshSystemVoices() {
				if (typeof window === "undefined" || window.speechSynthesis === void 0) {
					this.patch({
						systemVoices: [],
						systemVoice: ""
					});
					return;
				}
				let raw = [];
				try {
					raw = window.speechSynthesis.getVoices();
				} catch {
					raw = [];
				}
				const seen = /* @__PURE__ */ new Set();
				const voices = [];
				for (const voice of raw) {
					const uri = voice.voiceURI || voice.name;
					if (seen.has(uri)) continue;
					if (!/^(zh|cmn|yue)/i.test(voice.lang) && !/Chinese|中文|普通话/i.test(voice.name)) continue;
					seen.add(uri);
					voices.push({
						uri,
						name: voice.name.replace(/^Microsoft\s+/i, "").replace(/\s*-\s*Chinese.*$/i, "").trim() || voice.name,
						lang: voice.lang,
						local: voice.localService === true
					});
				}
				voices.sort((left, right) => {
					if (left.local !== right.local) return left.local ? -1 : 1;
					const leftMandarin = /^zh[-_]CN/i.test(left.lang) ? 0 : 1;
					const rightMandarin = /^zh[-_]CN/i.test(right.lang) ? 0 : 1;
					if (leftMandarin !== rightMandarin) return leftMandarin - rightMandarin;
					return left.name.localeCompare(right.name, "zh-CN");
				});
				let selected = this.state.systemVoice;
				if (!voices.some((voice) => voice.uri === selected)) selected = voices.find((voice) => voice.local && /Xiaoxiao|Huihui|Yaoyao|Xiaoyi|Kangkang/i.test(voice.name))?.uri ?? voices.find((voice) => voice.local)?.uri ?? voices[0]?.uri ?? "";
				if (selected !== "" && selected !== this.state.systemVoice) writeSetting(SYSTEM_VOICE_STORAGE_KEY, selected);
				const previousSelected = this.state.systemVoice;
				this.patch({
					systemVoices: voices,
					systemVoice: selected
				});
				if (previousSelected !== selected) this.synthVoice = null;
			}
			isPlaybackActive() {
				return this.synthBusy || this.currentSynth !== null || !this.player.isIdle();
			}
			refreshPlaybackSignal() {
				this.mic?.setPlaybackActive(this.state.active && this.isPlaybackActive());
			}
			async refreshSpeechInfo() {
				const speech = this.speechRemote();
				if (speech === void 0 || typeof speech.catalog !== "function") return;
				try {
					const catalog = this.unwrapCatalog(await speech.catalog());
					if (catalog !== void 0) {
						this.speechCatalog = catalog;
						const id = catalog.selection?.providerId ?? "";
						const provider = catalog.providers?.find((item) => item.id === id);
						this.patch({ asrProvider: shortAsrName(id, provider?.name) });
					}
				} catch {}
			}
			/** Host Remote methods may resolve to a value or to a RemoteResult wrapper; accept both. */
			unwrapCatalog(raw) {
				if (raw === null || typeof raw !== "object") return void 0;
				const result = raw;
				if (result.ok === true && result.value !== null && typeof result.value === "object") return result.value;
				if (result.ok === false) return void 0;
				if (Array.isArray(result.providers) || result.selection !== void 0) return raw;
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
				if (mic !== null) {
					mic.setPlaybackActive(false);
					try {
						await mic.stop();
					} catch {}
				}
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
					if (typeof speech.catalog === "function") try {
						const fresh = this.unwrapCatalog(await speech.catalog());
						if (fresh !== void 0) {
							this.speechCatalog = fresh;
							const id = fresh.selection?.providerId ?? "";
							const provider = fresh.providers?.find((item) => item.id === id);
							this.patch({ asrProvider: shortAsrName(id, provider?.name) });
						}
					} catch {}
					const catalog = this.speechCatalog;
					const selectedId = catalog?.selection?.providerId ?? "";
					const transcribe = async (providerId) => await speech.transcribe({
						audioBase64,
						...providerId === void 0 ? {} : { providerId }
					}, AbortSignal.timeout(providerId === void 0 ? 9e4 : 3e4));
					let result;
					let failure;
					try {
						result = await transcribe();
						if (result !== void 0 && result.ok === false) failure = new Error(result.error?.message ?? result.error?.details?.code ?? "识别失败");
					} catch (error) {
						failure = error;
					}
					if (failure !== void 0) {
						if (!(selectedId !== "sensevoice-local" && catalog?.providers?.some((item) => item.id === "sensevoice-local") === true)) throw failure;
						result = await transcribe("sensevoice-local");
						if (result !== void 0 && result.ok === false) throw new Error(result.error?.message ?? result.error?.details?.code ?? "识别失败");
						this.patch({ asrProvider: "SenseVoice 本地" });
					}
					if (ticket !== this.ticket || this.state.sessionId !== sessionId) return;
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
					this.applyTtsInfo(data.tts);
					const hostMode = this.ttsModeValue(data.ttsMode);
					if (hostMode !== null && hostMode !== this.state.ttsMode) this.applyRemoteTtsMode(hostMode);
					if (!this.state.active) return;
					if (data.activeSessionId !== sessionId) this.post("start", {
						sessionId,
						ttsMode: this.state.ttsMode
					}).then((started) => {
						if (this.eventSource !== source) return;
						this.applyTtsInfo(started.tts);
						const mode = this.ttsModeValue(started.ttsMode);
						if (mode !== null && mode !== this.state.ttsMode) this.applyRemoteTtsMode(mode);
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
					if (this.state.ttsMode === "system" || data.tts !== true || !this.state.ttsAvailable) this.speakFallback(text);
				});
				on("audio-start", (data) => {
					if (!this.state.active || data.sessionId !== sessionId) return;
					if (this.state.ttsMode !== "official") return;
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
					this.refreshPlaybackSignal();
				});
				on("audio", (data) => {
					if (!this.state.active || data.sessionId !== sessionId) return;
					if (this.state.ttsMode !== "official") return;
					if (typeof data.pcm !== "string") return;
					this.player.pushBase64(data.pcm);
					this.refreshPlaybackSignal();
				});
				on("audio-end", (data) => {
					if (!this.state.active || data.sessionId !== sessionId) return;
					this.audioOpen = false;
					this.refreshPlaybackSignal();
				});
				on("tts-idle", (data) => {
					if (!this.state.active || data.sessionId !== sessionId) return;
					this.ttsIdle = true;
				});
				on("tts-error", (data) => {
					if (!this.state.active || data.sessionId !== sessionId) return;
					this.audioOpen = false;
					this.refreshPlaybackSignal();
					this.patch({ ttsAvailable: false });
					const text = typeof data.text === "string" ? data.text : "";
					if (text !== "") this.speakFallback(text);
					else this.patch({ notice: `语音合成不可用：${String(data.message ?? "unknown")}` });
				});
				on("turn-end", (data) => {
					if (!this.state.active || data.sessionId !== sessionId) return;
					this.turnEnded = true;
					this.clearWatchdog();
					if (this.state.phase === "thinking" && this.ttsIdle && !this.audioOpen && !this.synthBusy && this.player.isIdle()) this.patch({ phase: "listening" });
				});
				on("tts-info", (data) => {
					this.applyTtsInfo(data.tts);
					const hostMode = this.ttsModeValue(data.ttsMode);
					if (hostMode !== null && hostMode !== this.state.ttsMode) this.applyRemoteTtsMode(hostMode);
				});
				on("tts-mode", (data) => {
					if (!this.state.active || data.sessionId !== sessionId) return;
					const mode = this.ttsModeValue(data.ttsMode);
					this.applyTtsInfo(data.tts);
					if (mode !== null && mode !== this.state.ttsMode) this.applyRemoteTtsMode(mode);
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
						const requested = this.state.systemVoice;
						this.synthVoice = (requested === "" ? void 0 : voices.find((voice) => voice.voiceURI === requested || voice.name === requested)) ?? voices.find((voice) => /zh[-_]CN/i.test(voice.lang) && /Xiaoxiao|Huihui|Yaoyao|Xiaoyi|Yunxi|Natural/i.test(voice.name)) ?? voices.find((voice) => /zh/i.test(voice.lang)) ?? null;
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
					this.refreshPlaybackSignal();
				};
				utterance.onend = done;
				utterance.onerror = done;
				this.patch({
					phase: "speaking",
					notice: ""
				});
				this.refreshPlaybackSignal();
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
				this.refreshPlaybackSignal();
				const level = Math.max(this.mic?.level ?? 0, this.player.level());
				if (Math.abs(level - this.state.level) >= .015) this.patch({ level });
				const playbackIdle = this.ttsIdle && !this.audioOpen && !this.synthBusy && this.synthQueue.length === 0 && this.player.isIdle();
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
			applyRemoteTtsMode(mode) {
				this.commitTtsMode(mode);
				this.stopSynth();
				this.player.stopAll();
				this.audioOpen = false;
				this.ttsIdle = true;
				this.synthVoice = null;
				if (this.state.phase === "speaking") this.patch({
					phase: this.turnEnded ? "listening" : "thinking",
					level: 0
				});
				this.refreshPlaybackSignal();
				if (mode === "system") this.refreshSystemVoices();
			}
		};
		// src/client/LivePanel.tsx
		/** Voice studio workspace rendered inside the DSH right sidebar tab (or fallback overlay). */
		const HERO_ITEMS = Array.from({ length: 22 }, (_, index) => ({
			index,
			weight: .58 + index * 23 % 11 / 20
		}));
		function MicIcon$1({ off = false }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
				viewBox: "0 0 16 16",
				width: "15",
				height: "15",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.45",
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
		function StopIcon$1() {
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
		function InterruptIcon$1() {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
				viewBox: "0 0 16 16",
				width: "15",
				height: "15",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.55",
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
		function WaveIcon() {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
				viewBox: "0 0 16 16",
				width: "12",
				height: "12",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.5",
				strokeLinecap: "round",
				"aria-hidden": "true",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M2.5 8.5v1.8M5.2 5.2v8.3M8 2.4v10.8M10.8 5.8v7.2M13.5 7.6v3.6" })
			});
		}
		function VoiceIcon() {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
				viewBox: "0 0 16 16",
				width: "12",
				height: "12",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.4",
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": "true",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M2.5 6.3v3.4h2.4L8.3 12V4L4.9 6.3H2.5z" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M10.6 5.6a3.3 3.3 0 0 1 0 4.8M12.2 4a5.4 5.4 0 0 1 0 8" })]
			});
		}
		function SwapIcon() {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
				viewBox: "0 0 16 16",
				width: "10",
				height: "10",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.5",
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": "true",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M3 6h9l-2.2-2.2M13 10H4l2.2 2.2" })
			});
		}
		function GearIcon() {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
				viewBox: "0 0 16 16",
				width: "14",
				height: "14",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.35",
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": "true",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
					cx: "8",
					cy: "8",
					r: "2.2"
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M8 1.8v1.4M8 12.8v1.4M1.8 8h1.4M12.8 8h1.4M3.6 3.6l1 1M11.4 11.4l1 1M12.4 3.6l-1 1M4.6 11.4l-1 1" })]
			});
		}
		function ShieldIcon() {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
				viewBox: "0 0 16 16",
				width: "12",
				height: "12",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.35",
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": "true",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M8 1.8l4.5 1.8v3.7c0 2.8-1.8 5.1-4.5 6.4-2.7-1.3-4.5-3.6-4.5-6.4V3.6L8 1.8z" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M5.8 7.9l1.5 1.5 3-3.1" })]
			});
		}
		function copyFor$1(state) {
			if (state.phase === "error") return {
				title: "Live 暂时不可用",
				sub: state.error || "请稍后再试。",
				short: "不可用",
				hint: ""
			};
			if (state.muted && state.active) return {
				title: "麦克风已静音",
				sub: "我还可以继续朗读，点「恢复聆听」再接着聊。",
				short: "已静音",
				hint: ""
			};
			switch (state.phase) {
				case "starting": return {
					title: "正在唤醒小澜",
					sub: "打开麦克风，连接当前会话的语音通道。",
					short: "连接中",
					hint: "正在准备全双工语音…"
				};
				case "listening": return {
					title: "我在听，慢慢说",
					sub: "说完停一下，我会把问题带进当前会话；我朗读时你也可以直接开口打断。",
					short: "在听",
					hint: "试着问：这道题的第一步应该怎么想？"
				};
				case "recognizing": return {
					title: "正在听写",
					sub: "把刚才的话变成文字，很快就好。",
					short: "识别中",
					hint: "正在识别你刚才说的话…"
				};
				case "thinking": return {
					title: "让我想一想",
					sub: "正在当前会话里推理或调用工具，答案准备好我就直接读出来。",
					short: "思考中",
					hint: "正在当前会话里处理，回答会自动读出来。"
				};
				case "speaking": return {
					title: "正在回答你",
					sub: "全双工收音一直开着——你开口就会打断我；我自己的声音会被回声护栏消掉。",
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
		function formatElapsed$1(startedAt, now) {
			if (startedAt === null) return "00:00";
			const total = Math.max(0, Math.floor((now - startedAt) / 1e3));
			return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
		}
		function useNow$1(active) {
			const [now, setNow] = (0, react.useState)(() => Date.now());
			(0, react.useEffect)(() => {
				if (!active) return;
				setNow(Date.now());
				const timer = setInterval(() => setNow(Date.now()), 1e3);
				return () => clearInterval(timer);
			}, [active]);
			return now;
		}
		function visualLevelFor$1(phase, level) {
			if (phase === "thinking") return Math.max(.3, level);
			if (phase === "starting") return Math.max(.16, level * .5);
			if (phase === "speaking") return Math.max(.24, level);
			if (phase === "recognizing") return Math.max(.18, level);
			return level;
		}
		function HeroWave() {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				className: "dsl-hero-wave",
				"aria-hidden": "true",
				children: HERO_ITEMS.map((bar) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("i", { style: {
					"--i": bar.index,
					"--k": bar.weight
				} }, bar.index))
			});
		}
		function LiveAvatar({ phase, muted, speaking }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: `dsl-avatar${muted ? " is-muted" : ""}${speaking ? " is-speaking" : ""}`,
				"data-phase": phase,
				"data-testid": "dsh-live-avatar",
				role: "img",
				"aria-label": "小澜的语音头像",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: "dsl-avatar-orbit",
						"aria-hidden": "true"
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: "dsl-avatar-halo",
						"aria-hidden": "true"
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
						className: "dsl-avatar-head",
						"aria-hidden": "true",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: "dsl-avatar-hair" }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: "dsl-avatar-brows",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("i", {}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("i", {})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: "dsl-avatar-eyes",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("i", {
									className: "dsl-eye is-left",
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("b", {})
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("i", {
									className: "dsl-eye is-right",
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("b", {})
								})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: "dsl-avatar-cheeks",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("i", {}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("i", {})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: "dsl-avatar-mouth",
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("i", {}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("i", {}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("i", {})
								]
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: "dsl-avatar-badge",
						"aria-hidden": "true",
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(WaveIcon, {})
					})
				]
			});
		}
		function AnimatedDots() {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
				className: "dsl-dots",
				"aria-hidden": "true",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("i", {}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("i", {}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("i", {})
				]
			});
		}
		function shortVoiceName(name) {
			return name.replace(/^Microsoft\s+/i, "").replace(/\s*-\s*Chinese.*$/i, "").replace(/\s*\(.*?\)\s*/g, " ").replace(/\s+/g, " ").trim();
		}
		/** Sidebar tab chip: status dot + product name. */
		function LivePanelTitle({ runtime }) {
			const state = (0, react.useSyncExternalStore)(runtime.subscribe, runtime.getSnapshot, runtime.getSnapshot);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
				className: "dsl-tab-title",
				"data-testid": "dsh-live-tab-title",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					className: "dsl-tab-dot",
					"data-active": state.active ? "true" : "false",
					"data-phase": state.phase,
					"aria-hidden": "true"
				}), "DSH Live"]
			});
		}
		function LivePanel({ sessionId, runtime, docked = false, overlayStyle, compact = false }) {
			const state = (0, react.useSyncExternalStore)(runtime.subscribe, runtime.getSnapshot, runtime.getSnapshot);
			const activeHere = state.active && state.sessionId === sessionId;
			const errorHere = state.phase === "error" && state.error !== "" && runtime.currentSessionId === sessionId;
			const busyElsewhere = state.active && state.sessionId !== sessionId;
			const workspaceVisible = activeHere || errorHere;
			const now = useNow$1(activeHere);
			const [settingsOpen, setSettingsOpen] = (0, react.useState)(false);
			const transcriptRef = (0, react.useRef)(null);
			(0, react.useEffect)(() => {
				if (!workspaceVisible) setSettingsOpen(false);
			}, [workspaceVisible]);
			(0, react.useEffect)(() => {
				const node = transcriptRef.current;
				if (node !== null) node.scrollTop = node.scrollHeight;
			}, [
				state.userText,
				state.assistantText,
				settingsOpen
			]);
			(0, react.useEffect)(() => {
				const onKey = (event) => {
					if (event.defaultPrevented || event.key !== "Escape" || !activeHere) return;
					const target = event.target;
					const tag = target?.tagName?.toLowerCase();
					if (tag === "input" || tag === "textarea" || target?.isContentEditable === true) return;
					event.preventDefault();
					if (settingsOpen) setSettingsOpen(false);
					else runtime.stop("escape");
				};
				window.addEventListener("keydown", onKey, true);
				return () => window.removeEventListener("keydown", onKey, true);
			}, [
				activeHere,
				settingsOpen,
				runtime
			]);
			const copy = (0, react.useMemo)(() => copyFor$1(state), [
				state.phase,
				state.muted,
				state.active,
				state.error
			]);
			const rootStyle = { "--dsl-level": visualLevelFor$1(state.phase, state.level).toFixed(3) };
			const panelStyle = docked ? rootStyle : {
				...rootStyle,
				...overlayStyle
			};
			const elapsed = formatElapsed$1(state.startedAt, now);
			const animated = state.phase === "starting" || state.phase === "recognizing" || state.phase === "thinking";
			const showError = errorHere;
			const systemMode = state.ttsMode === "system";
			const currentSystemVoice = state.systemVoices.find((voice) => voice.uri === state.systemVoice);
			const voiceCanSwitch = systemMode ? state.systemVoices.length > 1 : state.ttsAvailable && state.ttsVoices.length > 1;
			const voiceText = systemMode ? currentSystemVoice === void 0 ? "本机声音" : shortVoiceName(currentSystemVoice.name) : state.ttsAvailable ? voiceLabel(state.ttsVoice) : "系统朗读";
			const engineText = systemMode ? "系统朗读 · 免费" : state.ttsAvailable ? "DeepSeek TTS · 官方" : "系统朗读 · 兜底";
			const asrText = state.asrProvider || "语音识别";
			const displayPhase = state.muted && state.phase !== "error" ? "listening" : state.phase;
			const assistantVisible = state.assistantText.length > 360 ? `…${state.assistantText.slice(-360)}` : state.assistantText;
			if (sessionId === void 0) return null;
			const start = () => {
				runtime.start(sessionId);
			};
			const headerMeta = /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "dsl-hud-meta",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
						className: "dsl-hud-asr",
						"data-testid": "dsh-live-asr",
						title: "当前语音识别引擎",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(WaveIcon, {}), asrText]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
						type: "button",
						className: `dsl-engine-chip${systemMode ? " is-free" : ""}`,
						"data-testid": "dsh-live-tts-engine",
						title: "打开朗读设置",
						onClick: () => setSettingsOpen((open) => !open),
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "dsl-engine-dot",
							"aria-hidden": "true"
						}), engineText]
					}),
					voiceCanSwitch ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
						type: "button",
						className: "dsl-voice-chip",
						"data-testid": "dsh-live-voice",
						"aria-label": `切换朗读音色，当前${voiceText}`,
						title: "切换朗读音色",
						onClick: () => void runtime.cycleVoice(),
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(VoiceIcon, {}),
							voiceText,
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SwapIcon, {})
						]
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
						className: "dsl-voice-chip is-static",
						"data-testid": "dsh-live-voice",
						title: "当前朗读方式",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(VoiceIcon, {}), voiceText]
					}),
					workspaceVisible && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: "dsl-hud-timer",
						"aria-label": `已经进行 ${elapsed}`,
						children: elapsed
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: `dsl-icon-btn${settingsOpen ? " is-active" : ""}`,
						"data-testid": "dsh-live-settings-button",
						"aria-label": "朗读设置",
						"aria-expanded": settingsOpen,
						title: "朗读设置",
						onClick: () => setSettingsOpen((open) => !open),
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(GearIcon, {})
					})
				]
			});
			const settings = settingsOpen && !showError ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: "dsl-settings",
				"data-testid": "dsh-live-settings",
				"aria-label": "朗读设置",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "dsl-settings-head",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: "朗读设置" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "切换后立即生效，并记住你的选择。" })] }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: `dsl-cost-badge${systemMode ? " is-free" : ""}`,
							children: systemMode ? "当前 ¥0" : "当前可能计费"
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "dsl-mode-grid",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
							type: "button",
							className: `dsl-mode-card${state.ttsMode === "official" ? " is-selected" : ""}`,
							"data-testid": "dsh-live-tts-official",
							"aria-pressed": state.ttsMode === "official",
							onClick: () => void runtime.setTtsMode("official"),
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "dsl-mode-icon is-official",
									children: "✦"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: "dsl-mode-copy",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("b", { children: "官方 DeepSeek TTS" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("small", { children: "自然、低延迟，按字符计费" })]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "dsl-mode-tag",
									children: "计费"
								})
							]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
							type: "button",
							className: `dsl-mode-card${state.ttsMode === "system" ? " is-selected" : ""}`,
							"data-testid": "dsh-live-tts-system",
							"aria-pressed": state.ttsMode === "system",
							onClick: () => void runtime.setTtsMode("system"),
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "dsl-mode-icon is-system",
									children: "¥0"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: "dsl-mode-copy",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("b", { children: "系统朗读" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("small", { children: "本机中文声音，不调用云端 TTS" })]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "dsl-mode-tag is-free",
									children: "免费"
								})
							]
						})]
					}),
					state.ttsMode === "official" ? state.ttsAvailable && state.ttsVoices.length > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "dsl-voice-picker",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "dsl-picker-label",
							children: "官方音色"
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: "dsl-voice-options",
							children: state.ttsVoices.map((voice) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: `dsl-voice-option${state.ttsVoice === voice ? " is-selected" : ""}`,
								"aria-pressed": state.ttsVoice === voice,
								onClick: () => void runtime.selectOfficialVoice(voice),
								children: voiceLabel(voice)
							}, voice))
						})]
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: "dsl-settings-note",
						children: "官方 TTS 当前不可用，会自动使用下面免费的系统朗读兜底。"
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "dsl-voice-picker",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
								className: "dsl-picker-label",
								htmlFor: "dsl-system-voice",
								children: "本机声音"
							}),
							state.systemVoices.length > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("select", {
								id: "dsl-system-voice",
								className: "dsl-voice-select",
								"data-testid": "dsh-live-system-voice",
								value: state.systemVoice,
								onChange: (event) => runtime.selectSystemVoice(event.target.value),
								children: state.systemVoices.map((voice) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("option", {
									value: voice.uri,
									children: [
										shortVoiceName(voice.name),
										" · ",
										voice.local ? "本机离线" : "系统语音",
										" · ",
										voice.lang
									]
								}, voice.uri))
							}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "dsl-settings-note",
								children: "未检测到本机中文语音，将使用浏览器默认声音。"
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: "dsl-settings-note is-free",
								children: "系统朗读完全免费，且官方 TTS 不会收到任何朗读请求。"
							})
						]
					})
				]
			}) : null;
			const rootClass = [
				"dsl-hud",
				docked ? "is-docked" : "",
				!workspaceVisible ? "dsl-panel-idle" : "",
				settingsOpen ? "is-settings-open" : "",
				compact && !docked ? "is-compact" : ""
			].filter(Boolean).join(" ");
			if (!workspaceVisible) return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: rootClass,
				"data-testid": "dsh-live-hud",
				"data-mode": "idle",
				"data-phase": "idle",
				"data-active": "false",
				"data-tts": state.ttsAvailable ? "true" : "false",
				"data-tts-mode": state.ttsMode,
				role: "region",
				"aria-label": "Live 语音工作台",
				style: panelStyle,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("header", {
						className: "dsl-hud-head",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "dsl-head-copy",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "dsl-hud-name",
								children: "DSH Live"
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "dsl-hud-subtitle",
								children: "小澜 · 实时语音伙伴"
							})]
						}), headerMeta]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "dsl-stage dsl-idle-stage",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: "dsl-avatar-wrap",
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(LiveAvatar, {
								phase: "listening",
								muted: false,
								speaking: false
							})
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "dsl-status",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "dsl-status-top",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "dsl-live-badge is-ready",
										children: "READY"
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										className: "dsl-guard-chip",
										"data-testid": "dsh-live-echo-guard",
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(ShieldIcon, {}), "全双工 · 回声护栏"]
									})]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", {
									className: "dsl-status-title",
									children: "和小澜语音聊聊"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: "dsl-status-sub",
									children: busyElsewhere ? "Live 正在另一个会话里运行；点下面会切到当前会话。" : "点一下开始。我会留在右侧，和你一轮一轮聊；你说话时随时可以打断我。"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
									type: "button",
									className: "dsl-btn is-primary dsl-panel-start",
									"data-testid": "dsh-live-sidebar-start",
									onClick: start,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(MicIcon$1, {}), busyElsewhere ? "切换到当前会话" : "开始 Live 语音对话"]
								})
							]
						})]
					}),
					settings,
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "dsl-panel-perks",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "dsl-perk",
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "ASR" }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("b", { children: asrText }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("small", { children: "本地识别，收句即转写" })
								]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "dsl-perk",
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "TTS" }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("b", { children: systemMode ? "免费系统朗读" : "官方 / 免费可切换" }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("small", { children: "右上角设置随时切换" })
								]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "dsl-perk",
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "FULL DUPLEX" }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("b", { children: "开口即打断" }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("small", { children: "朗读时也持续收音" })
								]
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "dsl-panel-tip",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								"aria-hidden": "true",
								children: "✦"
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: "试试直接问：这道题的第一步应该怎么想？" }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("kbd", { children: "Ctrl ⇧ L" })
						]
					})
				]
			});
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: rootClass,
				"data-testid": "dsh-live-hud",
				"data-mode": docked ? "sidebar" : "overlay",
				"data-phase": state.phase,
				"data-active": activeHere ? "true" : "false",
				"data-muted": state.muted ? "true" : "false",
				"data-tts": state.ttsAvailable ? "true" : "false",
				"data-tts-mode": state.ttsMode,
				"data-echo-guard": "on",
				role: docked ? "region" : "dialog",
				"aria-modal": docked ? void 0 : "false",
				"aria-label": "Live 语音对话",
				style: panelStyle,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("header", {
						className: "dsl-hud-head",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "dsl-head-copy",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "dsl-hud-name",
								children: "DSH Live"
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "dsl-hud-subtitle",
								children: "小澜 · 实时语音伙伴"
							})]
						}), !showError && headerMeta]
					}),
					!showError && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "dsl-stage",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: "dsl-avatar-wrap",
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(LiveAvatar, {
								phase: displayPhase,
								muted: state.muted,
								speaking: state.phase === "speaking" && !state.muted
							})
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "dsl-status",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "dsl-status-top",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "dsl-live-badge",
										children: "LIVE"
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										className: "dsl-guard-chip",
										"data-testid": "dsh-live-echo-guard",
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(ShieldIcon, {}), "全双工 · 回声护栏"]
									})]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("h2", {
									className: "dsl-status-title",
									"data-testid": "dsh-live-title",
									"aria-live": "polite",
									children: [copy.title, animated && !state.muted && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(AnimatedDots, {})]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: "dsl-status-sub",
									"data-testid": "dsh-live-sub",
									children: copy.sub
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "dsl-level-row",
									"aria-hidden": "true",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(HeroWave, {}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "dsl-level-label",
										children: copy.short
									})]
								})
							]
						})]
					}),
					settings,
					!showError && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "dsl-transcript",
						ref: transcriptRef,
						"data-testid": "dsh-live-transcript",
						children: [
							state.userText !== "" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "dsl-caption is-user",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "dsl-caption-avatar",
									"aria-hidden": "true",
									children: "你"
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "dsl-caption-copy",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "dsl-who",
										children: "你 · 语音"
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
										"data-testid": "dsh-live-user",
										children: state.userText
									})]
								})]
							}, `user-${state.userText}`),
							state.assistantText !== "" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "dsl-caption is-assistant",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "dsl-caption-avatar is-bot",
									"aria-hidden": "true",
									children: "澜"
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "dsl-caption-copy",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "dsl-who",
										children: "小澜 · 回答"
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
										"data-testid": "dsh-live-assistant",
										children: assistantVisible
									})]
								})]
							}, `assistant-${state.assistantText.length}`),
							state.userText === "" && state.assistantText === "" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "dsl-hint-card",
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "dsl-hint-icon",
										"aria-hidden": "true",
										children: "✦"
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: "直接开口就行" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
										className: "dsl-hint",
										children: copy.hint || "我会留在当前会话里，和你一轮一轮聊下去。"
									})] }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "dsl-hint-shortcut",
										children: "Ctrl ⇧ L"
									})
								]
							})
						]
					}),
					state.notice !== "" && !showError && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "dsl-notice",
						"data-testid": "dsh-live-notice",
						children: state.notice
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("footer", {
						className: "dsl-hud-foot",
						children: showError ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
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
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(RetryIcon, {}), "重试"]
							})
						] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "dsl-keys",
								children: "Esc 结束 · 开口即打断 · 全双工收音"
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
								type: "button",
								className: `dsl-btn${state.muted ? " is-off" : ""}`,
								"aria-label": state.muted ? "恢复聆听" : "静音麦克风",
								"aria-pressed": state.muted,
								title: state.muted ? "恢复聆听" : "静音麦克风",
								onClick: () => runtime.toggleMute(),
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(MicIcon$1, { off: state.muted }), state.muted ? "恢复聆听" : "静音"]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
								type: "button",
								className: "dsl-btn",
								"data-testid": "dsh-live-interrupt",
								onClick: () => void runtime.interrupt("button"),
								disabled: state.phase !== "speaking",
								title: "停止当前朗读，继续听你说",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(InterruptIcon$1, {}), "打断"]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
								type: "button",
								className: "dsl-btn is-end",
								onClick: () => void runtime.stop("button"),
								title: "结束 Live（Esc）",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(StopIcon$1, {}), "结束 Live"]
							})
						] })
					})
				]
			});
		}
		// src/client/LiveControl.tsx
		/** Composer Live seat, active strip, and fallback overlay host for old DSH shells. */
		const STRIP_ITEMS = Array.from({ length: 28 }, (_, index) => ({
			index,
			weight: .72 + index * 37 % 13 / 26
		}));
		function MicIcon({ off = false }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
				viewBox: "0 0 16 16",
				width: "15",
				height: "15",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.45",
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
				width: "15",
				height: "15",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.55",
				strokeLinecap: "round",
				"aria-hidden": "true",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M4 3.5v9M8 2.5v11M12 4.5v7" })
			});
		}
		function PanelIcon() {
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
						x: "1.8",
						y: "2.4",
						width: "12.4",
						height: "11.2",
						rx: "2.4"
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M9.8 2.4v11.2" }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M11.7 5.4h.9M11.7 7.8h.9" })
				]
			});
		}
		function copyFor(state) {
			if (state.phase === "error") return {
				short: "不可用",
				sub: state.error || "请稍后再试。"
			};
			if (state.muted && state.active) return {
				short: "已静音",
				sub: "麦克风已暂停，点「恢复聆听」继续。"
			};
			switch (state.phase) {
				case "starting": return {
					short: "连接中",
					sub: "打开麦克风，连接当前会话的语音通道。"
				};
				case "listening": return {
					short: "在听",
					sub: "直接说话，或开口打断回答"
				};
				case "recognizing": return {
					short: "识别中",
					sub: "把刚才的话变成文字，很快就好。"
				};
				case "thinking": return {
					short: "思考中",
					sub: "正在当前会话里处理，回答会自动读出来。"
				};
				case "speaking": return {
					short: "回答中",
					sub: "全双工收音中——你开口就会打断我"
				};
				default: return {
					short: "",
					sub: ""
				};
			}
		}
		function formatElapsed(startedAt, now) {
			if (startedAt === null) return "00:00";
			const total = Math.max(0, Math.floor((now - startedAt) / 1e3));
			return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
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
		function visualLevelFor(phase, level) {
			if (phase === "thinking") return Math.max(.3, level);
			if (phase === "starting") return Math.max(.16, level * .5);
			if (phase === "speaking") return Math.max(.24, level);
			if (phase === "recognizing") return Math.max(.18, level);
			return level;
		}
		function Equalizer() {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				className: "dsl-eq",
				"aria-hidden": "true",
				children: STRIP_ITEMS.map((bar) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					className: "dsl-eq-bar",
					style: {
						"--i": bar.index,
						"--w": bar.weight,
						height: `${Math.round(7 + bar.weight * 11)}px`
					}
				}, bar.index))
			});
		}
		function useHudPosition(anchor, visible) {
			const [position, setPosition] = (0, react.useState)({
				left: 12,
				bottom: 96,
				width: 720,
				maxHeight: 730
			});
			(0, react.useEffect)(() => {
				if (!visible) return;
				let frame = 0;
				const update = () => {
					const viewportWidth = window.innerWidth;
					const viewportHeight = window.innerHeight;
					if (anchor === null) {
						const width = Math.min(720, Math.max(300, viewportWidth - 24));
						const bottom = 96;
						setPosition({
							left: Math.max(12, (viewportWidth - width) / 2),
							bottom,
							width,
							maxHeight: Math.min(730, Math.max(320, viewportHeight - bottom - 12))
						});
						return;
					}
					const rect = anchor.getBoundingClientRect();
					const width = Math.min(Math.max(rect.width, 640), 760, Math.max(300, viewportWidth - 24));
					const left = Math.max(12, Math.min(viewportWidth - width - 12, rect.left + (rect.width - width) / 2));
					const bottom = Math.max(12, viewportHeight - rect.top + 14);
					const maxHeight = Math.min(730, Math.max(320, viewportHeight - bottom - 12));
					setPosition((previous) => Math.abs(previous.left - left) < .5 && Math.abs(previous.bottom - bottom) < .5 && Math.abs(previous.width - width) < .5 && Math.abs(previous.maxHeight - maxHeight) < .5 ? previous : {
						left,
						bottom,
						width,
						maxHeight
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
		function LiveControl(props) {
			const { sessionId, inputActions, locked = false, onActiveChange, runtime } = props;
			const state = (0, react.useSyncExternalStore)(runtime.subscribe, runtime.getSnapshot, runtime.getSnapshot);
			const activeHere = state.active && state.sessionId === sessionId;
			const errorHere = state.phase === "error" && state.error !== "" && runtime.currentSessionId === sessionId;
			const fallbackVisible = !runtime.sidebarAvailable && (activeHere || errorHere);
			const now = useNow(activeHere);
			const [anchor, setAnchor] = (0, react.useState)(null);
			const probe = (0, react.useCallback)((node) => {
				setAnchor(node?.closest("[data-composer-card]") ?? null);
			}, []);
			const position = useHudPosition(anchor, fallbackVisible);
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
					}
				};
				window.addEventListener("keydown", onKey, true);
				return () => window.removeEventListener("keydown", onKey, true);
			}, [
				state.active,
				sessionId,
				locked,
				runtime,
				inputActions
			]);
			const copy = copyFor(state);
			const rootStyle = { "--dsl-level": visualLevelFor(state.phase, state.level).toFixed(3) };
			const elapsed = formatElapsed(state.startedAt, now);
			const fallbackHud = fallbackVisible && sessionId !== void 0 && typeof document !== "undefined" ? (0, react_dom.createPortal)(/* @__PURE__ */ (0, react_jsx_runtime.jsx)(LivePanel, {
				sessionId,
				runtime,
				compact: position.maxHeight < 640,
				overlayStyle: {
					left: `${position.left}px`,
					bottom: `${position.bottom}px`,
					width: `${position.width}px`,
					maxHeight: `${position.maxHeight}px`
				}
			}), document.body) : null;
			if (sessionId === void 0) return null;
			const start = () => {
				if (locked) return;
				runtime.start(sessionId, inputActions);
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: `dsl-root${activeHere ? " is-active" : ""}`,
				"data-testid": "dsh-live-root",
				"data-active": activeHere ? "true" : "false",
				"data-phase": state.phase,
				"data-tts": state.ttsAvailable ? "true" : "false",
				"data-tts-mode": state.ttsMode,
				"data-sidebar": runtime.sidebarAvailable ? "native" : "fallback",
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
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Equalizer, {}),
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
							runtime.sidebarAvailable && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: "dsl-strip-btn dsl-strip-btn-panel",
								"data-testid": "dsh-live-strip-panel",
								"aria-label": "打开右侧 Live 面板",
								title: "打开右侧 Live 面板",
								onClick: () => runtime.showSidebarPanel(sessionId),
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(PanelIcon, {})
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
								className: "dsl-idle-spark",
								"aria-hidden": "true"
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "dsl-tip",
								role: "tooltip",
								children: "开始 Live 语音对话 · Ctrl+Shift+L"
							})
						]
					}),
					fallbackHud
				]
			});
		}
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
`;
		/** Insert the stylesheet once per document. */
		function ensureLiveStyles() {
			if (typeof document === "undefined") return;
			const existing = document.getElementById(LIVE_STYLE_ID);
			if (existing !== null) {
				existing.textContent = LIVE_STYLES;
				return;
			}
			const style = document.createElement("style");
			style.id = LIVE_STYLE_ID;
			style.textContent = LIVE_STYLES;
			document.head.appendChild(style);
		}
		// src/client.tsx
		/**
		* dsh-live — browser entry.
		*
		* Registers the Live control in the composer's activity seat and the voice
		* studio as a native DSH right-sidebar tab. The floating HUD remains only as a
		* compatibility fallback when the right-sidebar services are unavailable.
		*/
		const name = "dsh-live";
		/** Services required for composer/right-sidebar registration and the speech Remote. */
		const inject = [
			"slots",
			"sessions",
			"remote",
			"sidebarRight",
			"sidebarRightTabs"
		];
		const SIDEBAR_TAB_ID = "dsh-live/voice";
		const SIDEBAR_TAB_KIND = "dsh-live";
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
			if (ctx.sidebarRightTabs !== void 0) try {
				let disposeType;
				let disposeBody;
				let disposeTitle;
				const setup = () => {
					disposeType = ctx.sidebarRightTabs.register({
						id: SIDEBAR_TAB_ID,
						kind: SIDEBAR_TAB_KIND,
						title: () => "DSH Live",
						keepMounted: true,
						guide: [{
							id: "dsh-live-voice",
							order: 45,
							title: () => "DSH Live 语音",
							description: () => "全双工语音工作台"
						}]
					});
					try {
						disposeBody = ctx.slots.inject("sidebar.right.pane.tab", () => ctx.slots.register({
							name: "sidebar.right.pane.tab",
							key: SIDEBAR_TAB_ID,
							inject: () => ({
								runtime,
								docked: true
							})
						}, LivePanel));
						disposeTitle = ctx.slots.inject("sidebar.right.pane.tab.title", () => ctx.slots.register({
							name: "sidebar.right.pane.tab.title",
							key: SIDEBAR_TAB_ID,
							inject: () => ({ runtime })
						}, LivePanelTitle));
					} catch (error) {
						if (typeof disposeBody === "function") disposeBody();
						disposeType?.();
						throw error;
					}
					runtime.setSidebarAvailable(true);
					return () => {
						runtime.setSidebarAvailable(false);
						if (typeof disposeTitle === "function") disposeTitle();
						if (typeof disposeBody === "function") disposeBody();
						disposeType?.();
					};
				};
				if (typeof ctx.effect === "function") ctx.effect(setup, "dsh-live: right-sidebar tab");
				else setup();
			} catch (error) {
				runtime.setSidebarAvailable(false);
				console.warn("[dsh-live] failed to register the right-sidebar tab; using overlay fallback", error);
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
