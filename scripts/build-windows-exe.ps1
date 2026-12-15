param([switch]$NoPause)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$taskExitCode = 0
$projectRoot = Split-Path -Parent $PSScriptRoot
try {
    Set-Location -LiteralPath $projectRoot
    . (Join-Path $PSScriptRoot 'node-tools.ps1')
    . (Join-Path $PSScriptRoot 'game-files.ps1')
    $nodeTools = Resolve-NodeTools
    Write-Host 'СБОРКА ИГРЫ ДЛЯ WINDOWS' -ForegroundColor Cyan
    & $nodeTools.Node 'scripts\check-dependencies.cjs'
    if ($LASTEXITCODE -eq 2) { throw 'Требуется Node.js версии 22.18.0 или новее.' }
    if ($LASTEXITCODE -ne 0) {
        Write-Host '[1/3] Установка библиотек...'
        & $nodeTools.Npm ci
        if ($LASTEXITCODE -ne 0) { throw 'Не удалось установить библиотеки.' }
    } else { Write-Host '[1/3] Библиотеки уже установлены.' }
    Write-Host '[2/3] Сборка игровых файлов...'
    & $nodeTools.Npm run build
    if ($LASTEXITCODE -ne 0) { throw 'Ошибка сборки игровых файлов. Предыдущая игра сохранена.' }
    Write-Host '[3/3] Подготовка Windows-приложения...'
    $env:ELECTRON_BUILDER_CACHE = Get-GamePath $projectRoot '.cache\electron-builder'
    if (-not $env:electron_config_cache) { $env:electron_config_cache = Get-GamePath $projectRoot '.cache\electron' }
    & $nodeTools.Node 'node_modules\electron\install.js'
    if ($LASTEXITCODE -ne 0) { throw 'Не удалось загрузить Electron. Предыдущая игра сохранена.' }
    & $nodeTools.Node 'node_modules\electron-builder\cli.js' --win dir '--config.electronDist=node_modules/electron/dist'
    if ($LASTEXITCODE -ne 0) { throw 'Ошибка упаковки приложения. Предыдущая игра сохранена.' }
    Publish-GameApplication $projectRoot
    Remove-GameDirectory $projectRoot '.cache\packaging'
    Write-Host '[OK] Готово: release\Maestro Drilling.exe' -ForegroundColor Green
    Write-Host 'Для переноса на другой компьютер копируйте всю папку release.'
} catch {
    $taskExitCode = 1
    Write-Host "[ОШИБКА] $($_.Exception.Message)" -ForegroundColor Red
}
if (-not $NoPause) { Read-Host 'Нажмите Enter для выхода' | Out-Null }
exit $taskExitCode
