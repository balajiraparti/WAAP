# Windows, 64-bit Python 3.11. Keep packages and downloads on the project drive.
$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$dir=New-Item -ItemType Directory -Force .local/gliner
$env:TEMP="$pwd\.local"
$env:TMP=$env:TEMP
$env:PIP_CACHE_DIR="$pwd\.local\pip"
python -m venv .local/pii
if ($LASTEXITCODE) { throw 'Cannot create Python environment' }
.local/pii/Scripts/python -m pip install uv
if ($LASTEXITCODE) { throw 'Cannot install uv' }
.local/pii/Scripts/uv pip install --cache-dir .local/uv --python .local/pii/Scripts/python.exe guardrails-ai-guardrails-pii==1.0.8 guardrails-ai==0.11.0 gliner==0.2.30 transformers==4.57.6 torch==2.9.1 numpy==1.26.4 presidio-analyzer==2.2.366
if ($LASTEXITCODE) { throw 'Cannot install PII dependencies' }

function Get-WaapModelFile($revision, $file) {
  curl.exe -fsSL --retry 2 "https://huggingface.co/$revision/$file" -o "$dir/$file"
  if ($LASTEXITCODE) { throw "Download failed for $file" }
}
$revision='urchade/gliner_small-v2.1/resolve/4e091416cf7c3481db542c2a3d26156916f3a47f'
Get-WaapModelFile $revision gliner_config.json
Get-WaapModelFile $revision pytorch_model.bin
if ((Get-FileHash "$dir/pytorch_model.bin").Hash -ne '1d4e83e4e4ae4ae0a4fbc81a32ee6de480fb341650d73e808088bb2800312de4') {
  throw 'GLiNER checksum mismatch'
}
foreach ($file in 'config.json','tokenizer_config.json','spm.model') {
  Get-WaapModelFile 'microsoft/deberta-v3-small/resolve/a36c739020e01763fe789b4b85e2df55d6180012' $file
}
$cfg=Get-Content "$dir/gliner_config.json" -Raw | ConvertFrom-Json
$cfg.model_name=$dir.FullName
[IO.File]::WriteAllText("$dir/gliner_config.json",($cfg | ConvertTo-Json))
.local/pii/Scripts/python bridge/test/check_pii.py
if ($LASTEXITCODE) { throw 'Local masking verification failed' }
