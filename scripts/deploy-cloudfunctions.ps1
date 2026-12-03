# 云函数部署脚本（CloudBase CLI）
# 用法：
#   .\scripts\deploy-cloudfunctions.ps1 -EnvId your-env-id
#   .\scripts\deploy-cloudfunctions.ps1 -EnvId your-env-id -InitToken xxx   # 部署后执行 init-db
# 前置：npm i -g @cloudbase/cli; tcb login

param(
  [Parameter(Mandatory = $true)][string]$EnvId,
  [string]$InitToken = '',
  [string[]]$Only = @()
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

if (-not (Get-Command tcb -ErrorAction SilentlyContinue)) {
  throw '未找到 tcb CLI，请先执行：npm i -g @cloudbase/cli 然后 tcb login'
}

Write-Host '1/3 同步共享内核 shared -> cloudfunctions/*/shared' -ForegroundColor Cyan
node scripts/sync-shared.js

Write-Host '2/3 语法自检' -ForegroundColor Cyan
node scripts/lint.js

$functions = @('api-gateway', 'svc-user', 'svc-content', 'svc-live', 'svc-analytics', 'svc-admin', 'init-db', 'timer-aggregate')
if ($Only.Count -gt 0) { $functions = $Only }

Write-Host "3/3 部署 $($functions.Count) 个云函数到环境 $EnvId" -ForegroundColor Cyan
foreach ($fn in $functions) {
  Write-Host "  -> $fn" -ForegroundColor Yellow
  tcb fn deploy $fn -e $EnvId --force
  if ($LASTEXITCODE -ne 0) { throw "云函数 $fn 部署失败（exit $LASTEXITCODE）" }
}

if ($InitToken -ne '') {
  Write-Host '执行 init-db 初始化集合与默认数据' -ForegroundColor Cyan
  $params = "{`"token`":`"$InitToken`"}"
  tcb fn invoke init-db -e $EnvId --params $params
}

Write-Host '部署完成。别忘了在控制台补齐集合索引与数据库安全规则（见 docs/02-数据库设计.md）' -ForegroundColor Green
