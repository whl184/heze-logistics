param(
    [switch]$Stop,
    [switch]$RestartServer,
    [ValidateRange(1024, 65535)][int]$Port = 3002,
    [string]$Proxy = ''
)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$shareFolder = Join-Path $projectRoot '.local-share'
$sessionFile = Join-Path $shareFolder 'session.json'
New-Item -ItemType Directory -Force -Path $shareFolder | Out-Null

function Get-SessionProcess($IdValue, $StartTicks) {
    if (-not $IdValue -or -not $StartTicks) { return $null }
    $process = Get-Process -Id $IdValue -ErrorAction SilentlyContinue
    if ($process -and $process.StartTime.ToUniversalTime().Ticks.ToString() -eq [string]$StartTicks) {
        return $process
    }
    return $null
}

function Start-ShareServer([int]$ListenPort) {
    $node = (Get-Command node -ErrorAction Stop).Source
    $serverScript = Join-Path $PSScriptRoot 'share-server.mjs'
    $process = Start-Process -FilePath $node -ArgumentList @("`"$serverScript`"", "$ListenPort") -WorkingDirectory $projectRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $shareFolder 'server.log') -RedirectStandardError (Join-Path $shareFolder 'server-error.log')
    try {
        for ($attempt = 0; $attempt -lt 20; $attempt++) {
            if ($process.HasExited) { break }
            try {
                $health = Invoke-RestMethod -Uri "http://127.0.0.1:$ListenPort/api/health" -TimeoutSec 2
                $listener = Get-NetTCPConnection -LocalAddress '127.0.0.1' -LocalPort $ListenPort -State Listen -ErrorAction SilentlyContinue
                if ($health.data.status -eq 'ok' -and $health.data.demoMode -eq $false -and $listener.OwningProcess -eq $process.Id) {
                    return $process
                }
            } catch {
                # The server may still be starting.
            }
            Start-Sleep -Milliseconds 500
        }
        throw '分享服务启动失败，请查看 .local-share/server-error.log。'
    } catch {
        if (-not $process.HasExited) { Stop-Process -InputObject $process }
        throw
    }
}

function Save-ShareSession($Session) {
    $temporaryFile = "$sessionFile.$([guid]::NewGuid().ToString('n')).tmp"
    try {
        $Session | ConvertTo-Json | Set-Content -LiteralPath $temporaryFile -Encoding UTF8
        if (Test-Path -LiteralPath $sessionFile) {
            [IO.File]::Replace($temporaryFile, $sessionFile, [NullString]::Value)
        } else {
            [IO.File]::Move($temporaryFile, $sessionFile)
        }
    } finally {
        if (Test-Path -LiteralPath $temporaryFile) { Remove-Item -LiteralPath $temporaryFile }
    }
}

if ($Stop -and $RestartServer) { throw '请选择 -Stop 或 -RestartServer。' }
$previous = if (Test-Path -LiteralPath $sessionFile) {
    Get-Content -LiteralPath $sessionFile -Raw | ConvertFrom-Json
} else { $null }
if ($RestartServer) {
    if (-not $previous -or $previous.url -notmatch '^https://[a-z0-9-]+\.trycloudflare\.com$') {
        throw '未找到可保留链接的分享会话。'
    }
    $listenPort = [int]$previous.port
    if ($listenPort -lt 1024 -or $listenPort -gt 65535) { throw '分享会话的端口无效。' }
    if ($PSBoundParameters.ContainsKey('Port') -and $Port -ne $listenPort) {
        throw '更新正在分享的服务必须使用会话中的原端口。'
    }
    $tunnel = Get-SessionProcess $previous.tunnelPid $previous.tunnelStart
    $tunnelPath = Join-Path $shareFolder 'cloudflared.exe'
    $tunnelCommand = if ($tunnel) {
        (Get-CimInstance Win32_Process -Filter "ProcessId = $($tunnel.Id)").CommandLine
    }
    if (-not $tunnel -or $tunnel.Path -ne $tunnelPath -or
        $tunnelCommand -notmatch "(?:^|\s)--url\s+`"?http://127\.0\.0\.1:$listenPort`"?(?:\s|$)") {
        throw '原隧道未运行或与分享会话不匹配。'
    }
    if (-not (Test-Path -LiteralPath (Join-Path $projectRoot 'dist/build/h5/index.html') -PathType Leaf)) {
        throw '请先在项目目录执行 npm run build:h5。'
    }

    $oldServer = Get-SessionProcess $previous.serverPid $previous.serverStart
    $listeners = @(Get-NetTCPConnection -LocalPort $listenPort -State Listen -ErrorAction SilentlyContinue)
    if ($oldServer) {
        $serverScript = [regex]::Escape((Join-Path $PSScriptRoot 'share-server.mjs'))
        $serverCommand = (Get-CimInstance Win32_Process -Filter "ProcessId = $($oldServer.Id)").CommandLine
        if ($oldServer.ProcessName -ne 'node' -or
            $serverCommand -notmatch "(?:^|\s)`"?$serverScript`"?\s+$listenPort(?:\s|$)" -or
            @($listeners | Where-Object { $_.OwningProcess -ne $oldServer.Id }).Count) {
            throw '原服务进程与分享会话不匹配。'
        }
    } elseif ($listeners.Count) {
        throw "端口 $listenPort 正由会话之外的进程占用。"
    }

    & node (Join-Path $PSScriptRoot 'share-server.mjs') --prepare
    if ($LASTEXITCODE -ne 0) { throw '正式服务预检失败，原分享进程仍在运行。' }
    if ($oldServer -and -not $oldServer.HasExited) {
        Stop-Process -InputObject $oldServer
        if (-not $oldServer.WaitForExit(8000)) { throw '原分享服务未能退出。' }
    }
    try {
        $newServer = Start-ShareServer $listenPort
    } catch {
        throw "本地服务更新失败。原隧道和会话仍可用于再次执行 -RestartServer。$($_.Exception.Message)"
    }
    $previous.serverPid = $newServer.Id
    $previous.serverStart = $newServer.StartTime.ToUniversalTime().Ticks.ToString()
    try {
        Save-ShareSession $previous
    } catch {
        Stop-Process -InputObject $newServer
        throw '本地服务会话写入失败，请重试 -RestartServer。'
    }
    Write-Output "分享服务已更新。当前分享地址：$($previous.url)"
    Write-Output "二维码：$(Join-Path $shareFolder '手机分享二维码.png')"
    return
}
if ($Stop) {
    if ($previous) {
        foreach ($kind in @('tunnel', 'server')) {
            $process = Get-SessionProcess $previous."${kind}Pid" $previous."${kind}Start"
            if ($process) { Stop-Process -InputObject $process }
        }
        Remove-Item -LiteralPath $sessionFile
    }
    Write-Output '手机分享已停止。'
    return
}
if ($previous -and (Get-SessionProcess $previous.tunnelPid $previous.tunnelStart) -and
    (Get-SessionProcess $previous.serverPid $previous.serverStart) -and $previous.url) {
    $health = Invoke-RestMethod -Uri "http://127.0.0.1:$($previous.port)/api/health" -TimeoutSec 3
    if ($health.data.status -ne 'ok' -or $health.data.demoMode -ne $false) {
        & $PSCommandPath -RestartServer
        return
    }
    Write-Output "当前分享地址：$($previous.url)"
    Write-Output "二维码：$(Join-Path $shareFolder '手机分享二维码.png')"
    return
}
if ($previous) { throw '上次分享未完整运行，请先执行此脚本加 -Stop 后重新启动。' }
if (-not (Test-Path -LiteralPath (Join-Path $projectRoot 'dist/build/h5/index.html'))) {
    throw '请先在项目目录执行 npm run build:h5。'
}
if (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) {
    throw "端口 $Port 已被使用，请使用 -Port 指定其他端口。"
}
$tunnelExe = Join-Path $shareFolder 'cloudflared.exe'
if (-not (Test-Path -LiteralPath $tunnelExe)) {
    $downloadArgs = @('-fL', '--connect-timeout', '15', '--max-time', '600', '--output', "$tunnelExe.download")
    if ($Proxy) { $downloadArgs += @('--proxy', $Proxy) }
    $downloadArgs += 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe'
    & curl.exe @downloadArgs
    if ($LASTEXITCODE -ne 0) { throw 'Cloudflare 官方隧道工具下载失败，请检查网络或通过 -Proxy 指定代理。' }
    Move-Item -LiteralPath "$tunnelExe.download" -Destination $tunnelExe
}
$nodeExe = (Get-Command node -ErrorAction Stop).Source
$serverProcess = $null
$tunnelProcess = $null
try {
    $serverProcess = Start-ShareServer $Port
    $tunnelLog = Join-Path $shareFolder 'tunnel.log'
    if (Test-Path -LiteralPath $tunnelLog) { Clear-Content -LiteralPath $tunnelLog }
    $tunnelProcess = Start-Process -FilePath $tunnelExe -ArgumentList @('tunnel', '--url', "http://127.0.0.1:$Port", '--protocol', 'http2', '--no-autoupdate', '--logfile', "`"$tunnelLog`"") -WorkingDirectory $shareFolder -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $shareFolder 'tunnel-output.log') -RedirectStandardError (Join-Path $shareFolder 'tunnel-error.log')
    $shareUrl = $null
    for ($attempt = 0; $attempt -lt 45; $attempt++) {
        if (Test-Path -LiteralPath $tunnelLog) {
            $content = Get-Content -LiteralPath $tunnelLog -Raw
            if ($content -match 'https://[a-z0-9-]+\.trycloudflare\.com') { $shareUrl = $Matches[0]; break }
        }
        if ($tunnelProcess.HasExited) { break }
        Start-Sleep -Seconds 1
    }
    if (-not $shareUrl) { throw '未能创建公网链接，请查看 .local-share/tunnel-error.log 和 tunnel.log。' }
    $publicReady = $false
    for ($attempt = 0; $attempt -lt 12; $attempt++) {
        try {
            $health = Invoke-RestMethod -Uri "$shareUrl/api/health" -TimeoutSec 3
            if ($health.data.status -eq 'ok' -and $health.data.demoMode -eq $false) { $publicReady = $true; break }
        } catch { Start-Sleep -Seconds 1 }
    }
    if (-not $publicReady) { throw '公网服务暂未连通，请检查网络后重新启动分享。' }
    & $nodeExe (Join-Path $PSScriptRoot 'share-qr.mjs') $shareUrl
    if ($LASTEXITCODE -ne 0) { throw '二维码生成失败，请先执行 npm install。' }
    Save-ShareSession @{
        serverPid = $serverProcess.Id
        serverStart = $serverProcess.StartTime.ToUniversalTime().Ticks.ToString()
        tunnelPid = $tunnelProcess.Id
        tunnelStart = $tunnelProcess.StartTime.ToUniversalTime().Ticks.ToString()
        port = $Port
        url = $shareUrl
        createdAt = [DateTimeOffset]::Now.ToString('o')
    }
    Write-Output "手机分享地址：$shareUrl"
    Write-Output '复制链接发给朋友，或发送 .local-share 中的手机分享二维码.png。'
    Write-Output '保持这台电脑开机联网；停止分享请运行同一脚本并加 -Stop。重启分享后链接会变化。'
} catch {
    if ($tunnelProcess -and -not $tunnelProcess.HasExited) { Stop-Process -InputObject $tunnelProcess }
    if ($serverProcess -and -not $serverProcess.HasExited) { Stop-Process -InputObject $serverProcess }
    throw
}
