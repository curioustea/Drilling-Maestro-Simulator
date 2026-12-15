# All published files live in one directory: release, with dist beside the EXE.
function Get-GamePath {
    param([string]$ProjectRoot, [string]$RelativePath)
    $rootPath = [IO.Path]::GetFullPath($ProjectRoot).TrimEnd([IO.Path]::DirectorySeparatorChar)
    $targetPath = [IO.Path]::GetFullPath((Join-Path $rootPath $RelativePath))
    if (-not $targetPath.StartsWith($rootPath + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
        throw "Путь за пределами проекта: $RelativePath"
    }
    if ((Test-Path -LiteralPath $targetPath) -and ((Get-Item -LiteralPath $targetPath -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw "Служебный путь не должен быть ссылкой: $RelativePath"
    }
    return $targetPath
}

function Remove-GameDirectory {
    param([string]$ProjectRoot, [string]$RelativePath)
    $targetPath = Get-GamePath $ProjectRoot $RelativePath
    if (Test-Path -LiteralPath $targetPath) { Remove-Item -LiteralPath $targetPath -Recurse -Force -ErrorAction Stop }
}

function Assert-GameBundle {
    param([string]$Directory)
    $indexPath = Join-Path $Directory 'index.html'
    if (-not (Test-Path -LiteralPath $indexPath -PathType Leaf)) { throw 'В сборке отсутствует index.html.' }
    $html = Get-Content -LiteralPath $indexPath -Raw -Encoding UTF8
    if ([string]::IsNullOrWhiteSpace($html)) { throw 'index.html пуст.' }
    foreach ($match in [regex]::Matches($html, '(?:src|href)=["''](\./[^"''?#]+)')) {
        $assetPath = Get-GamePath $Directory $match.Groups[1].Value
        if (-not (Test-Path -LiteralPath $assetPath -PathType Leaf)) { throw "Отсутствует файл сборки: $($match.Groups[1].Value)" }
    }
}

# One migration remnant can be held by an external archive viewer. It is never
# a runnable copy: only resources/app.asar (or empty directories) may remain.
function Test-RetiredGameArchive {
    param([string]$ProjectRoot)
    $directory = Get-GamePath $ProjectRoot 'release\win-unpacked'
    if (-not (Test-Path -LiteralPath $directory -PathType Container)) { return $false }
    $files = @(Get-ChildItem -LiteralPath $directory -File -Recurse -Force)
    $archive = Get-GamePath $ProjectRoot 'release\win-unpacked\resources\app.asar'
    return ($files.Count -eq 0 -or ($files.Count -eq 1 -and $files[0].FullName -eq $archive))
}

function Clear-RetiredGameArchive {
    param([string]$ProjectRoot)
    if (Test-RetiredGameArchive $ProjectRoot) {
        try { Remove-GameDirectory $ProjectRoot 'release\win-unpacked' }
        catch { Write-Warning 'Старый архив release\win-unpacked занят другой программой. После её закрытия следующее обновление завершит очистку.' }
    }
}

function Publish-GameBundle {
    param([string]$ProjectRoot)
    $source = Get-GamePath $ProjectRoot 'dist'
    $release = Get-GamePath $ProjectRoot 'release'
    if (-not (Test-Path -LiteralPath (Join-Path $release 'Maestro Drilling.exe') -PathType Leaf)) {
        throw 'Готовая игра не найдена. Сначала запустите build-windows-exe.bat.'
    }
    Assert-GameBundle $source
    $tag = [Guid]::NewGuid().ToString('N')
    $nextRelative = ".cache\bundle-$tag-next"
    $oldRelative = ".cache\bundle-$tag-previous"
    $next = Get-GamePath $ProjectRoot $nextRelative
    $old = Get-GamePath $ProjectRoot $oldRelative
    $destination = Get-GamePath $ProjectRoot 'release\dist'
    New-Item -ItemType Directory -Path $next -Force | Out-Null
    try {
        foreach ($item in Get-ChildItem -LiteralPath $source -Force) { Copy-Item -LiteralPath $item.FullName -Destination $next -Recurse -Force }
        Assert-GameBundle $next
        if (Test-Path -LiteralPath $destination) { Move-Item -LiteralPath $destination -Destination $old -ErrorAction Stop }
        try { Move-Item -LiteralPath $next -Destination $destination -ErrorAction Stop }
        catch {
            if (Test-Path -LiteralPath $old) { Move-Item -LiteralPath $old -Destination $destination -ErrorAction Stop }
            throw
        }
        Remove-GameDirectory $ProjectRoot $oldRelative
        Clear-RetiredGameArchive $ProjectRoot
    } finally { Remove-GameDirectory $ProjectRoot $nextRelative }
}

function Publish-GameApplication {
    param([string]$ProjectRoot)
    $incoming = Get-GamePath $ProjectRoot '.cache\packaging\win-unpacked'
    foreach ($required in @('Maestro Drilling.exe', 'resources\app.asar')) {
        if (-not (Test-Path -LiteralPath (Join-Path $incoming $required) -PathType Leaf)) { throw "Неполная сборка: $required" }
    }
    $source = Get-GamePath $ProjectRoot 'dist'
    Assert-GameBundle $source
    Remove-GameDirectory $ProjectRoot '.cache\packaging\win-unpacked\dist'
    Copy-Item -LiteralPath $source -Destination $incoming -Recurse -Force
    Assert-GameBundle (Join-Path $incoming 'dist')
    $release = Get-GamePath $ProjectRoot 'release'
    $oldRelative = '.cache\application-' + [Guid]::NewGuid().ToString('N') + '-previous'
    $old = Get-GamePath $ProjectRoot $oldRelative
    New-Item -ItemType Directory -Path $release -Force | Out-Null
    Clear-RetiredGameArchive $ProjectRoot
    New-Item -ItemType Directory -Path $old -Force | Out-Null
    $savedNames = @()
    $publishedNames = @()
    try {
        # Keep release itself stable: an Explorer/terminal directory handle must
        # not prevent publication. Every moved child has a verified destination.
        foreach ($item in (Get-ChildItem -LiteralPath $release -Force)) {
            if ($item.Name -eq 'win-unpacked' -and (Test-RetiredGameArchive $ProjectRoot)) { continue }
            $sourcePath = Get-GamePath $ProjectRoot ('release\' + $item.Name)
            $savedPath = Get-GamePath $ProjectRoot ($oldRelative + '\' + $item.Name)
            Move-Item -LiteralPath $sourcePath -Destination $savedPath -ErrorAction Stop
            $savedNames += $item.Name
        }
        foreach ($item in (Get-ChildItem -LiteralPath $incoming -Force)) {
            $sourcePath = Get-GamePath $ProjectRoot ('.cache\packaging\win-unpacked\' + $item.Name)
            $destinationPath = Get-GamePath $ProjectRoot ('release\' + $item.Name)
            Move-Item -LiteralPath $sourcePath -Destination $destinationPath -ErrorAction Stop
            $publishedNames += $item.Name
        }
    } catch {
        $reason = "$($_.Exception.Message) ($sourcePath)"
        foreach ($name in $publishedNames) {
            Move-Item -LiteralPath (Get-GamePath $ProjectRoot ('release\' + $name)) -Destination (Get-GamePath $ProjectRoot ('.cache\packaging\win-unpacked\' + $name)) -ErrorAction Stop
        }
        foreach ($name in $savedNames) {
            Move-Item -LiteralPath (Get-GamePath $ProjectRoot ($oldRelative + '\' + $name)) -Destination (Get-GamePath $ProjectRoot ('release\' + $name)) -ErrorAction Stop
        }
        Remove-GameDirectory $ProjectRoot $oldRelative
        throw "Не удалось заменить предыдущую сборку; прежние файлы восстановлены. Закройте игру и повторите сборку. $reason"
    }
    Remove-GameDirectory $ProjectRoot $oldRelative
}
