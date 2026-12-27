# dsh-space-talk

在 DSH 会话输入框里长按空格说话，松开自动转写。短按空格仍然是一个普通空格。

## 交互

- 光标位于会话输入框时，按下裸空格（未被 DSH 命令/触发器消费的空间）会被本插件接管：按键期间不会插入空格。
- 本插件在**冒泡阶段**处理空格，先让 DSH 的编辑器与斜杠命令完成自己的判定；事件已被 `preventDefault`（例如 `/goal ` 被识别为命令参数）时不接管。
- 按住约 320 ms 后开始录音（push-to-talk），松开停止并转写。
- 不足 320 ms 就松开会插入一个普通空格，插入经过 DSH 的 `inputActions.captureInsertion()` / `insertText()`，不破坏引用芯片与撤销历史；若该 API 明确拒绝（版本过期、输入框锁定），不会绕过它去写 DOM。
- 中文/日文/韩文输入法组合期间（`isComposing` / `keyCode === 229` / 组合结束后 10 ms）不接管空格；Shift/Ctrl/Alt/Meta + Space 也不接管。
- 松开时按物理空格键匹配，即使中途按下或按住了 Shift 等修饰键，也不会把录音卡住。
- 焦点不在会话输入框、或在别的输入框中时不接管空格。
- 空格热键固定为按住说话（选「空格」时设置页隐藏触发方式选择）。

## 录音条与提示位置

- 录音/转写状态与成功/错误提示通过根作用域的 `shell.overlay` 只挂载一次，再用 `react-dom` 的 `createPortal` 渲染到 `document.body`，浮层固定在 **DSH 页面底部或顶部**。
- 录音时显示一条主题化的悬浮录音条：左侧 × 取消本次录音（丢弃，不插入），中间 20 段实时声波（Web Speech 模式下用轻动画兜底），右侧 ↑ 停止并转写。
- 状态文字（转写中、已插入、错误、模型下载进度等）在空闲时以胶囊样式显示在同一位置。
- 设置 → 语音转文字 → **录音提示位置** 可选「页面底部（默认）」或「页面顶部」。两种模式都使用 `createPortal` 挂到 `document.body`，避开输入框的 fixed 包含块。
- 录音条悬浮在页面底部时可能暂时遮住输入框或页面内容，这是页面级浮层的预期行为。
- 如果当前外壳没有 `shell.overlay` 插槽，会回退到固定状态胶囊（按位置设置显示在顶部或底部）。
- 旧的顶部状态 DOM 只在没有 `shell.overlay` 的环境中作为兜底；有 overlay 时由 overlay 统一呈现。

## 本地模型

- 本地引擎支持四个内置模型：X-ASR-zh-en（默认）、SenseVoice Small、FunASR-Nano CTC、Paraformer-zh，以及一个自定义模型入口。设置页可以切换模型并单独查看状态、下载、继续或取消。
- 内置模型分别从 pinned 的 Hugging Face 仓库下载到 `$DSH_HOME/voice/x-asr`、`voice/sensevoice`、`voice/funasr-nano`、`voice/paraformer`，支持镜像、断点续传、精确大小与 SHA-256 校验。
- 自定义模型按类型（`sense_voice` / `paraformer` / `transducer`）要求固定文件名，直接按用户提供的 HTTP(S) 链接下载到 `$DSH_HOME/voice/custom/<类型>-<hash>`；不校验哈希，UI 明确提示只使用可信来源。
- 主机的 `resolveModel(id, customSpec)` 把选择解析成描述符；识别器配置按类型使用 `senseVoice`、`paraformer` 或 `transducer`，只保留一个已加载模型，切换时替换。下载状态按模型 id 和 cacheKey 隔离。
- `local-status` 同时报告 `sherpa-onnx-node` 运行库是否可解析，设置页会显示；运行库缺失时自动引擎回退浏览器，显式本地引擎立即报错。
- 开始本地录音时客户端在后台请求 `local-warm` 预热当前模型，模型加载与说话过程重叠，松开空格后通常只需解码时间。录音会捕获当时的模型选择，避免中途切换导致预览/终稿错用模型。
- 同一测试音频的对比（sherpa-onnx-node 2.0.4，4 线程，本机 Ryzen 5 6600H）：

  | 模型 | 输出 | RTF |
  | --- | --- | --- |
  | SenseVoice int8 | `昨天是monday，today is礼拜2the day after tomorrow是星期三。` | 0.029 |
  | X-ASR-zh-en int8 | `昨天是 Monday, today is 礼拜二， the day after tomorrow 是星期三。` | 0.023 |

- 语言支持取决于模型：X-ASR 只做中文/English；SenseVoice 与 FunASR-Nano 支持多语言；Paraformer 以中文为主。设置页会显示每个模型的来源链接，自定义模型则按用户填写的文件链接加载。

## 模型选型记录

- 2026-11 的一组真实听写横向测试把 Qwen3-ASR-0.6B、Fun-ASR-Nano、SenseVoice、Paraformer 等放到同一个中文为主、夹杂英文术语的评测上：SenseVoice int8 字错率约 5.03%，Fun-ASR-Nano CTC 约 4.57%，Qwen3-ASR-0.6B 在 CPU 上慢 5 倍以上、内存约翻倍，收益有限。
- 另一组 1.77 小时真实录音（2026-10）里，Qwen3-ASR-0.6B CPU 约 0.23× realtime，CER 并不优于 SenseVoice；X-ASR-zh-en 与 SenseVoice 相当，但整体 CER 更好、标点和大小写更完整。
- 本插件因此把 X-ASR-zh-en int8 作为默认（体积比 SenseVoice int8 小，速度相当或更快，中文/英文混说的标点、大小写明显更好），同时把 SenseVoice、FunASR-Nano、Paraformer 暴露为可切换选项，避免把选择锁死在一个模型上。

参考：

- <https://github.com/Gilgamesh-J/X-ASR>
- <https://k2-fsa.github.io/sherpa/onnx/x-asr/index.html>
- <https://github.com/henjicc/say-it/blob/main/docs/experience/本地语音识别模型横向实测与取舍.md>
- <https://github.com/suyiiyii/alldayrec/blob/main/docs/asr-benchmark.md>

## 保留的能力

沿用原 dsh-voice-scribe 的服务端与客户端能力：浏览器 Web Speech、OpenAI 兼容云端 ASR 服务链、热词替换表、LLM 润色、麦克风设备选择、录音电平、实时预览（本地引擎）、失败时保留恢复稿。仓库与包名已改为 `dsh-space-talk`；为兼容既有安装，内部 API 前缀仍为 `/voice-to-text`，插件行 id 仍为 `voice-to-text`，浏览器存储键与宿主设置文件仍沿用 `voice-to-text`。

## 已知限制

- 本插件注册自己的麦克风按钮和设置页；若同时启用原 `dsh-voice-scribe`，输入框会出现两个麦克风按钮。只需其中一个时，可在 Plugins 中禁用另一个。
- 空格热键占用输入框内的裸空格：长按触发语音时不会同时插入空格，短按才插入一个。
- X-ASR 只支持中/英；SenseVoice 与 FunASR-Nano 支持多语言，Paraformer 以中文为主。禁用语言不在所选模型范围内时，请切换到其他模型、浏览器或云端。
- 输入框内的引用芯片在整段覆盖写入时仍可能被展开（沿用原插件的 `setDraft` 写入方式）；短按空格的插入路径使用 `insertText`，不会展开芯片。
- 录音条与顶部/底部切换在本机代码层完成，真实浏览器中的视觉和点击行为尚未人工验证（当前环境没有浏览器控制）。
