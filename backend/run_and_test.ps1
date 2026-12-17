Set-Location "D:\Minor 1\project\backend"
Write-Host "Starting EcoQuest Backend..."
$proc = Start-Process -FilePath "java" -ArgumentList "-jar", "target\backend-0.0.1-SNAPSHOT.jar" -PassThru

# Wait for healthy
$ready = $false
for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Seconds 2
    try {
        $r = Invoke-RestMethod -Uri "http://localhost:8080/health" -Method GET -TimeoutSec 2 -ErrorAction Stop
        if ($r.status -eq "UP") {
            $ready = $true
            break
        }
    } catch {}
}

if (-not $ready) {
    Write-Host "Failed to start application."
    if ($proc) { Stop-Process -Id $proc.Id -Force }
    exit 1
}

Write-Host "App is UP. Running Python test suite..."
python test_suite.py
$exitCode = $LASTEXITCODE

Write-Host "Stopping application..."
if ($proc) { Stop-Process -Id $proc.Id -Force }

exit $exitCode
