# Stops agents-dialpad completely. (Stop-ScheduledTask alone leaves the gateway process running.)
# Use with -Restart to bring it straight back:  powershell -File scripts\stop.ps1 -Restart
param(
    [switch]$Restart,
    [switch]$Detached,   # accepted for compatibility; -Restart always detaches automatically
    [switch]$_Worker
)

if ($Restart -and -not $_Worker) {
    # Spawn via WMI (Win32_Process.Create) so the restarter runs under WmiPrvSE, outside
    # Task Scheduler's Job Object and ConPTY. Otherwise Stop-ScheduledTask kills this script
    # before Start-ScheduledTask can run.
    $cmd = "powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$PSCommandPath`" -Restart -_Worker"
    $startup = New-CimInstance -ClassName Win32_ProcessStartup -Property @{ ShowWindow = [uint16]0 } -ClientOnly
    $res = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
        CommandLine = $cmd
        ProcessStartupInformation = $startup
    }
    if ($res.ReturnValue -eq 0) {
        Write-Host "restarting agents-dialpad in background (pid $($res.ProcessId))..."
        exit 0
    }
    Start-Process powershell -WindowStyle Hidden -ArgumentList @(
        "-NoProfile", "-ExecutionPolicy", "Bypass",
        "-File", $PSCommandPath, "-Restart", "-_Worker"
    )
    Write-Host "restarting agents-dialpad in background..."
    exit 0
}

Stop-ScheduledTask -TaskName agents-dialpad -ErrorAction SilentlyContinue
Get-CimInstance Win32_Process -Filter "Name='python.exe' OR Name='pythonw.exe'" |
    Where-Object { $_.CommandLine -match '-m (agents_dialpad|gateway)' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue; Write-Host "stopped process $($_.ProcessId)" }

if ($Restart) {
    # Wait for Task Scheduler to leave Running state so MultipleInstances=IgnoreNew does not drop Start-ScheduledTask.
    for ($i = 0; $i -lt 25; $i++) {
        $t = Get-ScheduledTask -TaskName agents-dialpad -ErrorAction SilentlyContinue
        if (-not $t -or $t.State -ne 'Running') { break }
        Start-Sleep -Milliseconds 200
    }
    Start-Sleep -Milliseconds 500
    Start-ScheduledTask -TaskName agents-dialpad
    Write-Host "restarting via the scheduled task..."
} else {
    Write-Host "agents-dialpad stopped. It will start again at your next sign-in/unlock, or run: Start-ScheduledTask -TaskName agents-dialpad"
}
