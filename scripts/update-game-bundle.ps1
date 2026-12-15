param([switch]$NoPause)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$taskExitCode = 0
$projectRoot = Split-Path -Parent $PSScriptRoot
try {
    Set-Location -LiteralPath $projectRoot
    . (Join-Path $PSScriptRoot 'node-tools.ps1')
    . (Join-Path $PSScriptRoot 'game-files.ps1')
    if (-not (Test-Path -LiteralPath 'release\Maestro Drilling.exe' -PathType Leaf)) {
        throw 'Готовая игра не найдена. Сначала запустите build-windows-exe.bat.'
    }
    $nodeTools = Resolve-NodeTools
    & $nodeTools.Node 'scripts\check-dependencies.cjs'
    if ($LASTEXITCODE -eq 2) { throw 'Требуется Node.js версии 22.18.0 или новее.' }
    if ($LASTEXITCODE -ne 0) {
        & $nodeTools.Npm ci
        if ($LASTEXITCODE -ne 0) { throw 'Не удалось установить зависимости. Предыдущая игра сохранена.' }
    }
    Write-Host '[1/2] Сборка обновления...'
    & $nodeTools.Npm run build
    if ($LASTEXITCODE -ne 0) { throw 'Ошибка сборки. Предыдущая версия игры сохранена.' }
    Write-Host '[2/2] Обновление release\dist...'
    Publish-GameBundle $projectRoot
    Write-Host '[OK] Игра обновлена. Закройте её и откройте release\Maestro Drilling.exe.' -ForegroundColor Green
} catch {
    $taskExitCode = 1
    Write-Host "[ОШИБКА] $($_.Exception.Message)" -ForegroundColor Red
}
if (-not $NoPause) { Read-Host 'Нажмите Enter для выхода' | Out-Null }
exit $taskExitCode
