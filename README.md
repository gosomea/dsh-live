# dsh-live

**DeepSeek Harness 的 PC 端全双工 Live 语音模式**：像 Codex live 一样，把免提语音接在**当前这条 DSH Session** 上。语音只是入口，思考、工具、Skills、上下文和记录都留在同一条会话里。

- 本地识别优先使用 **Qwen3-ASR 1.7B（GPU）**，官方 Voice Input 的 SenseVoice 作为自动兜底。
- 朗读支持 **官方 DeepSeek TTS** 与 **免费本机系统朗读** 两种模式，在 Live 面板里随时切换，立即生效。
- 朗读期间麦克风保持收音；**EchoGuard** 用本页播放 PCM 作参考信号做延迟锁定、NLMS 回声消除和双讲判定，只让真人说话触发打断。

![DSH Live 语音工作台](docs/screenshots/dsh-live-speaking.png)

![朗读设置：官方 TTS 与免费系统朗读](docs/screenshots/dsh-live-settings.png)

![免费系统朗读模式](docs/screenshots/dsh-live-free-tts.png)

## 功能

- **Live 入口在输入框右下角**：位于模型选择器与发送键之间，和 Codex 的语音入口同排对齐；`Ctrl+Shift+L` 可在任意位置开关。
- **工作台直接停靠在 DSH 右侧栏**：点击 Live 会自动在原生右侧 Sidebar 打开 `DSH Live` 标签并展开右栏，会话区让出空间，不再用悬浮弹窗遮挡对话。右栏可以正常折叠、拖动宽度、切标签或全屏；折叠后 Live 继续运行，点输入框状态条上的「打开右侧 Live 面板」即可重新展开。
- **全双工开口即打断（EchoGuard）**：
  - 播放时麦克风不会静音，仍持续采集 16 kHz 单声道音频；
  - 把当前页实际播放的 TTS PCM 通知给 EchoGuard，锁定扬声器→麦克风延迟后做 NLMS 自适应消除；
  - 对消回声后的残差同时检查能量地板、参考相关性、回声消除量与连续帧，只有持续、非回声的真人语音才会触发打断；
  - 真人开口后立即停播、清空 Host TTS 队列，并把包含起音在内的缓冲作为同一轮用户话语继续转写。
- **本地 Qwen3-ASR 1.7B 优先**：`dsh-live` 向 DSH 的 `speechToText` 注册 `qwen3-asr` provider（长驻 Python sidecar，模型在 RTX 5070 上常驻显存）。实测 4 秒左右的中文问题识别约 **0.3 秒**。
- **自动兜底**：`speechToText` 配置为 `autoOrder: [qwen3-asr, sensevoice-local]` 时，Qwen 未安装或未就绪会自动使用本机 SenseVoice；单次 Qwen 识别失败时浏览器端也会回退到 `sensevoice-local`。
- **同一个 Session 回答问题**：转写直接送进当前会话（运行中用 `steer`，空闲用 `queue`，失败回退到输入框 + 发送），不会另起第二套模型调用。OpenCode Go / Zen、DeepSeek 账号等模型路由由 DSH 决定。
- **朗读方式可配置（不强制走官方 TTS）**：
  - **官方 DeepSeek TTS**：复用 DSH `textToSpeech`，`stella` 女声 / `tide` 男声，质量自然，按提交字符计费；
  - **系统朗读（免费）**：使用浏览器 `speechSynthesis` 识别的本机中文声音（Windows 常见为 Microsoft Huihui / Kangkang / Yaoyao，全部 `localService: true`），可选择音色；
  - 切到系统朗读后，Host **不会调用官方 TTS 合成**，云端不会收到朗读请求，也不会为其计费；
  - 选择保存在 `localStorage`，切换立即停掉当前播放并作用于后续句子。
- **语音工作台 UI**：
  - 作为 DSH 原生右侧栏标签页铺满整列（约 360–650px 自适应），以动画头像“小澜”为视觉中心：眼睛、腮红、嘴部和环形律动随 `starting / listening / recognizing / thinking / speaking / muted` 状态变化；
  - 显示实时识别引擎、当前朗读引擎、音色、计时、全双工回声护栏状态、你和助手的字幕；
  - 未开始时显示待机工作台（开始按钮、ASR/TTS/全双工概览、快捷键提示）；结束 Live 后保留该标签，方便再次开始；
  - 右上角齿轮/朗读引擎胶囊打开设置抽屉：两张大卡片切换官方/免费，官方可选 Stella/Tide，系统朗读可选本机中文声音；
  - 输入框内保留全宽状态条（语音球、音量波形、状态、静音、打断、结束）；
  - 支持浅色/深色主题、容器窄屏降级和 `prefers-reduced-motion`。
- **失败可降级**：未启用 Read Aloud / 官方 TTS 不可用时，自动回退到系统朗读，并在界面显示当前走的是兜底路径；语音输入不可用时给出明确提示。
- **干净的退出与恢复**：结束 Live、关闭页面/刷新、切换会话时都会释放麦克风、播放队列、SSE 和 Host 占用；断线重连后自动重新占用。

## 环境要求

- DeepSeek Harness **0.3.x**，Web profile（在 `0.3.0-rc.4`、Windows、Edge/Chromium 上实测）。
- 官方 **Voice Input Bundle** 已启用（`@deepseek-ai/dsh-experimental-voice-input-bundle`）。
- **Qwen3-ASR 本地环境（推荐）**：NVIDIA GPU（12 GB 显存实测：RTX 5070）、Python 3.12、约 4 GB 模型 + CUDA PyTorch 环境。没有安装时不会报错，Voice Input 继续使用 SenseVoice。
- 官方 **Read Aloud Bundle**（`@deepseek-ai/dsh-read-aloud-bundle`）**仅在使用官方 DeepSeek TTS 时需要**；只用系统朗读可以不装。
- 麦克风需要在安全上下文：`http://localhost` / `http://127.0.0.1` 或 HTTPS。

## 安装

### 1. 启用官方朗读/TTS（可选，需要官方 TTS 时再装）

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
`dsh-live` 占用输入框的 `conversation.input.activity` 槽位（优先级 `-20`），原本的独立麦克风按钮会变成 Live 控件；官方语音转写服务仍在背后工作。

### 3. 安装 Qwen3-ASR（推荐）

在插件仓库目录执行（或直接用 `npm run setup:qwen3-asr`）：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup-qwen3-asr.ps1
```

脚本会：

1. 在 `%DSH_HOME%\qwen3-asr\venv` 建独立 Python 3.12 虚拟环境；
2. 安装 `torch==2.14.1+cu130`（CUDA 13 wheel）和 `qwen-asr==0.0.6`（`transformers==4.57.6` 等依赖）；
3. 下载 `Qwen/Qwen3-ASR-1.7B` 到 `%DSH_HOME%\qwen3-asr\Qwen3-ASR-1.7B`（约 4 GB，可断点续传）；
4. 验证 CUDA 可用。

可选参数：`-Model Qwen3-ASR-0.6B`、`-HfEndpoint https://hf-mirror.com`、`-SkipDeps`、`-SkipModelDownload`、`-Force`。

接着在 profile 的 `cordis.patch.yml` 中让 Voice Input 优先选择 Qwen3-ASR：

```yaml
- id: speech-to-text
  name: "@deepseek-ai/dsh-experimental-speech-to-text"
  config:
    defaultProvider: auto
    autoOrder: [qwen3-asr, sensevoice-local]
```

重启 DSH Web Host 后，`dsh-live` 会自动发现 `%DSH_HOME%\qwen3-asr` 下的 venv 与模型并注册 `qwen3-asr` provider。可通过环境变量覆盖：

- `DSH_QWEN3_ASR_PYTHON`、`DSH_QWEN3_ASR_MODEL`、`DSH_QWEN3_ASR_DEVICE`（默认 `cuda:0`）、`DSH_QWEN3_ASR_DTYPE`（默认 `bfloat16`）；
- `DSH_QWEN3_ASR_DISABLED=1` 临时禁用 Qwen；
- 插件配置 `qwen3Asr.warmOnLoad: false` 可关闭启动即预热。

### 4. 只用 SenseVoice

把 profile patch 改为：

```yaml
- id: speech-to-text
  name: "@deepseek-ai/dsh-experimental-speech-to-text"
  config:
    defaultProvider: sensevoice-local
```

或保留 `autoOrder: [qwen3-asr, sensevoice-local]`：Qwen 不可用时自动选择 SenseVoice。

## 使用

1. 在任意对话的输入框右下角点击 **Live**（或按 `Ctrl+Shift+L`）。
2. 第一次使用允许浏览器访问麦克风；右侧栏会自动展开 `DSH Live` 工作台，直接说话即可。
3. 说完稍停约 1 秒，插件自动识别并把文字发进当前会话；回答按句朗读，同时显示在对话区与面板字幕里。
4. 回答时**直接开口**即可打断朗读；EchoGuard 不会把 AI 自己的声音当成人声。也可以点面板里的「打断」。
5. 点右上角**齿轮**或朗读引擎胶囊打开「朗读设置」：
   - 选 **官方 DeepSeek TTS**：可切换 `女声 · Stella` / `男声 · Tide`，会按字符计费；
   - 选 **系统朗读**：选择本机中文声音（如 Huihui / Kangkang / Yaoyao），完全免费，Host 不再请求官方 TTS。
6. 点面板或状态条里的**结束 Live**，或按 `Esc`（焦点不在输入框时）退出；结束后右侧栏停留在 Live 待机页，可随时再次开始，也可以关闭该标签。

| 状态 | 含义 |
| --- | --- |
| 我在听 | 正在采集，静音 1 秒后自动切句 |
| 正在识别 | 已收句，正在调用 Qwen3-ASR / SenseVoice |
| 正在思考 | 已发送到当前 DSH Session，等待模型/工具 |
| 正在回答 | 正在播放 TTS；可开口或点「打断」 |
| 已静音 | 麦克风暂停采集，播放继续 |

**不朗读的内容**：代码块、表格、长公式会被移除；短公式会转成口语（例如 `x^2+3x-4=0` → “x 的平方加 3x 减 4 等于 0”）。完整推导和代码仍保留在会话文字里。

## 隐私与计费

- 麦克风采集、VAD、回声护栏和播放都在浏览器本地；收句后的 16 kHz 单声道 WAV 交给 DSH Voice Input 当前选中的 provider。
- 选中 `qwen3-asr` 时，音频只进入本机 Python sidecar，在 GPU 上识别；`sensevoice-local` 同样在本机识别。
- 转写文本作为普通用户消息进入当前 DSH Session，模型路由（包括 OpenCode Go / Zen）与平时打字完全一致。
- **官方 TTS 模式**：朗读句子会发送给 `textToSpeech` 当前 provider（`deepseek-tts` 为 DeepSeek 云端，按提交字符计费）；被打断时已提交的句子仍可能计费。
- **系统朗读模式**：朗读只发生在浏览器/操作系统本机，Host 不调用 `textToSpeech.synthesize`，不会产生官方 TTS 费用。
- 插件不把音频、转写或密钥写入磁盘或日志；`/dsh-live/health` 只包含 provider、模式状态和匿名计数。

## 架构

```text
浏览器 (Client)
  麦克风 16 kHz ──▶ EchoGuard（NLMS + 延迟锁定 + 双讲判定）──▶ VAD 切句 ──▶ WAV 16k mono
                                      ▲
  PcmPlayer 播放 PCM ─── 参考时间线 ──┘
        │  DSH 官方 speech Remote (auto → qwen3-asr → sensevoice-local)
        ▼
  DSH Voice Input ──▶ qwen3-asr provider (Host) ── Python sidecar (CUDA)
        │
        ▼
  当前 DSH Session ── prompt(queue/steer) ──▶ 当前模型（OpenCode Go / …）
        │
        │ Host 无损 tap llm/stream → 分句 → speech-text 清洗
        ▼
  ┌─ 官方 TTS 模式：textToSpeech → 24 kHz PCM → SSE → PcmPlayer（连续 AudioWorklet）
  └─ 系统朗读模式：Host 只发字幕 → 浏览器 speechSynthesis 本机声音（不计费）
        ▲
        └── 真人双讲 / 按钮 / 静音 ──▶ POST /dsh-live/interrupt ──▶ 停播 + 清空 TTS epoch
```

- `src/index.ts`：Host 插件；注册认证的 `/dsh-live/*` 路由与 SSE，tap `llm/stream`、`agent/turn-stopping`、`agent/error`，向 `speechToText` 注册 Qwen3-ASR。
- `src/host/live-hub.ts`：单个 Live 会话的占用、epoch 打断、官方/系统 TTS 模式、句子 TTS 队列、音色切换与 100 ms 对齐 PCM 帧。
- `src/host/qwen3-asr.ts` + `python/qwen3_asr_sidecar.py`：`qwen3-asr` provider 与长驻 Python worker。
- `src/host/speech-stream.ts` / `speech-text.ts`：流式 Markdown 分句和口播清洗/公式口语化。
- `src/client/aec.ts` / `echo-guard.ts`：延迟估计、NLMS 自适应回声消除、回声地板与双讲判定（附 `NOTICE.md` 署名）。
- `src/client/pcm-player.ts`：24 kHz 连续 AudioWorklet 播放，同时把参考 PCM 与墙钟时间送给 EchoGuard。
- `src/client/audio-capture.ts`：16 kHz 采音、回声处理、自适应噪声门、VAD 与打断确认。
- `src/client/runtime.ts`：浏览器状态机、Voice Input、Session prompt、SSE 事件、TTS 模式/音色设置和系统朗读队列。
- `src/client/LivePanel.tsx` + `styles.ts`：右侧栏语音工作台（动画头像、字幕、设置抽屉、待机页）以及旧版宿主可用的悬浮回退布局。
- `src/client/LiveControl.tsx`：输入框右下角的 Live 入口、全宽状态条与「打开右侧面板」按钮。
- `src/client.tsx`：通过 DSH 官方 `sidebarRightTabs.register` / `sidebar.right.pane.tab` 注册 `DSH Live` 标签类型、正文与标题，并在 `start()` 时自动打开。

## 已验证范围

2026-12-29 / 30 在本机完成：

- **30 个单元测试**全部通过：分句、公式口语化、WAV、音频帧重对齐、打断 epoch、订阅释放、音色切换、官方/系统 TTS 模式、Qwen provider 与 JSON-line 协议、NLMS/延迟估计/纯回声/双讲判定、因果延迟锁定与长间隔重训练；`npm run check`、`npm run build` 通过。
- **Qwen3-ASR 1.7B sidecar 实测（RTX 5070，CUDA 13，bfloat16）**：模型加载 23 秒；3.93 秒问题识别 **277 ms**，4.43 秒问题 **386 ms**；两段合成中文问题均逐字正确。
- **全双工回灌台架（Playwright + 假麦克风 + 页面级真实 TTS 环回）**：把页面实际推入 `AudioWorklet` 的 TTS PCM 以 110 ms 延迟、0.62 增益、17 ms 反射混回麦克风，再加入合成中文人声：
- **纯回声**：最近一轮完整播放 90 帧，`interrupts` 增量 **0**，无额外用户消息；
- **朗读中真人插话**：2 秒处混入真人问题，朗读中被正确打断 **1 次**，随后识别「我想先问，第一步应该怎么做？」并完成下一轮回答，第二答无自打断；
- **连续两轮**：第一答完成后继续追问「那第二步呢？」，长间隔后再次开播会重新收敛回声消除并抑制开场误判，实测 `interrupts` 增量 **0**；
  - **免费系统朗读**：Host `ttsMode=system`，`audioFrames` 增量 **0**，仅调用浏览器 `speechSynthesis` 一次并正常结束，识别→回答→回到聆听全链路通过。
- **朗读设置**：官方 ↔ 系统即时切换，Host 模式同步，`localStorage` 持久化，刷新页面后保持；本机识别到 Huihui / Kangkang / Yaoyao 三个离线中文声音。
- **右侧栏界面**：真实 DSH Web 页面验证 `dsh-live-hud` 位于 `[data-sidebar-right-panel]` 内、`data-mode="sidebar"`；列宽 648px 与强制 360px 两种宽度下无横向溢出；折叠右栏后 Live 保持 active，状态条面板按钮可重新展开；浅色/深色主题、设置抽屉、待机页与结束后的底部控制均正常。
- **隔离 DSH `0.3.0-rc.4` Host**：复用日常 profile 的 OpenCode Go / DeepSeek V4.1 Flash 路由，`qwen3-asr` 被 `autoOrder` 选中，HUD 显示 `Qwen3-ASR 1.7B`；`dsh-live` 通过 `link:` 安装。

**未覆盖 / 已知限制**：

- 还没有用真人对着物理麦克风和真实房间扬声器验收；不同 Windows 音频驱动、蓝牙延迟、外放音量会改变回声路径。当前 EchoGuard 在每轮开场会用约 0.9 秒参考音频锁定并收敛，延迟锁定会取偏早峰值以保留因果余量；仍建议外放音量适中，若环境特别吵可戴耳机或点「打断」。
- 浏览器系统朗读依赖操作系统语音和浏览器的 `speechSynthesis` 实现；无中文系统声音时会退回浏览器默认声音。
- Qwen3-ASR 是整段离线识别（VAD 收句后调用），没有流式逐字稿；首次加载模型约 10–26 秒。
- Qwen sidecar 常驻约 4 GB 显存；可用 `qwen3Asr.warmOnLoad: false` 或 `DSH_QWEN3_ASR_DISABLED=1` 关闭/延迟加载。
- 只验证了 PC 桌面 Edge/Chromium（Windows）；移动端 Safari 的后台麦克风限制未处理。

## 开发

需要 Node `24.22.3` 或更新的受支持版本。

```sh
npm install
npm run verify   # check + test + build
```

构建产物 `lib/index.js`（Host ESM）与 `lib/client.js`（DSH 浏览器 classic bundle）随仓库提交，安装 GitHub 版本时不需要现场构建。Python 依赖由独立脚本安装到 `%DSH_HOME%\qwen3-asr`。

## License

[MIT](LICENSE)。回声消除部分的上游署名见 [NOTICE.md](NOTICE.md)。
