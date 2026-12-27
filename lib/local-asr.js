// SPDX-License-Identifier: MIT
// ============================================================================
// dsh-voice-to-text — host-side LOCAL offline ASR models via sherpa-onnx.
//
// Multiple lightweight models are supported. Each model is described by a
// pinned file manifest (sizes + SHA-256) and a recognizer family
// ("transducer", "sense_voice" or "paraformer"). A user can also define a
// custom model by supplying direct file URLs; custom downloads have no pinned
// checksum, while built-in models are verified against immutable revisions.
//
// Pipeline: browser decodes its recording to 16 kHz mono float32 PCM and posts
// the raw little-endian bytes (base64). This module feeds sherpa-onnx
// directly — no WAV container, no ffmpeg, no re-encode on the host.
// ============================================================================

import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join } from "node:path";
import { stat, lstat, mkdir, rename, unlink, readdir, open } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { createHash } from "node:crypto";
import { runWithSignal } from "./host-utils.js";

const require = createRequire(import.meta.url);

/** sherpa-onnx wants 16 kHz mono. */
export const TARGET_SAMPLE_RATE = 16000;
/** Upper bound for one custom model file. Lightweight models are far smaller. */
const CUSTOM_FILE_MAX_BYTES = 2 * 1024 * 1024 * 1024;

function voiceRoot() {
	const home = process.env.DSH_HOME && process.env.DSH_HOME.length > 0 ? process.env.DSH_HOME : join(homedir(), ".dsh");
	return join(home, "voice");
}

// ── built-in lightweight models ────────────────────────────────────────────

const HF = (repo, revision) => [
	"https://hf-mirror.com/" + repo + "/resolve/" + revision,
	"https://huggingface.co/" + repo + "/resolve/" + revision
];

const BUILTIN_MODELS = {
	"x-asr": {
		kind: "transducer",
		dir: "x-asr",
		sourceUrl: "https://huggingface.co/csukuangfj2/sherpa-onnx-x-asr-zipformer-transducer-zh-en-punct-int8-2026-06-03",
		mirrors: HF("csukuangfj2/sherpa-onnx-x-asr-zipformer-transducer-zh-en-punct-int8-2026-06-03", "ce812cc05d858539a68dd42e86f4fd7a9ce1acf0"),
		files: {
			"tokens.txt": { role: "tokens", size: 58806, sha256: "b818a60878b9aae978cbb8ad594acbd403d76d1af2e31ef4197c84e2dbdba27c" },
			"decoder-epoch-99-avg-1.onnx": { role: "decoder", size: 11309084, sha256: "a9fe7c320337e6f510809c028a8accf074d45f42aab852e2d29830babc41a3f9" },
			"encoder-epoch-99-avg-1.int8.onnx": { role: "encoder", size: 161744450, sha256: "fe0198b52626f2a1012ebb6d6a7259c5137c4c964f3a524135e353f4687b5d14" },
			"joiner-epoch-99-avg-1.int8.onnx": { role: "joiner", size: 2581422, sha256: "aedb7fa697b2ab43f20499826fff7c997eea7d67db77be97769aeeeb726e63b3" }
		}
	},
	sensevoice: {
		kind: "sense_voice",
		dir: "sensevoice",
		sourceUrl: "https://huggingface.co/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17",
		mirrors: HF("csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17", "2365baeacb507f821a0c8120fcee3d484dba7a07"),
		files: {
			"tokens.txt": { role: "tokens", size: 315894, sha256: "f449eb28dc567533d7fa59be34e2abca8784f771850c78a47fb731a31429a1dc" },
			"model.int8.onnx": { role: "model", size: 239233841, sha256: "c71f0ce00bec95b07744e116345e33d8cbbe08cef896382cf907bf4b51a2cd51" }
		}
	},
	"funasr-nano": {
		kind: "sense_voice",
		dir: "funasr-nano",
		sourceUrl: "https://huggingface.co/csukuangfj/sherpa-onnx-sense-voice-funasr-nano-int8-2025-12-17",
		mirrors: HF("csukuangfj/sherpa-onnx-sense-voice-funasr-nano-int8-2025-12-17", "ebb95fbda2a034d9a8f3b2d2cba32c104b60bed3"),
		files: {
			"tokens.txt": { role: "tokens", size: 939815, sha256: "2db4bb25d046e8849e336c9465e248e1694914d996c58c71bdeca18cfb722992" },
			"model.int8.onnx": { role: "model", size: 263531902, sha256: "9dc6e72aa8bc6f5966cf2857a0ce3a425b1d72e91500e147d66329f407c017a1" }
		}
	},
	paraformer: {
		kind: "paraformer",
		dir: "paraformer",
		sourceUrl: "https://huggingface.co/csukuangfj/sherpa-onnx-paraformer-zh-2023-09-14",
		mirrors: HF("csukuangfj/sherpa-onnx-paraformer-zh-2023-09-14", "def027084691107096b5ebba69785756d63de6c5"),
		files: {
			"tokens.txt": { role: "tokens", size: 75756, sha256: "59aba8873a2ed1e122c25fee421e25f283b63290efbde85c1f01a853d83cb6e6" },
			"model.int8.onnx": { role: "model", size: 243371218, sha256: "f36a0433bcf096bd6d6f11b80a3ac8bed110bdca632fe0d731df8d1a84475945" }
		}
	}
};

/** Required local filenames and their recognizer role for a custom model. */
const CUSTOM_KINDS = {
	sense_voice: { "model.onnx": "model", "tokens.txt": "tokens" },
	paraformer: { "model.onnx": "model", "tokens.txt": "tokens" },
	transducer: { "encoder.onnx": "encoder", "decoder.onnx": "decoder", "joiner.onnx": "joiner", "tokens.txt": "tokens" }
};

function modelError(message, code = "invalid-model") {
	const error = new Error(message);
	error.code = code;
	return error;
}

function validateCustomSpec(spec) {
	if (!spec || typeof spec !== "object" || Array.isArray(spec)) throw modelError("自定义模型配置无效");
	const kind = spec.kind;
	const required = CUSTOM_KINDS[kind];
	if (!required) throw modelError("不支持的自定义模型类型");
	const files = spec.files;
	if (!files || typeof files !== "object" || Array.isArray(files)) throw modelError("自定义模型文件配置无效");
	const cleanFiles = {};
	for (const name of Object.keys(required)) {
		const raw = files[name];
		if (typeof raw !== "string" || raw.trim() === "") throw modelError("自定义模型缺少文件链接：" + name);
		const url = raw.trim();
		if (url.length > 4096) throw modelError("自定义模型链接过长");
		let parsed;
		try { parsed = new URL(url); } catch { throw modelError("自定义模型链接无效：" + name); }
		if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw modelError("自定义模型链接只支持 http(s)：" + name);
		cleanFiles[name] = url;
	}
	return { kind, files: cleanFiles };
}

/**
 * Resolve a model id (and optional custom spec) into a concrete descriptor.
 * Built-in descriptors carry exact sizes and SHA-256 digests; custom ones carry
 * the user-supplied URL and their own cache directory.
 */
export function resolveModel(modelId = "x-asr", customSpec) {
	if (modelId === "custom") {
		const custom = validateCustomSpec(customSpec);
		const required = CUSTOM_KINDS[custom.kind];
		const hash = createHash("sha1").update(JSON.stringify(custom.files) + "|" + custom.kind).digest("hex").slice(0, 12);
		const dir = join(voiceRoot(), "custom", custom.kind + "-" + hash);
		const files = {};
		for (const [name, role] of Object.entries(required)) {
			files[name] = {
				role,
				minBytes: 1,
				maxBytes: CUSTOM_FILE_MAX_BYTES,
				urls: [custom.files[name]]
			};
		}
		return {
			id: "custom",
			kind: custom.kind,
			dir,
			files,
			totalBytes: 0,
			sourceUrl: "",
			cacheKey: "custom:" + custom.kind + ":" + hash,
			custom
		};
	}
	const def = BUILTIN_MODELS[modelId];
	if (!def) throw modelError("未知的本地模型：" + String(modelId));
	const files = {};
	let totalBytes = 0;
	for (const [name, file] of Object.entries(def.files)) {
		totalBytes += file.size;
		files[name] = {
			role: file.role,
			minBytes: file.size,
			maxBytes: file.size,
			sha256: file.sha256,
			urls: def.mirrors.map((base) => base + "/" + name)
		};
	}
	return {
		id: modelId,
		kind: def.kind,
		dir: join(voiceRoot(), def.dir),
		files,
		totalBytes,
		sourceUrl: def.sourceUrl,
		cacheKey: modelId
	};
}

function fileStatReady(info, spec) {
	return info.isFile() && info.size >= spec.minBytes && info.size <= spec.maxBytes;
}

async function modelFileReady(path, spec) {
	try {
		return fileStatReady(await stat(path), spec);
	} catch {
		return false;
	}
}

export async function modelReady(desc) {
	try {
		for (const [name, spec] of Object.entries(desc.files)) {
			if (!(await modelFileReady(join(desc.dir, name), spec))) return false;
		}
		return true;
	} catch {
		return false;
	}
}

// ── model download (mirrors, progress, atomic) ─────────────────────────────

const MODEL_DOWNLOAD_IDLE_MS = 60_000;
const downloadControllers = new Map();
const downloadStates = new Map();

function emptyDownloadState() {
	return { running: false, cancelled: false, error: "", progress: { file: "", done: 0, total: 0 } };
}

/** Download state for one model, keyed by its id. With cacheKey, a stale
 *  custom-spec download state from an older selection is ignored. */
export function getDownloadState(modelId = "x-asr", cacheKey) {
	const state = downloadStates.get(modelId);
	if (!state) return emptyDownloadState();
	if (cacheKey && state.cacheKey && state.cacheKey !== cacheKey) return emptyDownloadState();
	return { ...state, progress: { ...state.progress } };
}

export function cancelModelDownload(modelId = "x-asr") {
	const controller = downloadControllers.get(modelId);
	if (!controller) return false;
	const state = downloadStates.get(modelId);
	if (state) state.cancelled = true;
	controller.abort();
	return true;
}

async function partialSize(path, maxBytes) {
	try {
		const info = await lstat(path);
		if (info.isFile() && info.size <= maxBytes) return info.size;
		await unlink(path);
	} catch (error) {
		if (error.code !== "ENOENT") throw error;
	}
	return 0;
}

function responseRange(res, offset, spec) {
	const encoding = res.headers.get("content-encoding");
	if (encoding && encoding.toLowerCase() !== "identity") throw new Error("unexpected download content encoding");
	const lengthHeader = res.headers.get("content-length");
	const length = lengthHeader ? Number(lengthHeader) : null;
	if (length !== null && (!Number.isSafeInteger(length) || length < 0)) throw new Error("invalid download content-length");
	if (length > spec.maxBytes) throw new Error("download exceeds maximum size (" + spec.maxBytes + " bytes)");

	if (res.status === 200) {
		if (length !== null && length < spec.minBytes) throw new Error("download too small (" + length + "/" + spec.minBytes + " bytes)");
		return { start: 0, total: length ?? spec.maxBytes, limit: length ?? spec.maxBytes, expected: length };
	}
	const range = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(res.headers.get("content-range") ?? "");
	if (res.status !== 206 || offset === 0 || !range) throw new Error("invalid download content-range");
	const [, start, end, total] = range.map(Number);
	if (start !== offset || !Number.isSafeInteger(end) || end < start || end >= total || total !== spec.maxBytes
		|| (length !== null && length !== end - start + 1)) throw new Error("invalid download content-range");
	return { start, total, limit: end + 1, expected: end + 1 };
}

async function receiveFile(url, part, offset, spec, onProgress, signal, idleTimeoutMs) {
	signal.throwIfAborted();
	const request = new AbortController();
	const abort = () => request.abort(signal.reason);
	signal.addEventListener("abort", abort, { once: true });
	const idleTimer = setTimeout(() => request.abort(new Error("download stalled")), idleTimeoutMs);
	let reader = null;
	let file = null;
	let complete = false;
	let overflow = false;
	try {
		const headers = { "accept-encoding": "identity" };
		if (offset > 0) headers.range = "bytes=" + offset + "-";
		const res = await runWithSignal(() => fetch(url, { signal: request.signal, headers }), request.signal);
		reader = res.body ? res.body.getReader() : null;
		if (res.status === 416 && offset > 0) return null;
		if (!res.ok) throw new Error("HTTP " + res.status);
		if (!reader) throw new Error("empty download response");

		const range = responseRange(res, offset, spec);
		request.signal.throwIfAborted();
		idleTimer.refresh();
		file = await open(part, range.start === 0 ? "w" : "a", 0o600);
		let done = range.start;
		onProgress(done, range.total);
		for (;;) {
			const chunk = await runWithSignal(() => reader.read(), request.signal);
			if (chunk.done) break;
			if (!chunk.value?.byteLength) continue;
			if (chunk.value.byteLength > range.limit - done) {
				overflow = true;
				throw new Error("download exceeds maximum size (" + range.limit + " bytes)");
			}
			idleTimer.refresh();
			await file.writeFile(chunk.value);
			done += chunk.value.byteLength;
			onProgress(done, range.total);
		}
		if (range.expected !== null && done !== range.expected) {
			throw new Error("truncated download (" + done + "/" + range.expected + " bytes)");
		}
		if (done < spec.minBytes) throw new Error("download too small (" + done + "/" + spec.minBytes + " bytes)");
		complete = true;
		return done;
	} finally {
		clearTimeout(idleTimer);
		signal.removeEventListener("abort", abort);
		if (!complete) {
			request.abort();
			if (reader) void reader.cancel().catch(() => {});
		}
		if (file) await file.close();
		if (overflow) await unlink(part);
	}
}

async function installPartial(part, target, spec, signal) {
	if (spec.sha256) {
		const hash = createHash("sha256");
		for await (const chunk of createReadStream(part, { signal })) hash.update(chunk);
		if (hash.digest("hex") !== spec.sha256) {
			await unlink(part);
			return false;
		}
	}
	signal.throwIfAborted();
	await rename(part, target);
	return true;
}

async function downloadFile(urls, filename, targetDir, spec, onProgress, signal, idleTimeoutMs) {
	const target = join(targetDir, filename);
	const part = target + ".part";
	// A pinned checksum verifies bytes resumed across requests and across mirrors.
	const resumable = Boolean(spec.sha256) && spec.minBytes === spec.maxBytes;
	const errors = [];
	for (const url of urls) {
		signal.throwIfAborted();
		let offset = await partialSize(part, resumable ? spec.maxBytes : 0);
		if (offset === spec.maxBytes) {
			if (await installPartial(part, target, spec, signal)) {
				onProgress(offset, offset);
				return;
			}
			offset = 0;
		}
		for (;;) {
			onProgress(offset, spec.maxBytes);
			try {
				const done = await receiveFile(url, part, offset, spec, onProgress, signal, idleTimeoutMs);
				if (done !== null && await installPartial(part, target, spec, signal)) {
					onProgress(done, done);
					return;
				}
				// Retry a stale range or corrupted prefix with a full request.
				if (offset === 0) throw new Error("download SHA-256 mismatch");
				offset = 0;
			} catch (error) {
				if (!resumable) await unlink(part).catch(() => {});
				signal.throwIfAborted();
				errors.push(url + ": " + error.message);
				break;
			}
		}
	}
	throw new Error("download failed: " + errors.join("; "));
}

/** Remove artifacts from older builds that renamed failures to .part.fail. */
async function cleanStaleParts(dir) {
	const entries = await readdir(dir).catch(() => []);
	for (const entry of entries) {
		if (!entry.endsWith(".part.fail")) continue;
		try { await unlink(join(dir, entry)); } catch { /* locked or already gone */ }
	}
}

function validateDownloadSpec(name, spec) {
	if (!spec || !Number.isSafeInteger(spec.minBytes) || !Number.isSafeInteger(spec.maxBytes)
		|| spec.minBytes < 1 || spec.maxBytes < spec.minBytes
		|| !Array.isArray(spec.urls) || spec.urls.length === 0
		|| (spec.sha256 !== undefined && !/^[a-f0-9]{64}$/.test(spec.sha256))) {
		throw new TypeError("invalid model download file specification: " + name);
	}
}

/** Start or resume a background download for one resolved model. */
export async function startModelDownload(desc) {
	for (const [name, spec] of Object.entries(desc.files)) validateDownloadSpec(name, spec);
	const active = downloadControllers.get(desc.id);
	if (active) {
		const activeState = downloadStates.get(desc.id);
		if (activeState?.cacheKey === desc.cacheKey) return { ok: true, started: false, reason: "running" };
		// A custom spec was changed while its previous download was live.
		active.abort();
		downloadControllers.delete(desc.id);
	}
	if (await modelReady(desc)) return { ok: true, started: false, reason: "ready" };

	const controller = new AbortController();
	downloadControllers.set(desc.id, controller);
	const state = { running: true, cancelled: false, error: "", progress: { file: "", done: 0, total: 0 }, cacheKey: desc.cacheKey };
	downloadStates.set(desc.id, state);
	const finish = () => {
		state.running = false;
		if (downloadControllers.get(desc.id) === controller) downloadControllers.delete(desc.id);
	};
	const { signal } = controller;
	void (async () => {
		try {
			await mkdir(desc.dir, { recursive: true });
			await cleanStaleParts(desc.dir);
			for (const [name, spec] of Object.entries(desc.files)) {
				if (await modelFileReady(join(desc.dir, name), spec)) continue;
				await downloadFile(spec.urls, name, desc.dir, spec, (done, total) => {
					state.progress = { file: name, done, total };
				}, signal, MODEL_DOWNLOAD_IDLE_MS);
			}
			if (!signal.aborted) disposeRecognizer();
		} catch (error) {
			if (!signal.aborted) state.error = error.message;
		} finally {
			finish();
		}
	})();
	return { ok: true, started: true };
}

// ── recognizer (sherpa-onnx, single active model + serialized decode) ───────

let recognizer = null;
let recognizerKey = null;
/** In-flight load memo: concurrent transcriptions must share ONE load. */
let recognizerLoading = null;
let recognizerGeneration = 0;
let queue = Promise.resolve();
let pendingTranscriptions = 0;
const MAX_PENDING_TRANSCRIPTIONS = 4;
const MAX_AUDIO_SECONDS = 600;

/** Whether the optional native runtime can be resolved (does not load it). */
export function runtimeAvailable() {
	try {
		require.resolve("sherpa-onnx-node");
		return true;
	} catch {
		return false;
	}
}

function rolePath(desc, role) {
	for (const [name, spec] of Object.entries(desc.files)) {
		if (spec.role === role) return join(desc.dir, name);
	}
	throw modelError("模型缺少必需文件：" + role);
}

async function loadRecognizer(desc) {
	let sherpa;
	try {
		sherpa = require("sherpa-onnx-node");
	} catch (cause) {
		const error = new Error("本地离线识别不可用：sherpa-onnx-node 未安装，或当前平台没有预编译产物。请在设置中改用云端 ASR 或浏览器 Web Speech。");
		error.code = "local-engine-unavailable";
		error.cause = cause;
		throw error;
	}
	const { OfflineRecognizer } = sherpa;
	const tokens = rolePath(desc, "tokens");
	const modelConfig = { tokens, provider: "cpu", numThreads: 4 };
	if (desc.kind === "sense_voice") {
		modelConfig.senseVoice = { model: rolePath(desc, "model"), language: "auto", useInverseTextNormalization: 1 };
	} else if (desc.kind === "paraformer") {
		modelConfig.paraformer = { model: rolePath(desc, "model") };
	} else if (desc.kind === "transducer") {
		modelConfig.transducer = {
			encoder: rolePath(desc, "encoder"),
			decoder: rolePath(desc, "decoder"),
			joiner: rolePath(desc, "joiner")
		};
	} else {
		throw modelError("不支持的模型类型：" + desc.kind);
	}
	const config = {
		modelConfig,
		featConfig: { sampleRate: TARGET_SAMPLE_RATE, featureDim: 80 }
	};
	// Loading the int8 models is quick, but keep the host event loop free where
	// the addon offers the async factory (sherpa-onnx-node >= 1.13).
	try {
		if (typeof OfflineRecognizer.createAsync === "function") return await OfflineRecognizer.createAsync(config);
	} catch {
		// Fall through to the synchronous constructor (older addon builds).
	}
	return new OfflineRecognizer(config);
}

/**
 * Get (or lazily load) the recognizer for a resolved model. Only one model is
 * held in memory at a time; switching model replaces it.
 * @param {ReturnType<typeof resolveModel>} desc
 */
export async function ensureRecognizer(desc, loader = loadRecognizer) {
	if (recognizer !== null && recognizerKey === desc.cacheKey) return recognizer;
	if (recognizerLoading !== null) {
		if (recognizerLoading.key === desc.cacheKey) return recognizerLoading.promise;
		await recognizerLoading.promise.catch(() => {});
		return ensureRecognizer(desc, loader);
	}
	const generation = recognizerGeneration;
	const loading = { key: desc.cacheKey, promise: null };
	loading.promise = (async () => {
		if (!(await modelReady(desc))) {
			throw modelError("所选本地模型未就绪，请先在设置中下载或检查模型文件", "model-not-ready");
		}
		const rec = await loader(desc);
		// disposeRecognizer may invalidate an in-flight load. Its original
		// callers can still finish, but it must not repopulate the singleton.
		if (generation === recognizerGeneration && recognizerLoading === loading) {
			recognizer = rec;
			recognizerKey = desc.cacheKey;
		}
		return rec;
	})().finally(() => {
		if (recognizerLoading === loading) recognizerLoading = null;
	});
	recognizerLoading = loading;
	return loading.promise;
}

/** Normalize model output (SenseVoice metadata tokens, extra whitespace). */
export function cleanupAsrText(text) {
	if (typeof text !== "string") return "";
	return text.replace(/<\|[^|]*\|>/g, "").replace(/\s+/g, " ").trim();
}

/**
 * Transcribe 16 kHz mono float32 samples with one resolved model. Decodes are
 * serialized — the sherpa-onnx handle is not thread-safe.
 * @param {Float32Array} samples
 * @param {number} sampleRate
 * @param {ReturnType<typeof resolveModel>} desc
 * @returns {Promise<string>}
 */
export async function transcribePcm(samples, sampleRate, desc, signal) {
	if (!(samples instanceof Float32Array) || samples.length === 0) {
		return "";
	}
	if (signal && signal.aborted) throw abortedError();
	if (!Number.isInteger(sampleRate) || sampleRate < 8000 || sampleRate > 192000 || samples.length > sampleRate * MAX_AUDIO_SECONDS) {
		throw invalidAudioError("无效的 PCM 采样率或音频时长（最多 10 分钟）");
	}
	for (const sample of samples) if (!Number.isFinite(sample)) throw invalidAudioError("PCM 音频包含无效采样值");
	if (pendingTranscriptions >= MAX_PENDING_TRANSCRIPTIONS) {
		const error = new Error("本地识别繁忙，请稍后重试");
		error.code = "asr-busy";
		throw error;
	}
	pendingTranscriptions++;
	try {
		const rec = await ensureRecognizer(desc);
		const run = async () => {
			// The native API has no cancellation primitive. Check before and
			// after decoding so abandoned queued work does not run, and abandoned
			// in-flight work cannot return a stale transcript to its caller.
			if (signal && signal.aborted) throw abortedError();
			const stream = rec.createStream();
			stream.acceptWaveform({ samples, sampleRate });
			const result = await rec.decodeAsync(stream);
			if (signal && signal.aborted) throw abortedError();
			return result;
		};
		const result = await (queue = queue.then(run, run));
		return cleanupAsrText(result && typeof result.text === "string" ? result.text : "");
	} finally {
		pendingTranscriptions--;
	}
}

/** Cancellation error for an abandoned request (the host maps it to asr-aborted). */
function abortedError() {
	const error = new Error("已取消");
	error.code = "asr-aborted";
	return error;
}

function invalidAudioError(message) {
	const error = new Error(message);
	error.code = "invalid-audio";
	return error;
}

/** Decode base64 little-endian f32 PCM bytes into a Float32Array. */
export function base64ToFloat32(base64) {
	if (typeof base64 !== "string" || base64 === "") return new Float32Array(0);
	// Buffer.from(base64) otherwise silently ignores invalid bytes, missing
	// padding and partial samples, passing malformed data to native inference.
	if (base64.length % 4 !== 0 || /[^A-Za-z0-9+/=]/.test(base64)) {
		throw invalidAudioError("无效的 PCM base64 编码");
	}
	const buf = Buffer.from(base64, "base64");
	if (buf.toString("base64") !== base64 || buf.byteLength % 4 !== 0) throw invalidAudioError("PCM 音频字节不完整");
	// PCM is explicitly little endian, independent of the host architecture.
	const samples = new Float32Array(buf.byteLength / 4);
	for (let i = 0; i < samples.length; i++) {
		const value = buf.readFloatLE(i * 4);
		if (!Number.isFinite(value)) throw invalidAudioError("PCM 音频包含无效采样值");
		samples[i] = value;
	}
	return samples;
}

/** For tests: drop the singleton so a fresh recognizer can be built. */
export function disposeRecognizer() {
	recognizerGeneration++;
	recognizer = null;
	recognizerKey = null;
	recognizerLoading = null;
}
