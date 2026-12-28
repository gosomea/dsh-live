<#
.SYNOPSIS
准备 dsh-live 使用的本地 Qwen3-ASR 环境（独立 venv + CUDA PyTorch + 模型权重）。

.EXAMPLE
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup-qwen3-asr.ps1

.EXAMPLE
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup-qwen3-asr.ps1 -Model Qwen3-ASR-0.6B -HfEndpoint https://hf-mirror.com
#>
[CmdletBinding()]
param(
  [string]$DshHome = $(if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $HOME '.dsh' }),
  [ValidateSet('Qwen3-ASR-1.7B', 'Qwen3-ASR-0.6B')]
  [string]$Model = 'Qwen3-ASR-1.7B',
  [string]$Python = 'python',
  [string]$TorchIndexUrl = 'https://download.pytorch.org/whl/cu130',
  [string]$TorchSpec = 'torch==2.14.1+cu130',
  [string]$QwenAsrSpec = 'qwen-asr==0.0.6',
  [string]$HfEndpoint = '',
  [switch]$SkipDeps,
  [switch]$SkipModelDownload,
  [switch]$Force
)

$ErrorActionPreference = 'Stop'
$root = Join-Path $DshHome 'qwen3-asr'
$venv = Join-Path $root 'venv'
$venvPython = Join-Path $venv 'Scripts\python.exe'
$modelDir = Join-Path $root $Model
$repo = "Qwen/$Model"

Write-Host "[1/4] dsh-live Qwen3-ASR setup"
Write-Host "  DSH_HOME : $DshHome"
Write-Host "  model    : $repo"
Write-Host "  modelDir : $modelDir"

New-Item -ItemType Directory -Force -Path $root | Out-Null
if (-not (Test-Path -LiteralPath $venvPython)) {
  Write-Host "[2/4] Creating Python venv at $venv"
  & $Python -m venv $venv
  if ($LASTEXITCODE -ne 0) { throw "python -m venv failed ($LASTEXITCODE)" }
} else {
  Write-Host "[2/4] Reusing existing venv at $venv"
}

if (-not $SkipDeps) {
  Write-Host "      Installing pip/setuptools/wheel ..."
  & $venvPython -m pip install --upgrade pip setuptools wheel
  if ($LASTEXITCODE -ne 0) { throw "pip bootstrap failed ($LASTEXITCODE)" }
  Write-Host "      Installing $TorchSpec from $TorchIndexUrl ..."
  & $venvPython -m pip install $TorchSpec --index-url $TorchIndexUrl
  if ($LASTEXITCODE -ne 0) { throw "PyTorch CUDA install failed ($LASTEXITCODE)" }
  Write-Host "      Installing $QwenAsrSpec ..."
  & $venvPython -m pip install $QwenAsrSpec
  if ($LASTEXITCODE -ne 0) { throw "qwen-asr install failed ($LASTEXITCODE)" }
} else {
  Write-Host "[3/4] Skipping pip dependencies (-SkipDeps)"
}

if (-not $SkipModelDownload) {
  if (-not (Test-Path -LiteralPath (Join-Path $modelDir 'config.json')) -or $Force) {
    Write-Host "[3/4] Downloading $repo to $modelDir (multi-GB, resumable) ..."
    $env:QASR_MODEL_ID = $repo
    $env:QASR_MODEL_DIR = $modelDir
    if ($HfEndpoint -ne '') { $env:HF_ENDPOINT = $HfEndpoint }
    @'
import os
import time
from huggingface_hub import snapshot_download

t0 = time.time()
path = snapshot_download(
    repo_id=os.environ["QASR_MODEL_ID"],
    local_dir=os.environ["QASR_MODEL_DIR"],
    allow_patterns=["*.json", "*.safetensors", "*.txt", "*.model", "*.py", "*.jinja"],
)
print(f"model ready: {path} ({time.time() - t0:.1f}s)")
'@ | & $venvPython -
    if ($LASTEXITCODE -ne 0) { throw "model download failed ($LASTEXITCODE)" }
  } else {
    Write-Host "[3/4] Model already downloaded at $modelDir"
  }
} else {
  Write-Host "[3/4] Skipping model download (-SkipModelDownload)"
}

Write-Host "[4/4] Verifying runtime ..."
& $venvPython -c "import torch, qwen_asr; print('torch', torch.__version__, '| cuda available:', torch.cuda.is_available(), '| device:', torch.cuda.get_device_name(0) if torch.cuda.is_available() else 'none')"
if ($LASTEXITCODE -ne 0) { throw "runtime verification failed ($LASTEXITCODE)" }

Write-Host ""
Write-Host "Done. dsh-live auto-detects $venvPython and $modelDir."
Write-Host "Make sure the speech-to-text row in your profile patch prefers qwen3-asr, for example:"
Write-Host @'

  - id: speech-to-text
    name: "@deepseek-ai/dsh-experimental-speech-to-text"
    config:
      defaultProvider: auto
      autoOrder: [qwen3-asr, sensevoice-local]

'@
Write-Host "Then restart the DSH Web host and reload the page."
