param([Parameter(Mandatory)][string]$Message)
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
if ((git branch --show-current) -ne 'dev') { throw 'Switch to dev first.' }
if ((git remote get-url --push origin) -ne 'https://github.com/balajiraparti/WAAP.git') {
    throw 'Unexpected push destination. Verify origin.'
}
git diff --quiet
if ($LASTEXITCODE -ne 0) { throw 'Review and stage the remaining tracked changes before testing.' }
if (git ls-files --others --exclude-standard) { throw 'Review untracked files before publishing.' }
$staged = git diff --cached --name-only
if (!$staged -or 'docs/PROJECT_STATUS.md' -notin $staged) {
    throw 'Stage the reviewed feature and its session note in docs/PROJECT_STATUS.md.'
}
git diff --cached --check
if ($LASTEXITCODE -ne 0) { throw 'Staged diff failed validation.' }
node scripts/workflows.mjs
if ($LASTEXITCODE -ne 0) { throw 'Workflow validation failed.' }
node --check bridge/src/cli.mjs
if ($LASTEXITCODE -ne 0) { throw 'CLI syntax check failed.' }
npm --prefix bridge test
if ($LASTEXITCODE -ne 0) { throw 'Bridge tests failed.' }
node simulator/triage.test.mjs
if ($LASTEXITCODE -ne 0) { throw 'Triage tests failed.' }
git commit -m $Message
if ($LASTEXITCODE -ne 0) { throw 'Commit failed.' }
git push -u origin HEAD:refs/heads/dev
if ($LASTEXITCODE -ne 0) { throw 'Local commit retained. Resolve the push failure without force-pushing.' }
$remote = git ls-remote origin refs/heads/dev
if (!$remote -or ($remote -split '\s+')[0] -ne (git rev-parse HEAD)) { throw 'Remote verification failed.' }
Write-Output "Verified origin/dev at $(git rev-parse --short HEAD)"
