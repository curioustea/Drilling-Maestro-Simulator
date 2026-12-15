# Locate a complete Node.js installation even when this process has a stale PATH.
function Resolve-NodeTools {
    param([switch]$RequireNpx)

    $candidates = @()
    foreach ($name in @('npm.cmd', 'node.exe')) {
        $command = Get-Command $name -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($null -ne $command) {
            $candidates += Split-Path -Parent $command.Source
        }
    }

    foreach ($scope in @('Process', 'User', 'Machine')) {
        $savedPath = [Environment]::GetEnvironmentVariable('Path', $scope)
        if ($savedPath) {
            $candidates += $savedPath -split ';'
        }
    }

    foreach ($root in @($env:ProgramW6432, $env:ProgramFiles, ${env:ProgramFiles(x86)})) {
        if ($root) { $candidates += Join-Path $root 'nodejs' }
    }
    if ($env:LOCALAPPDATA) { $candidates += Join-Path $env:LOCALAPPDATA 'Programs\nodejs' }
    if ($env:NVM_SYMLINK) { $candidates += $env:NVM_SYMLINK }

    foreach ($candidate in ($candidates | Select-Object -Unique)) {
        if ([string]::IsNullOrWhiteSpace($candidate)) { continue }
        $directory = [Environment]::ExpandEnvironmentVariables($candidate.Trim().Trim('"'))
        if (-not [System.IO.Path]::IsPathRooted($directory)) { continue }
        $nodePath = Join-Path $directory 'node.exe'
        $npmPath = Join-Path $directory 'npm.cmd'
        $npxPath = Join-Path $directory 'npx.cmd'
        if (-not (Test-Path -LiteralPath $nodePath -PathType Leaf)) { continue }
        if (-not (Test-Path -LiteralPath $npmPath -PathType Leaf)) { continue }
        if ($RequireNpx -and -not (Test-Path -LiteralPath $npxPath -PathType Leaf)) { continue }

        # Child tools such as Vite must see this same Node.js installation.
        $env:Path = $directory + ';' + $env:Path
        return [pscustomobject]@{ Node = $nodePath; Npm = $npmPath; Npx = $npxPath }
    }

    throw 'Node.js with npm.cmd was not found. Install Node.js LTS from https://nodejs.org/ and run the script again.'
}
