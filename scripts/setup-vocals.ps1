$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$uvPath = Join-Path $projectRoot '.tools/uv/uv.exe'
if (-not (Test-Path -LiteralPath $uvPath)) {
  New-Item -ItemType Directory -Force (Join-Path $projectRoot '.tools') | Out-Null
  $archivePath = Join-Path $projectRoot '.tools/uv.zip'
  Invoke-WebRequest 'https://github.com/astral-sh/uv/releases/latest/download/uv-x86_64-pc-windows-msvc.zip' -OutFile $archivePath
  Expand-Archive -LiteralPath $archivePath -DestinationPath (Join-Path $projectRoot '.tools/uv') -Force
}
$env:UV_PYTHON_INSTALL_DIR = Join-Path $projectRoot '.tools/python'
$env:TORCH_HOME = Join-Path $projectRoot '.tools/models'
$pythonPath = Join-Path $projectRoot '.venv/Scripts/python.exe'
if (-not (Test-Path -LiteralPath $pythonPath)) {
  & $uvPath venv --python 3.11 (Join-Path $projectRoot '.venv')
  if ($LASTEXITCODE -ne 0) { throw 'Pembuatan Python environment gagal.' }
}
& $uvPath pip install --python $pythonPath torch==2.5.1 torchaudio==2.5.1 --index-url https://download.pytorch.org/whl/cpu
if ($LASTEXITCODE -ne 0) { throw 'Instalasi PyTorch gagal.' }
& $uvPath pip install --python $pythonPath demucs==4.0.1 soundfile 'numpy<2'
if ($LASTEXITCODE -ne 0) { throw 'Instalasi Demucs gagal.' }
& $pythonPath (Join-Path $PSScriptRoot 'separate.py') --prepare
if ($LASTEXITCODE -ne 0) { throw 'Persiapan model gagal.' }
Write-Host 'Vocal Remover lokal siap digunakan.'
