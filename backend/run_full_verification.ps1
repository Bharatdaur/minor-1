$ErrorActionPreference = "Continue"

Write-Host "============================================================"
Write-Host "       ECOQUEST BACKEND - PHASE 1-3 VERIFICATION SUITE       "
Write-Host "============================================================"

# Helper function to decode JWT payload
function Decode-JwtPayload([string]$token) {
    $parts = $token.Split('.')
    if ($parts.Length -lt 2) { return $null }
    $payloadBase64 = $parts[1]
    # Add padding if needed
    switch ($payloadBase64.Length % 4) {
        2 { $payloadBase64 += "==" }
        3 { $payloadBase64 += "=" }
    }
    $bytes = [System.Convert]::FromBase64String($payloadBase64)
    $json = [System.Text.Encoding]::UTF8.GetString($bytes)
    return ($json | ConvertFrom-Json)
}

# 1. Start application
Set-Location "D:\Minor 1\project\backend"
Write-Host "`n[1] Starting Spring Boot application..."
$proc = Start-Process -FilePath "java" -ArgumentList "-jar", "target\backend-0.0.1-SNAPSHOT.jar" -PassThru -NoNewWindow

# Wait for app to be ready
$maxAttempts = 30
$attempt = 0
$ready = $false
while ($attempt -lt $maxAttempts -and -not $ready) {
    Start-Sleep -Seconds 2
    $attempt++
    try {
        $res = Invoke-RestMethod -Uri "http://localhost:8080/health" -Method GET -TimeoutSec 2 -ErrorAction Stop
        if ($res.status -eq "UP") {
            $ready = $true
            Write-Host "Spring Boot is UP and healthy (attempt $attempt)."
        }
    } catch {
        # still booting
    }
}

if (-not $ready) {
    Write-Host "Application failed to start within 60 seconds."
    if ($proc) { Stop-Process -Id $proc.Id -Force }
    exit 1
}

$results = @()

function Record-Test($name, $passed, $details) {
    $status = if ($passed) { "PASS" } else { "FAIL" }
    Write-Host "[$status] $name - $details"
    $script:results += [PSCustomObject]@{
        Test = $name
        Status = $status
        Details = $details
    }
}

# 2. Database connectivity
try {
    $db = Invoke-RestMethod -Uri "http://localhost:8080/health/db" -Method GET -ErrorAction Stop
    $passed = ($db.status -eq "UP" -and $db.database -match "PostgreSQL")
    Record-Test "Database Connectivity" $passed "Connected to $($db.database)"
} catch {
    Record-Test "Database Connectivity" $false $_.Exception.Message
}

# 3. Test Student Login (Positive)
$studentCookieSession = New-Object Microsoft.PowerShell.Commands.WebRequestSession
try {
    $loginBody = @{ email = "student@test.com"; password = "Test@1234" } | ConvertTo-Json
    $res = Invoke-WebRequest -Uri "http://localhost:8080/student/login" -Method POST -Body $loginBody -ContentType "application/json" -WebSession $studentCookieSession -ErrorAction Stop
    $data = $res.Content | ConvertFrom-Json
    $cookies = $studentCookieSession.Cookies.GetCookies([System.Uri]"http://localhost:8080")
    $refreshCookie = $cookies["refresh_token"]

    $tokenPayload = Decode-JwtPayload $data.access_token
    $validPayload = ($tokenPayload.email -eq "student@test.com" -and $tokenPayload.scholar_no -eq "TEST001")
    $hasCookie = ($refreshCookie -ne $null -and $refreshCookie.HttpOnly -eq $true)
    $passed = ($res.StatusCode -eq 200 -and $data.message -eq "Login Successful" -and $data.access_token -and $validPayload -and $hasCookie)

    Record-Test "POST /student/login (Positive)" $passed "Token returned, JWT payload={email: $($tokenPayload.email), scholar_no: $($tokenPayload.scholar_no)}, HttpOnly cookie set=$hasCookie"
} catch {
    Record-Test "POST /student/login (Positive)" $false $_.Exception.Message
}

# 4. Test Student Refresh (Positive)
try {
    $refreshRes = Invoke-WebRequest -Uri "http://localhost:8080/student/refresh" -Method GET -WebSession $studentCookieSession -ErrorAction Stop
    $refreshData = $refreshRes.Content | ConvertFrom-Json
    $newCookies = $studentCookieSession.Cookies.GetCookies([System.Uri]"http://localhost:8080")
    $newRefreshCookie = $newCookies["refresh_token"]

    $newTokenPayload = Decode-JwtPayload $refreshData.access_token
    $validPayload = ($newTokenPayload.email -eq "student@test.com" -and $newTokenPayload.scholar_no -eq "TEST001")
    $rotated = ($newRefreshCookie -ne $null -and $newRefreshCookie.Value -ne $refreshCookie.Value)
    $passed = ($refreshRes.StatusCode -eq 200 -and $refreshData.access_token -and $validPayload -and $rotated)

    Record-Test "GET /student/refresh (Rotation & Payload)" $passed "New access_token issued, refresh_token rotated successfully ($rotated)"
} catch {
    Record-Test "GET /student/refresh (Rotation & Payload)" $false $_.Exception.Message
}

# 5. Test Student Login (Negative: Bad Password)
try {
    $badLogin = @{ email = "student@test.com"; password = "WrongPassword" } | ConvertTo-Json
    $res = Invoke-WebRequest -Uri "http://localhost:8080/student/login" -Method POST -Body $badLogin -ContentType "application/json" -ErrorAction Stop
    Record-Test "POST /student/login (Wrong Password)" $false "Expected 401 but got $($res.StatusCode)"
} catch {
    $code = $_.Exception.Response.StatusCode.value__
    Record-Test "POST /student/login (Wrong Password)" ($code -eq 401) "Rejected with HTTP $code"
}

# 6. Test Student Login (Negative: Non-existent User)
try {
    $noUser = @{ email = "ghost@test.com"; password = "Test@1234" } | ConvertTo-Json
    $res = Invoke-WebRequest -Uri "http://localhost:8080/student/login" -Method POST -Body $noUser -ContentType "application/json" -ErrorAction Stop
    Record-Test "POST /student/login (Non-existent User)" $false "Expected 401 but got $($res.StatusCode)"
} catch {
    $code = $_.Exception.Response.StatusCode.value__
    Record-Test "POST /student/login (Non-existent User)" ($code -eq 401) "Rejected with HTTP $code"
}

# 7. Test Teacher Login (Positive)
$teacherCookieSession = New-Object Microsoft.PowerShell.Commands.WebRequestSession
try {
    $loginBody = @{ email = "teacher@test.com"; password = "Test@1234" } | ConvertTo-Json
    $res = Invoke-WebRequest -Uri "http://localhost:8080/teacher/login" -Method POST -Body $loginBody -ContentType "application/json" -WebSession $teacherCookieSession -ErrorAction Stop
    $data = $res.Content | ConvertFrom-Json
    $cookies = $teacherCookieSession.Cookies.GetCookies([System.Uri]"http://localhost:8080")
    $refreshCookie = $cookies["refresh_token"]

    $tokenPayload = Decode-JwtPayload $data.access_token
    $validPayload = ($tokenPayload.email -eq "teacher@test.com" -and $tokenPayload.scholar_no -eq $null -and $tokenPayload.role -eq $null)
    $hasCookie = ($refreshCookie -ne $null -and $refreshCookie.HttpOnly -eq $true)
    $passed = ($res.StatusCode -eq 200 -and $data.message -eq "Login Successful" -and $data.access_token -and $validPayload -and $hasCookie)

    Record-Test "POST /teacher/login (Positive)" $passed "Token returned, JWT payload={email: $($tokenPayload.email)}, HttpOnly cookie set=$hasCookie"
} catch {
    Record-Test "POST /teacher/login (Positive)" $false $_.Exception.Message
}

# 8. Test Teacher Refresh (Positive)
try {
    $refreshRes = Invoke-WebRequest -Uri "http://localhost:8080/teacher/refresh" -Method GET -WebSession $teacherCookieSession -ErrorAction Stop
    $refreshData = $refreshRes.Content | ConvertFrom-Json
    $newCookies = $teacherCookieSession.Cookies.GetCookies([System.Uri]"http://localhost:8080")
    $newRefreshCookie = $newCookies["refresh_token"]

    $newTokenPayload = Decode-JwtPayload $refreshData.access_token
    $validPayload = ($newTokenPayload.email -eq "teacher@test.com")
    $rotated = ($newRefreshCookie -ne $null -and $newRefreshCookie.Value -ne $refreshCookie.Value)
    $passed = ($refreshRes.StatusCode -eq 200 -and $refreshData.access_token -and $validPayload -and $rotated)

    Record-Test "GET /teacher/refresh (Rotation & Payload)" $passed "New access_token issued, refresh_token rotated successfully ($rotated)"
} catch {
    Record-Test "GET /teacher/refresh (Rotation & Payload)" $false $_.Exception.Message
}

# 9. Test Admin Login (Positive: role=admin)
$adminCookieSession = New-Object Microsoft.PowerShell.Commands.WebRequestSession
try {
    $loginBody = @{ email = "admin@test.com"; password = "Test@1234" } | ConvertTo-Json
    $res = Invoke-WebRequest -Uri "http://localhost:8080/admin/login" -Method POST -Body $loginBody -ContentType "application/json" -WebSession $adminCookieSession -ErrorAction Stop
    $data = $res.Content | ConvertFrom-Json
    $cookies = $adminCookieSession.Cookies.GetCookies([System.Uri]"http://localhost:8080")
    $refreshCookie = $cookies["refresh_token"]

    $tokenPayload = Decode-JwtPayload $data.access_token
    $validPayload = ($tokenPayload.email -eq "admin@test.com" -and $tokenPayload.role -eq "admin")
    $hasCookie = ($refreshCookie -ne $null -and $refreshCookie.HttpOnly -eq $true)
    $passed = ($res.StatusCode -eq 200 -and $data.message -eq "Login Successful" -and $data.access_token -and $validPayload -and $hasCookie)

    Record-Test "POST /admin/login (Role: admin)" $passed "Token returned, JWT payload={email: $($tokenPayload.email), role: $($tokenPayload.role)}, HttpOnly cookie set=$hasCookie"
} catch {
    Record-Test "POST /admin/login (Role: admin)" $false $_.Exception.Message
}

# 10. Test Admin Refresh (Positive)
try {
    $refreshRes = Invoke-WebRequest -Uri "http://localhost:8080/admin/refresh" -Method GET -WebSession $adminCookieSession -ErrorAction Stop
    $refreshData = $refreshRes.Content | ConvertFrom-Json
    $newCookies = $adminCookieSession.Cookies.GetCookies([System.Uri]"http://localhost:8080")
    $newRefreshCookie = $newCookies["refresh_token"]

    $newTokenPayload = Decode-JwtPayload $refreshData.access_token
    $validPayload = ($newTokenPayload.email -eq "admin@test.com" -and $newTokenPayload.role -eq "admin")
    $rotated = ($newRefreshCookie -ne $null -and $newRefreshCookie.Value -ne $refreshCookie.Value)
    $passed = ($refreshRes.StatusCode -eq 200 -and $refreshData.access_token -and $validPayload -and $rotated)

    Record-Test "GET /admin/refresh (Rotation & Payload)" $passed "New access_token issued, role preserved ($($newTokenPayload.role)), rotated=$rotated"
} catch {
    Record-Test "GET /admin/refresh (Rotation & Payload)" $false $_.Exception.Message
}

# 11. Test Admin Login (Role: hr)
try {
    $loginBody = @{ email = "hr@test.com"; password = "Test@1234" } | ConvertTo-Json
    $res = Invoke-RestMethod -Uri "http://localhost:8080/admin/login" -Method POST -Body $loginBody -ContentType "application/json" -ErrorAction Stop
    $tokenPayload = Decode-JwtPayload $res.access_token
    $passed = ($tokenPayload.email -eq "hr@test.com" -and $tokenPayload.role -eq "hr")
    Record-Test "POST /admin/login (Role: hr)" $passed "JWT payload={email: $($tokenPayload.email), role: $($tokenPayload.role)}"
} catch {
    Record-Test "POST /admin/login (Role: hr)" $false $_.Exception.Message
}

# 12. Test Admin Login (Role: student_manager)
try {
    $loginBody = @{ email = "sm@test.com"; password = "Test@1234" } | ConvertTo-Json
    $res = Invoke-RestMethod -Uri "http://localhost:8080/admin/login" -Method POST -Body $loginBody -ContentType "application/json" -ErrorAction Stop
    $tokenPayload = Decode-JwtPayload $res.access_token
    $passed = ($tokenPayload.email -eq "sm@test.com" -and $tokenPayload.role -eq "student_manager")
    Record-Test "POST /admin/login (Role: student_manager)" $passed "JWT payload={email: $($tokenPayload.email), role: $($tokenPayload.role)}"
} catch {
    Record-Test "POST /admin/login (Role: student_manager)" $false $_.Exception.Message
}

# 13. Test Refresh without Cookie (Negative)
try {
    $res = Invoke-WebRequest -Uri "http://localhost:8080/student/refresh" -Method GET -ErrorAction Stop
    Record-Test "GET /student/refresh (No Cookie)" $false "Expected 401 but got $($res.StatusCode)"
} catch {
    $code = $_.Exception.Response.StatusCode.value__
    Record-Test "GET /student/refresh (No Cookie)" ($code -eq 401) "Rejected with HTTP $code"
}

# 14. Test Refresh with Invalid/Tampered Cookie (Negative)
$tamperedSession = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$badCookie = New-Object System.Net.Cookie("refresh_token", "tampered.jwt.token", "/", "localhost")
$tamperedSession.Cookies.Add($badCookie)
try {
    $res = Invoke-WebRequest -Uri "http://localhost:8080/student/refresh" -Method GET -WebSession $tamperedSession -ErrorAction Stop
    Record-Test "GET /student/refresh (Tampered Cookie)" $false "Expected 401 but got $($res.StatusCode)"
} catch {
    $code = $_.Exception.Response.StatusCode.value__
    Record-Test "GET /student/refresh (Tampered Cookie)" ($code -eq 401) "Rejected with HTTP $code"
}

# 15. Clean up process
if ($proc) {
    Stop-Process -Id $proc.Id -Force
    Write-Host "`nServer stopped cleanly."
}

Write-Host "`n============================================================"
Write-Host "                    SUMMARY OF RESULTS                       "
Write-Host "============================================================"
$results | Format-Table -AutoSize
