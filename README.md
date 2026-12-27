# dsh-space-talk

**把语音输入接进 DeepSeek Harness（DSH）的输入框：按住空格说话，松开即转写；短按空格仍是普通空格。** 识别引擎（本地/自动/浏览器/云端）、本地模型（X-ASR/SenseVoice/FunASR-Nano/Paraformer/自定义）、热键与触发方式、录音提示、识别语言、麦克风、热词和 LLM 润色均可自由调整。

**Voice input for the DeepSeek Harness (DSH) composer: hold Space to talk, release to transcribe; a quick tap still inserts a normal space.** Choose local, auto, browser, or cloud recognition; X-ASR, SenseVoice, FunASR-Nano, Paraformer, or a custom local model; and configure hotkeys, trigger mode, recording indicator position, recognition language, microphone, hot-word replacements, and LLM polish.

**中文** | [English](#english)

---

## 界面截图 / Screenshots

设置 → 语音转文字 → 本地模型：可在四个内置模型和自定义入口之间切换，模型来源链接会显示在选择框下方。

Settings → Voice to text → Local model: switch between four built-in models and the custom entry; model source links are listed below the selector.

![DSH 本地模型设置](docs/images/settings-models.png)

自定义模型表单：选择模型类型，填写模型文件与 tokens 的直链。

Custom model form: choose a model family and paste direct links for the model file and tokens.

![自定义本地模型表单](docs/images/custom-model.png)

---

## 中文说明

### 功能

- 在会话输入框中按住空格约 0.32 秒开始录音，松开即转写并写入光标处。
- 短按空格插入一个普通空格，不影响正常打字。
- 录音时在 DSH 页面底部显示悬浮录音条（可切换到页面顶部）：左侧 **×** 取消，中间实时声波，右侧 **↑** 停止并转写。
- 录音条/状态提示位置可切换为「页面底部」或「页面顶部」。
- 本地离线识别可在 **X-ASR-zh-en、SenseVoice Small、FunASR-Nano CTC、Paraformer-zh** 和**自定义模型**之间选择；默认 X-ASR-zh-en int8（约 168 MiB，中英混说，自带标点与大小写）。
- 保留 Web Speech、云端 OpenAI 兼容 ASR 服务链、热词替换表、LLM 润色、麦克风设备选择、本地实时预览与失败恢复。
- 中文/日文/韩文输入法组合期间不抢空格；DSH 斜杠命令已经消费的空格也不会被改写；长按期间的按键自动重复会被吞掉。
- 识别模型和可选运行时都在本地检查；模型未就绪时设置页会显示状态，并在开始录音时后台预热识别器。

### 安装

在 DSH 侧边栏打开 **Plugins → Add plugin**，填入 `https://github.com/Ydgintm/dsh-space-talk`；或者把本地项目目录作为插件安装来源。安装后刷新一次页面。

所选本地模型会在第一次使用时自动下载到 `$DSH_HOME/voice/` 下各自的目录（默认 `~/.dsh/voice/`）。设置页会显示每个模型的大小、状态和下载进度，也可以手动下载或取消。

### 使用

1. 打开任一会话，把光标放进输入框。
2. **按住空格**约 0.32 秒开始说话。
3. 松开空格，文字写入光标处。
4. 说话期间可以在页面底部的录音条上点击 **×** 取消本次录音，或点击 **↑** 停止并转写。
5. 短按空格仍是普通空格；长按期间的系统重复按键不会产生一串空格。

设置 → **语音转文字** 中可以调整：

- 识别引擎：本地离线 / 自动 / 浏览器 Web Speech / 云端 ASR
- 本地模型：X-ASR-zh-en / SenseVoice Small / FunASR-Nano CTC / Paraformer-zh / 自定义模型
- 识别语言、麦克风设备
- 热键：空格 / Alt / 自定义
- 触发方式：空格固定为按住说话；其他热键可选按住或点按
- 录音提示位置：页面底部（默认）/ 页面顶部
- 本地模型状态与下载
- 热词替换表、云端 ASR、LLM 润色

### 本地模型

设置 → 语音转文字 → **本地模型** 可在下面几个轻量模型之间选择（界面见上方截图）。内置模型会从 pinned 的 Hugging Face 仓库下载，支持镜像、断点续传、大小与 SHA-256 校验；设置页下方也会列出四个模型的来源链接。

| 模型 | 体积 | 语言 | 标点 | 特点 |
|---|---|---|---|---|
| **X-ASR-zh-en**（默认） | 约 168 MB | 中文、English | 有 | 中英混说最自然，标点和大小写最好 |
| **SenseVoice Small** | 约 230 MB | 中/英/日/韩/粤 | 无 | 老牌轻量多语言模型，速度很快 |
| **FunASR-Nano CTC** | 约 264 MB | 中/英/日/韩/粤等 | 无 | 多语言/方言，抗噪表现较好 |
| **Paraformer-zh** | 约 243 MB | 中文为主，可混英文 | 无 | 中文专用，极快 |

模型来源与文档：

- X-ASR：[项目](https://github.com/Gilgamesh-J/X-ASR) · [sherpa-onnx 文档](https://k2-fsa.github.io/sherpa/onnx/x-asr/index.html) · [模型仓库](https://huggingface.co/csukuangfj2/sherpa-onnx-x-asr-zipformer-transducer-zh-en-punct-int8-2026-06-03)
- SenseVoice：<https://huggingface.co/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17>
- FunASR-Nano：<https://huggingface.co/csukuangfj/sherpa-onnx-sense-voice-funasr-nano-int8-2025-12-17>
- Paraformer：<https://huggingface.co/csukuangfj/sherpa-onnx-paraformer-zh-2023-09-14>

模型文件和许可证归各自上游所有，使用前请查看对应模型页。

### 自定义本地模型

在本地模型中选择 **自定义模型…** 后，可以填入自己信任的模型文件直链（表单见上方第二张截图）：

- **SenseVoice / FunASR 类**：需要 `model.onnx`、`tokens.txt`
- **Paraformer 类**：需要 `model.onnx`、`tokens.txt`
- **Zipformer 转导器**：需要 `encoder.onnx`、`decoder.onnx`、`joiner.onnx`、`tokens.txt`

保存后点击下载。插件把文件保存到 `$DSH_HOME/voice/custom/<类型>-<hash>`，并按你选择的类型加载。自定义模型链接不会校验文件哈希，请只使用可信来源；如果不确定模型类型，优先使用上面的内置模型。

如果只是要接入自己的云端语音服务，原有「云端 ASR」仍支持任意 OpenAI 兼容端点。

### 兼容性与限制

- 在 DSH 0.2.2-rc.5（Windows 桌面端 / Web GUI）上开发和验证。
- 空格只在会话输入框获得焦点时被接管。
- 本地引擎使用可选依赖 `sherpa-onnx-node`；设置页会显示本地运行库是否可用。
- 录音条固定悬浮在 DSH 页面底部或顶部，录音时可能暂时遮住输入框或页面内容。
- 本项目不是官方插件，与 DeepSeek / 深度求索公司无关联。

### 隐私

- 所选本地模型的音频在 DSH 宿主上识别，不上传。
- 浏览器 Web Speech 由浏览器语音服务处理；云端 ASR 音频发往你配置的端点。
- 云端 ASR 的 key 仅保存于宿主 `$DSH_HOME/voice-to-text.json`，不会发送到浏览器。

---

## English

### What it does

`dsh-space-talk` adds hands-free dictation to the DeepSeek Harness composer. Hold Space for about 320 ms to start recording, then release to insert the transcript at the caret. A short Space press remains an ordinary space.

A floating recording bar appears at the bottom of the DSH page while you speak:

- **×** discards the current take
- live level bars show microphone activity
- **↑** stops and transcribes

It can also be switched to the top of the page.

### Install

In the DSH sidebar, open **Plugins → Add plugin** and enter `https://github.com/Ydgintm/dsh-space-talk`, or install the local project directory. Refresh the page after installation.

The selected local model is downloaded on first use to its own directory under `$DSH_HOME/voice/` (normally `~/.dsh/voice/`). Settings show each model's size, status and download progress, with manual download/cancel controls.

### Usage

1. Open a session and put the caret in the composer.
2. **Hold Space** for about 0.32 seconds and speak.
3. Release Space; the transcript is inserted at the caret.
4. While recording, click **×** on the bottom recording bar to discard or **↑** to stop and transcribe.
5. A quick Space tap still inserts a normal space; held-key auto-repeat is swallowed.

In **Settings → Voice to text** you can configure:

- Recognition engine: Local offline / Auto / Browser Web Speech / Cloud ASR
- Local model: X-ASR-zh-en / SenseVoice Small / FunASR-Nano CTC / Paraformer-zh / Custom model
- Language and microphone device
- Hotkey: Space / Alt / custom shortcut
- Trigger mode: Space is always hold-to-talk; other hotkeys support hold or tap
- Indicator position: bottom of the page (default) / top of the page
- Local model status and download
- Hot-word replacement table, cloud ASR, and LLM polish

### Local models

Choose a lightweight local model under **Settings → Voice to text → Local model** (see the screenshot above). Built-in models download from pinned Hugging Face repositories with mirrors, resumable transfers, size checks and SHA-256 verification; source links for all four models are also listed below the selector.

| Model | Size | Languages | Punctuation | Notes |
|---|---|---|---|---|
| **X-ASR-zh-en** (default) | ~168 MB | Chinese, English | Yes | Best punctuation/casing for mixed Chinese/English |
| **SenseVoice Small** | ~230 MB | zh/en/ja/ko/yue | No | Established lightweight multilingual model, very fast |
| **FunASR-Nano CTC** | ~264 MB | zh/en/ja/ko/yue and more | No | Multilingual/dialect support, better noise robustness |
| **Paraformer-zh** | ~243 MB | Chinese-first, some English | No | Chinese-focused and extremely fast |

Model sources and documentation:

- X-ASR: [project](https://github.com/Gilgamesh-J/X-ASR) · [sherpa-onnx docs](https://k2-fsa.github.io/sherpa/onnx/x-asr/index.html) · [model repository](https://huggingface.co/csukuangfj2/sherpa-onnx-x-asr-zipformer-transducer-zh-en-punct-int8-2026-06-03)
- SenseVoice: <https://huggingface.co/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17>
- FunASR-Nano: <https://huggingface.co/csukuangfj/sherpa-onnx-sense-voice-funasr-nano-int8-2025-12-17>
- Paraformer: <https://huggingface.co/csukuangfj/sherpa-onnx-paraformer-zh-2023-09-14>

Model files and licenses belong to their respective upstream projects. Check the model pages before use.

### Custom local model

Select **Custom model…** under Local model and provide direct links to trusted model files (form shown in the second screenshot above):

- **SenseVoice / FunASR type**: `model.onnx`, `tokens.txt`
- **Paraformer type**: `model.onnx`, `tokens.txt`
- **Zipformer transducer**: `encoder.onnx`, `decoder.onnx`, `joiner.onnx`, `tokens.txt`

Save and then download. Files are stored under `$DSH_HOME/voice/custom/<type>-<hash>` and loaded using the selected family. Custom links are not hash-verified, so only use sources you trust. Prefer the built-in models if you are unsure of the model family.

For a custom cloud speech service, the existing **Cloud ASR** option still accepts any OpenAI-compatible endpoint.

### Compatibility and limitations

- Developed and verified on DSH 0.2.2-rc.5 (Windows desktop / Web GUI).
- Space is intercepted only while a session composer has focus.
- The local engine uses the optional dependency `sherpa-onnx-node`; settings report whether the native runtime is available.
- The recording bar floats at the bottom or top of the DSH page and can temporarily cover the composer or page content while recording.
- This is an unofficial plugin and is not affiliated with DeepSeek.

### Privacy

- The selected local model processes audio on the DSH host; it is not uploaded.
- Browser Web Speech is handled by the browser's speech service. Cloud ASR receives audio at the endpoint you configure.
- Cloud ASR keys are stored only on the host in `$DSH_HOME/voice-to-text.json` and are never sent to the browser.

---

## 参考与声明 / Credits and upstream

### 中文声明

本项目的代码基础来自 **dsh-voice-scribe**（MIT），并基于其 0.5.6 版本改造；上游的 MIT 许可声明已保留。上游仓库：<https://github.com/PensiveFei/dsh-voice-scribe>

与上游的主要差异：

- **触发方式**：上游默认按一下 Alt 开始、再按结束；本项目默认在输入框长按空格说话，短按空格仍是空格，Alt 热键仍可选。
- **本地模型**：上游使用 SenseVoice int8（多语言，约 230 MiB）；本项目默认使用 X-ASR-zh-en int8（约 168 MiB，中英，自带标点），并提供 SenseVoice、FunASR-Nano、Paraformer 和自定义模型选项。
- **默认引擎**：上游默认“自动”；本项目默认本地引擎（默认模型 X-ASR），本地可用时不再走浏览器识别。
- **录音提示**：上游使用顶部状态胶囊；本项目增加页面底部/顶部的悬浮录音条（取消、声波、停止并转写）。
- **输入安全**：本项目增加了短按空格还原、IME 组合保护、斜杠命令已消费空格保护、修饰键松开处理、本地运行库检查和录音开始时预热。
- **保留能力**：两者都保留 Web Speech、云端 ASR 服务链、热词表、LLM 润色、麦克风设备选择、实时预览和失败恢复。

### English credits

This project is derived from **dsh-voice-scribe** (MIT), starting from version 0.5.6; the upstream MIT notice is retained. Upstream repository: <https://github.com/PensiveFei/dsh-voice-scribe>

Differences from upstream:

- **Trigger**: upstream defaults to tapping Alt to start and tapping again to stop; this project holds Space in the composer to talk, while a short Space tap stays a space. Alt remains available.
- **Local model**: upstream uses SenseVoice int8 (multilingual, about 230 MiB); this project defaults to X-ASR-zh-en int8 (about 168 MiB, Chinese/English, with punctuation) and also offers SenseVoice, FunASR-Nano, Paraformer dropdown options and a custom-model option.
- **Default engine**: upstream defaults to Auto; this project defaults to the local engine (X-ASR by default) and does not fall through to browser recognition when the local engine is usable.
- **Recording UI**: upstream shows a top status pill; this project adds a floating bar at the bottom or top of the DSH page with cancel, live levels, and stop-and-transcribe.
- **Input safety**: this project adds short-Space restoration, IME composition protection, respect for Spaces already consumed by slash commands, modifier-release handling, a local-runtime check, and recognizer warm-up while recording.
- **Shared capabilities**: both retain Web Speech, the cloud ASR provider chain, hot words, LLM polish, microphone selection, live preview, and failure recovery.

参考插件 / Reference plugin: <https://github.com/PensiveFei/dsh-voice-scribe>
