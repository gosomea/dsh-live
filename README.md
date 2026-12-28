# dsh-live

**DeepSeek Harness 的 PC 端 Live 语音模式**：像 Codex live 一样，把免提语音接在**当前这条 DSH Session** 上。语音只是入口，思考、工具、Skills、上下文和记录都留在同一条会话里。

![DSH Live 正在回答](docs/screenshots/dsh-live-speaking.png)

![输入框右下角的 Live 入口](docs/screenshots/dsh-live-idle.png)

## 功能

- **Live 入口在输入框右下角**：位于模型选择器与发送键之间，和 Codex 的语音入口同排对齐。点击进入持续聆听；再点一次或按 `Ctrl+Shift+L` 退出。
- **连续聆听、自动断句**：浏览器采集麦克风，1 秒静音自动收句；小于 0.3 秒的噪声和误触会被丢弃。
- **复用官方本地识别**：录音通过 DSH 官方 Voice Input 的 `remote.speech` 转写，默认走 `sensevoice-local`（不依赖额外 ASR API Key）。
- **同一个 Session 回答问题**：转写直接送进当前会话（运行中用 `steer`，空闲用 `queue`，失败回退到输入框 + 发送），不会另起第二套模型调用。OpenCode Go / Zen、DeepSeek 账号等模型路由由 DSH 自己决定。
- **按句流式朗读**：Host 无损观察当前会话的 `llm/stream`，把回答切成句子，通过官方 `textToSpeech`（DeepSeek TTS `stella` / `tide`）逐句合成，经同源 SSE 把 24 kHz PCM 流式送到浏览器无缝播放。
- **开口即打断**：朗读期间检测到用户起音，立即停播、清空队列、中止当前 TTS 流，并让当前回合剩余句子不再发声；随后说的内容作为新一轮问题提交。
- **会说话的界面**：
  - 输入框内的全宽 Live 状态条：渐变语音球、随音量律动的波形、状态、计时、静音、打断、结束；
  - 输入框上方的悬浮 HUD：会随状态呼吸/旋转的渐变球、光环、双语状态、你/助手字幕、引擎标识、静音/打断/结束；
  - 状态：`正在连接 → 我在听 → 正在识别 → 正在思考 → 正在回答 → 我在听`；带进入动效、逐条字幕淡入、波形呼吸，并尊重 `prefers-reduced-motion`。
- **失败可降级**：没有启用 Read Aloud / DeepSeek TTS 时，自动回退到浏览器 `speechSynthesis` 的中文系统语音；语音输入未启用时在 HUD 中给出明确提示，不会静默吞掉。
- **干净的退出与恢复**：结束 Live、关闭页面/刷新、切换会话时都会释放麦克风、播放队列、SSE 和 Host 占用；断线重连后自动重新占用。

## 环境要求

- DeepSeek Harness **0.3.x**，Web profile（在 `0.3.0-rc.4`、Windows、Edge/Chromium 上实测）。
- 官方 **Voice Input Bundle** 已启用（`@deepseek-ai/dsh-experimental-voice-input-bundle`），并至少有一个可用的识别 provider：
  - 本地 `sensevoice-local`：需要已下载 SenseVoice 模型（可在 Voice Input 插件详情里下载与准备）；
  - 或 DeepSeek 账号/API Key 对应的云端识别。
- 官方 **Read Aloud Bundle**（`@deepseek-ai/dsh-read-aloud-bundle`），用于 DeepSeek TTS。缺失时 `dsh-live` 仍可用，但会回退到系统朗读。
- 麦克风需要在安全上下文：`http://localhost` / `http://127.0.0.1` 或 HTTPS。

## 安装

### 从 GitHub 安装

```sh
# 先启用官方的朗读/TTS 能力（版本号请与你的 DSH 版本一致）
dsh plugin --profile web add @deepseek-ai/dsh-read-aloud-bundle@0.3.0-rc.4

# 安装本插件（仓库内已带构建好的 lib/）
dsh plugin --profile web add github:gosomea/dsh-live
```

### 从本地源码链接安装

```sh
dsh plugin --profile web add link:<path-to-deepseek-harness>/packages/experimental/read-aloud-bundle
dsh plugin --profile web add link:<path-to>/dsh-live
```

安装或更新后重启 DSH Web profile，并**刷新浏览器页面**。  
Voice Input Bundle 通常已经启用；如果没有，在 DSH 的插件页启用 **Voice Input**。`dsh-live` 会占用输入框的 `conversation.input.activity` 槽位（优先级 `-20`），因此原本的独立麦克风按钮会变成 Live 控件；官方语音转写服务仍在背后工作，Voice Input 插件页里的模型准备和设置不受影响。

### 强制使用本地识别（可选）

在 profile 的 `cordis.patch.yml` 中覆盖 Voice Input 的 provider：

```yaml
- id: speech-to-text
  name: "@deepseek-ai/dsh-experimental-speech-to-text"
  config:
    defaultProvider: sensevoice-local
```

这会固定走本机 SenseVoice；去掉它则使用 Voice Input 的默认选择（`auto` 可能优先 DeepSeek 云端识别）。

## 使用

1. 在任意对话的输入框右下角点击 **Live**。
2. 第一次使用允许浏览器访问麦克风；HUD 出现后直接说话。
3. 说完稍停约 1 秒，插件自动识别并把文字发进当前会话；回答会按句朗读，同时出现在对话区与 HUD 字幕里。
4. 回答时**直接开口**即可打断朗读；也可以点「打断」。
5. 点击 HUD 或状态条里的**结束 Live**，或按 `Esc`（焦点不在输入框时）退出；`Ctrl+Shift+L` 可在任意位置开关 Live。

常用状态：

| 状态 | 含义 |
| --- | --- |
| 我在听 | 正在采集，会被静音阈值自动切句 |
| 正在识别 | 已收句，正在调用 Voice Input |
| 正在思考 | 已发送到当前 DSH Session，等待模型/工具 |
| 正在回答 | 正在播放 TTS；可开口或点「打断」 |
| 已静音 | 麦克风暂停采集，播放继续 |

**朗读音色**：由官方 Read Aloud 的 `textToSpeech` 配置决定（DeepSeek TTS 默认为女声 `stella`，也可在官方 Read Aloud 设置中切到 `tide`）。`dsh-live` 不保存任何语音 API Key。

**不朗读的内容**：代码块、表格、长公式会被移除；短公式会转成口语（例如 `x^2+3x-4=0` → “x 的平方加 3x 减 4 等于 0”）。完整推导和代码仍保留在会话文字里。

## 隐私与计费

- 麦克风采集、VAD 和播放都在浏览器本地；只有收句后的 16 kHz 单声道 WAV 会交给 **DSH Voice Input 当前选中的 provider**。如果选的是 `sensevoice-local`，音频在本机识别；如果选了云 provider，音频会发给对应云服务。
- 转写文本作为普通用户消息进入当前 DSH Session，后续模型路由（包括 OpenCode Go / Zen）与平时打字完全一致。
- 朗读句子会发送给 `textToSpeech` 当前配置的 provider（`deepseek-tts` 为 DeepSeek 云端，按提交字符计费）。被打断时已提交给云端的句子仍可能计费；插件会立即中止尚未提交的剩余句子。
- 插件不把音频、转写或密钥写入磁盘或日志；`/dsh-live/health` 只包含 provider、状态和匿名计数。

## 架构

```text
浏览器 (Client)
  麦克风 → VAD 切句 → WAV 16k mono
        │  DSH 官方 speech Remote
        ▼
  当前 DSH Session ── prompt(queue/steer) ──▶ 当前模型（OpenCode Go / DeepSeek / …）
        │
        │ Host 无损 tap llm/stream → 分句 → speech-text 清洗
        ▼
  textToSpeech (DeepSeek TTS) ── PCM 24k ──▶ SSE ──▶ Web Audio 无缝播放
        ▲                                            │
        └──────────── POST /dsh-live/interrupt ◀── 开口打断 / 按钮 / 静音
```

- `src/index.ts`：Host 插件。注册认证的 `/dsh-live/*` 路由与 SSE，tap `llm/stream`、`agent/turn-stopping`、`agent/error`。
- `src/host/speech-stream.ts`：流式 Markdown → 口播句子切分（代码块/表格跳过）。
- `src/host/speech-text.ts`：去掉不应朗读的 Markdown，短公式口语化。
- `src/host/live-hub.ts`：单个 Live 会话的占用、epoch 打断、句子 TTS 队列与 SSE 音频帧（24 kHz、16-bit、mono、100 ms/帧）。
- `src/client/runtime.ts`：浏览器状态机、Voice Input 调用、Session prompt、SSE 事件、系统朗读回退。
- `src/client/audio-capture.ts`：采音、自适应噪声门、VAD、16 kHz 重采样。
- `src/client/pcm-player.ts`：流式 PCM 调度播放与输出电平。
- `src/client/LiveControl.tsx` + `styles.ts`：输入框右下角 Live 控件、全宽状态条与悬浮 HUD。

## 已验证范围

2026-12-28 在本机完成：

- `npm run check`、`npm test`（17 个单元测试：分句、公式口语化、WAV、音频帧、打断 epoch、订阅释放）与 `npm run build` 全部通过。
- 在隔离 DSH `0.3.0-rc.4` Web Host（独立 `DSH_HOME`）和日常 `web` profile 中均启动并加载 `dsh-live`；`/dsh-live/health` 显示 `deepseek-tts` 就绪（`stella`，24 kHz）。
- 用 Edge 的虚拟麦克风（Windows SAPI 合成中文问题）跑通完整链路：中文语音 → 本地 SenseVoice → 当前会话的 **OpenCode Go · DeepSeek V4.1 Flash** → DeepSeek TTS → 浏览器播放；日常 profile 单轮返回 259 个音频帧，无控制台错误。
- 验证了连续两问、开口插话打断（Host epoch 静音余句）、静音/恢复、结束 Live、刷新页面后 Host 自动释放占用。

**未覆盖 / 已知限制**：

- 没有用真人对着物理麦克风验收；回声消除、外放泄漏、远场/口音与真实数学术语识别仍需要在她的实际设备上试。建议先用耳机。
- 识别使用 DSH Voice Input 的 `sensevoice-local`（非流式、整段转写），因此是“免提轮流说 + 可打断”的级联体验，不是 GPT-Live 那样的原生语音到语音全双工。更高精度的本地 Qwen3-ASR 可作为后续 provider 升级，不改变本插件接口。
- 只验证了 PC 桌面浏览器（Edge/Chromium，Windows）。移动端 Safari 的后台麦克风限制未处理。
- 朗读使用 DeepSeek 云端 TTS；离线的浏览器 `speechSynthesis` 回退只做了逻辑覆盖，未做声学验收。
- 输入框槽位 `conversation.input.activity` 的 `priority: -20` 与 DSH `0.3.0-rc.4` 对齐；如果其他插件也抢占该单槽位，Live 按钮可能被遮住。

## 开发

需要 Node `24.22.3` 或更新的受支持版本。

```sh
npm install
npm run verify   # check + test + build
```

构建产物 `lib/index.js`（Host ESM）与 `lib/client.js`（DSH 浏览器 classic bundle）随仓库提交，安装 GitHub 版本时不需要现场构建。

## License

[MIT](LICENSE)

