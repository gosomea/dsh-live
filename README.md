# dsh-live

**DeepSeek Harness 的 PC 端 Live 语音模式**：像 Codex live 一样，把免提语音接在**当前这条 DSH Session** 上。语音只是入口，思考、工具、Skills、上下文和记录都留在同一条会话里。

本地识别优先使用 **Qwen3-ASR 1.7B（GPU）**，官方 Voice Input 的 SenseVoice 作为自动兜底；朗读通过官方 Read Aloud 的 DeepSeek TTS 流式播报。

![DSH Live 正在回答](docs/screenshots/dsh-live-speaking.png)

![输入框右下角的 Live 入口](docs/screenshots/dsh-live-idle.png)

## 功能

- **Live 入口在输入框右下角**：位于模型选择器与发送键之间，和 Codex 的语音入口同排对齐。点击进入持续聆听；再点一次或按 `Ctrl+Shift+L` 退出。
- **连续聆听、自动断句**：浏览器采集麦克风，1 秒静音自动收句；小于 0.32 秒的噪声和误触会被丢弃。
- **本地 Qwen3-ASR 1.7B 优先**：`dsh-live` 向 DSH 的 `speechToText` 注册 `qwen3-asr` provider（长驻 Python sidecar，模型在 RTX 5070 上常驻显存）。实测 4 秒左右的中文问题识别约 **0.3 秒**。HUD 顶部会显示当前识别引擎（如 `Qwen3-ASR 1.7B`）。
- **自动兜底**：`speech-to-text` 配置为 `autoOrder: [qwen3-asr, sensevoice-local]` 时，Qwen 未安装或未就绪会自动使用本机 SenseVoice；单次 Qwen 识别失败时浏览器端也会回退到 `sensevoice-local`。
- **同一个 Session 回答问题**：转写直接送进当前会话（运行中用 `steer`，空闲用 `queue`，失败回退到输入框 + 发送），不会另起第二套模型调用。OpenCode Go / Zen、DeepSeek 账号等模型路由由 DSH 自己决定。
- **按句流式朗读**：Host 无损观察当前会话的 `llm/stream`，把回答切成句子，通过官方 `textToSpeech`（DeepSeek TTS）逐句合成，经同源 SSE 把 24 kHz PCM 流式送到浏览器无缝播放。
- **朗读音色可切换**：HUD 右上角的 `女声 · Stella` / `男声 · Tide` 胶囊是按钮，点击即可切换并保存为官方 Read Aloud 音色（通过官方 `textToSpeech.configure`）。
- **开口即打断**：朗读期间检测到用户起音，立即停播、清空队列、中止当前 TTS 流，并让当前回合剩余句子不再发声；随后说的内容作为新一轮问题提交。
- **会呼吸的 Live 界面**：
  - 输入框内全宽状态条：渐变语音球、按音量律动的波形、状态、计时、静音、打断、结束；
  - 输入框上方悬浮 HUD：**32 条放射状语音律动条**围绕渐变语音球，随状态旋转/呼吸/扩散光环；顶部有流动极光描边；标题带思考省略点；ASR 引擎胶囊、音色切换胶囊、你/助手字幕、静音/打断/结束按钮；
  - 状态：`正在唤醒 → 我在听 → 正在识别 → 正在思考 → 正在回答 → 我在听`；带进入动效、逐条字幕淡入、扫描高光，并尊重 `prefers-reduced-motion`；
  - 输入框与 HUD 均适配明暗主题（优先使用 DSH 的 `--dsw-*` 设计变量）。
- **失败可降级**：没有启用 Read Aloud / DeepSeek TTS 时，自动回退到浏览器 `speechSynthesis` 的中文系统语音；语音输入未启用时在 HUD 中给出明确提示。
- **干净的退出与恢复**：结束 Live、关闭页面/刷新、切换会话时都会释放麦克风、播放队列、SSE 和 Host 占用；断线重连后自动重新占用；Host 没有订阅者时会自动释放 Live 会话。

## 环境要求

- DeepSeek Harness **0.3.x**，Web profile（在 `0.3.0-rc.4`、Windows、Edge/Chromium 上实测）。
- 官方 **Voice Input Bundle** 已启用（`@deepseek-ai/dsh-experimental-voice-input-bundle`）。
- 官方 **Read Aloud Bundle**（`@deepseek-ai/dsh-read-aloud-bundle`），用于 DeepSeek TTS。缺失时 `dsh-live` 仍可用，但会回退到系统朗读。
- **Qwen3-ASR 本地环境（推荐）**：NVIDIA GPU（12GB 显存实测：RTX 5070）、Python 3.12、约 4GB 模型 + CUDA PyTorch 环境。没有安装时不会报错，Voice Input 继续使用 SenseVoice。
- 麦克风需要在安全上下文：`http://localhost` / `http://127.0.0.1` 或 HTTPS。

## 安装

### 1. 启用官方朗读/TTS

```sh
# 版本号请与你的 DSH 版本一致
dsh plugin --profile web add @deepseek-ai/dsh-read-aloud-bundle@0.3.0-rc.4
```

### 2. 安装 dsh-live

```sh
dsh plugin --profile web add github:gosomea/dsh-live
```

或从本地源码链接：

```sh
dsh plugin --profile web add link:<path-to>/dsh-live
```

安装或更新后重启 DSH Web profile，并**刷新浏览器页面**。  
`dsh-live` 会占用输入框的 `conversation.input.activity` 槽位（优先级 `-20`），原本的独立麦克风按钮会变成 Live 控件；官方语音转写服务仍在背后工作，Voice Input 插件页里的模型准备和设置不受影响。

### 3. 安装 Qwen3-ASR（推荐）

在插件仓库目录执行（或直接用 `npm run setup:qwen3-asr`）：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup-qwen3-asr.ps1
```

脚本会：

1. 在 `%DSH_HOME%\qwen3-asr\venv` 建独立 Python 3.12 虚拟环境；
2. 安装 `torch==2.14.1+cu130`（CUDA 13 wheel）和 `qwen-asr==0.0.6`（`transformers==4.57.6` 等依赖）；
3. 下载 `Qwen/Qwen3-ASR-1.7B` 到 `%DSH_HOME%\qwen3-asr\Qwen3-ASR-1.7B`（约 4GB，可断点续传）；
4. 验证 CUDA 可用。

可选参数：`-Model Qwen3-ASR-0.6B`（更省显存）、`-HfEndpoint https://hf-mirror.com`（国内镜像）、`-SkipDeps`、`-SkipModelDownload`、`-Force`。

接着在 profile 的 `cordis.patch.yml` 中让 Voice Input 优先选择 Qwen3-ASR：

```yaml
- id: speech-to-text
  name: "@deepseek-ai/dsh-experimental-speech-to-text"
  config:
    defaultProvider: auto
    autoOrder: [qwen3-asr, sensevoice-local]
```

重启 DSH Web Host 后，`dsh-live` 会自动发现 `%DSH_HOME%\qwen3-asr` 下的 venv 与模型并注册 `qwen3-asr` provider，同时在后台预热模型（RTX 5070 上首次约 10–26 秒）。`GET /dsh-live/health` 的 `qwen3Asr.state` 会从 `loading` 变为 `ready`。可以通过环境变量覆盖：

- `DSH_QWEN3_ASR_PYTHON`、`DSH_QWEN3_ASR_MODEL`、`DSH_QWEN3_ASR_DEVICE`（默认 `cuda:0`）、`DSH_QWEN3_ASR_DTYPE`（默认 `bfloat16`）；
- `DSH_QWEN3_ASR_DISABLED=1` 临时禁用 Qwen；
- 插件配置 `qwen3Asr.warmOnLoad: false` 可关闭启动即预热（改成首次使用 Live 时再加载）。

**手动安装（不使用脚本）**：

```powershell
python -m venv "$env:USERPROFILE\.dsh\qwen3-asr\venv"
& "$env:USERPROFILE\.dsh\qwen3-asr\venv\Scripts\python.exe" -m pip install torch==2.14.1+cu130 --index-url https://download.pytorch.org/whl/cu130
& "$env:USERPROFILE\.dsh\qwen3-asr\venv\Scripts\python.exe" -m pip install qwen-asr==0.0.6
```

再用 `huggingface_hub` 的 `snapshot_download` 下载 `Qwen/Qwen3-ASR-1.7B` 到 `%DSH_HOME%\qwen3-asr\Qwen3-ASR-1.7B` 即可。  
如果只装 `Qwen3-ASR-0.6B`，放在 `%DSH_HOME%\qwen3-asr\Qwen3-ASR-0.6B`，插件会自动识别。

### 4. 只使用 SenseVoice（不安装 Qwen）

把 profile patch 改为：

```yaml
- id: speech-to-text
  name: "@deepseek-ai/dsh-experimental-speech-to-text"
  config:
    defaultProvider: sensevoice-local
```

或保留 `autoOrder: [qwen3-asr, sensevoice-local]`：Qwen 不可用时 Voice Input 自动选择 SenseVoice。

## 使用

1. 在任意对话的输入框右下角点击 **Live**。
2. 第一次使用允许浏览器访问麦克风；HUD 出现后直接说话。
3. 说完稍停约 1 秒，插件自动识别并把文字发进当前会话；回答会按句朗读，同时出现在对话区与 HUD 字幕里。
4. 回答时**直接开口**即可打断朗读；也可以点「打断」。
5. HUD 顶部会显示当前识别引擎；点击 `女声 · Stella` / `男声 · Tide` 可切换朗读音色。
6. 点击 HUD 或状态条里的**结束 Live**，或按 `Esc`（焦点不在输入框时）退出；`Ctrl+Shift+L` 可在任意位置开关 Live。

| 状态 | 含义 |
| --- | --- |
| 我在听 | 正在采集，静音 1 秒后自动切句 |
| 正在识别 | 已收句，正在调用 Qwen3-ASR / SenseVoice |
| 正在思考 | 已发送到当前 DSH Session，等待模型/工具 |
| 正在回答 | 正在播放 TTS；可开口或点「打断」 |
| 已静音 | 麦克风暂停采集，播放继续 |

**不朗读的内容**：代码块、表格、长公式会被移除；短公式会转成口语（例如 `x^2+3x-4=0` → “x 的平方加 3x 减 4 等于 0”）。完整推导和代码仍保留在会话文字里。

## 隐私与计费

- 麦克风采集、VAD 和播放都在浏览器本地；收句后的 16 kHz 单声道 WAV 交给 DSH Voice Input 当前选中的 provider。
- 选中 `qwen3-asr` 时，音频只进入本机 Python sidecar，在 GPU 上识别；`sensevoice-local` 同样在本机识别；只有显式选择云 provider 时才会上传音频。
- 转写文本作为普通用户消息进入当前 DSH Session，后续模型路由（包括 OpenCode Go / Zen）与平时打字完全一致。
- 朗读句子会发送给 `textToSpeech` 当前配置的 provider（`deepseek-tts` 为 DeepSeek 云端，按提交字符计费）。被打断时已提交给云端的句子仍可能计费；插件会立即中止尚未提交的剩余句子。
- 插件不把音频、转写或密钥写入磁盘或日志；`/dsh-live/health` 只包含 provider、状态和匿名计数。

## 架构

```text
浏览器 (Client)
  麦克风 → VAD 切句 → WAV 16k mono
        │  DSH 官方 speech Remote (auto → qwen3-asr → sensevoice-local)
        ▼
  DSH Voice Input ──▶ qwen3-asr provider (Host)
        │                 └─ Python sidecar (CUDA, Qwen3-ASR 1.7B, 长驻)
        ▼
  当前 DSH Session ── prompt(queue/steer) ──▶ 当前模型（OpenCode Go / DeepSeek / …）
        │
        │ Host 无损 tap llm/stream → 分句 → speech-text 清洗
        ▼
  textToSpeech (DeepSeek TTS) ── PCM 24k ──▶ SSE ──▶ Web Audio 无缝播放
        ▲                                            │
        └──────────── POST /dsh-live/interrupt ◀── 开口打断 / 按钮 / 静音
```

- `src/index.ts`：Host 插件。注册认证的 `/dsh-live/*` 路由与 SSE，tap `llm/stream`、`agent/turn-stopping`、`agent/error`；向 `speechToText` 注册 Qwen3-ASR provider。
- `src/host/qwen3-asr.ts`：`qwen3-asr` provider、Python sidecar 进程管理与 JSON-line 协议；只在 venv/模型存在时注册。
- `python/qwen3_asr_sidecar.py`：长驻 Qwen3-ASR worker（加载一次，处理多个 WAV；stdout 仅承载协议）。
- `src/host/speech-stream.ts`：流式 Markdown → 口播句子切分（代码块/表格跳过）。
- `src/host/speech-text.ts`：去掉不应朗读的 Markdown，短公式口语化。
- `src/host/live-hub.ts`：单个 Live 会话的占用、epoch 打断、句子 TTS 队列、音色切换与 SSE 音频帧（24 kHz、16-bit、mono、100 ms/帧）。
- `src/client/runtime.ts`：浏览器状态机、Voice Input 调用与回退、Session prompt、SSE 事件、系统朗读回退。
- `src/client/audio-capture.ts`：采音、自适应噪声门、VAD、16 kHz 重采样。
- `src/client/pcm-player.ts`：流式 PCM 调度播放与输出电平。
- `src/client/LiveControl.tsx` + `styles.ts`：输入框右下角 Live 控件、全宽状态条、放射语音球与悬浮 HUD。
- `scripts/setup-qwen3-asr.ps1`：本机 Qwen3-ASR 环境安装脚本。

## 已验证范围

2026-12-28 / 29 在本机完成：

- 20 个单元测试（分句、公式口语化、WAV、音频帧、打断 epoch、订阅释放、音色切换、Qwen provider 解析与 JSON-line 协议）全部通过；`npm run check`、`npm run build` 通过。
- **Qwen3-ASR 1.7B sidecar 实测（RTX 5070，CUDA 13，bfloat16）**：模型加载 23 秒；3.93 秒问题识别 **277 ms**，4.43 秒问题 **386 ms**；两段合成中文问题均逐字正确（包括 SenseVoice 曾听错的“请**只**回答数字”）。
- **隔离 DSH `0.3.0-rc.4` Host**：`qwen3-asr` 被 `autoOrder` 选中，HUD 显示 `Qwen3-ASR 1.7B`；“正在识别 → 正在思考”约 **335 ms**；完整回答经 DeepSeek TTS 播放 146 个音频帧，无控制台错误。
- **兜底验证**：在隔离 Host 设置 `DSH_QWEN3_ASR_DISABLED=1` 后，Voice Input 自动选择 `SenseVoice 本地`（HUD 同步显示），整条语音对话仍完成（识别→思考约 1.79 秒，播放 114 个音频帧，无错误）。
- **日常 `web` profile**：Qwen3-ASR 预热约 11 秒，识别耗时 **311 ms**，“识别 → 思考” **332 ms**；完整回答播放 212 个音频帧，无控制台错误；`女声 · Stella` 与 `男声 · Tide` 可点击切换；结束后 `activeSessionId` 归零。
- 验证了连续两问、开口插话打断、静音/恢复、结束 Live、刷新页面后 Host 自动释放占用；GitHub 安装方式在全新 profile 中验证成功。
- `dsh-live` 工程从 `C:\study\forever-skills\projects\agent-research\deepseek-harness-plugins\dsh-live` 以 `link:` 安装到日常 `web` profile。

**未覆盖 / 已知限制**：

- 还没有用真人对着物理麦克风验收；回声消除、外放泄漏、远场、口音与真实数学术语识别仍需要在她的实际设备上试。建议先用耳机。
- Qwen3-ASR 是整段离线识别（VAD 收句后调用），没有流式逐字稿；首次加载模型约 10–26 秒（后台预热；若在预热完成前说话，该次识别会等模型就绪）。
- Qwen sidecar 会常驻约 4GB 显存（外加 Python 进程内存）；可用 `qwen3Asr.warmOnLoad: false` 或 `DSH_QWEN3_ASR_DISABLED=1` 关闭/延迟加载。
- README 里的可点击截图来自隔离环境（默认工作区，无个人内容）；日常环境验收使用的是新建测试会话。
- 只验证了 PC 桌面浏览器（Edge/Chromium，Windows）。移动端 Safari 的后台麦克风限制未处理。
- 输入框槽位 `conversation.input.activity` 的 `priority: -20` 与 DSH `0.3.0-rc.4` 对齐；如果其他插件也抢占该单槽位，Live 按钮可能被遮住。

## 开发

需要 Node `24.22.3` 或更新的受支持版本。

```sh
npm install
npm run verify   # check + test + build
```

构建产物 `lib/index.js`（Host ESM）与 `lib/client.js`（DSH 浏览器 classic bundle）随仓库提交，安装 GitHub 版本时不需要现场构建。Python 依赖由独立脚本安装到 `%DSH_HOME%\qwen3-asr`，不会污染系统 Python 或 ComfyUI 等环境。

## License

[MIT](LICENSE)

