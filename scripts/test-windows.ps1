# Paleidžia PALEISTI.bat kaip žmogus, patikrina svetainę, uždaro langą ir paleidžia dar kartą.
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force node | Out-Null
Copy-Item (Get-Command node).Source node\node.exe
function Start-Site($log) {
  $p = Start-Process cmd.exe -ArgumentList '/c', 'PALEISTI.bat' -RedirectStandardOutput $log -PassThru
  for ($i = 0; $i -lt 90; $i++) {
    Start-Sleep 2
    try { if ((Invoke-WebRequest http://localhost:4000/api/health/ready -TimeoutSec 3).StatusCode -eq 200) { return $p } } catch {}
    if ($p.HasExited) { break }
  }
  Get-Content $log -Encoding utf8
  throw 'Svetainė nepasileido.'
}
function Get-Total { (Invoke-RestMethod http://localhost:4000/api/listings).total }
$p = Start-Site first.log
Get-Content first.log -Encoding utf8
$n = Get-Total
if ($n -lt 10) { throw "Pavyzdinių skelbimų per mažai: $n" }
if ((Invoke-WebRequest http://localhost:4000/).Content -notmatch 'SKELBORA') { throw 'Pradžia tuščia.' }
if (-not (Test-Path (Join-Path $env:SKELBORA_DATA 'PRISIJUNGIMAS.txt'))) { throw 'Nėra prisijungimų failo.' }
Write-Host "1. PALEISTI.bat veikia, skelbimų: $n"
# Žmogus tiesiog uždaro langą: programa nutraukiama staiga.
taskkill /PID $p.Id /T /F | Out-Null
Start-Sleep 3
$p = Start-Site second.log
Get-Content second.log -Encoding utf8
if ((Get-Total) -ne $n) { throw 'Paleidus antrą kartą dingo duomenys.' }
Write-Host '2. Staiga uždarius ir vėl paleidus, duomenys liko.'
taskkill /PID $p.Id /T /F | Out-Null
Get-Process postgres -ErrorAction SilentlyContinue | Stop-Process -Force
Remove-Item -Recurse -Force node, first.log, second.log -ErrorAction SilentlyContinue
exit 0
