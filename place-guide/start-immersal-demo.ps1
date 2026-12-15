param([Parameter(Mandatory)][int]$MapId, [int]$SecondMapId, [int]$ParkingMapId)

$ErrorActionPreference = 'Stop'
$credential = Read-Host 'Pega el Developer Token de Immersal (entrada oculta)' -AsSecureString
$developerToken = [System.Net.NetworkCredential]::new('', $credential).Password
try {
    $configured = @{}
    $ids = @($ParkingMapId, $SecondMapId, $MapId) | Where-Object { $_ -gt 0 } | Select-Object -Unique
    foreach ($id in $ids) {
        $body = @{ id = $id; token = $developerToken } | ConvertTo-Json -Compress
        $result = Invoke-RestMethod -Method Post -Uri 'https://api.immersal.com/setmaptoken' -ContentType 'application/json' -Body $body -TimeoutSec 25
        if ($result.error -ne 'none' -or -not $result.accessToken) {
            throw "Immersal no generó el token para el mapa $id. Comprueba que tu cuenta sea dueña del mapa."
        }
        $mapName = if ($id -eq $MapId) { 'SalaSilla' } elseif ($id -eq $SecondMapId) { 'SalaCocina' } else { 'Cantabria · Estacionamiento' }
        $configured[$id] = @{id=$id; name=$mapName; token=$result.accessToken}
    }
} finally {
    $credential.Dispose()
    Remove-Variable developerToken, body -ErrorAction SilentlyContinue
}

$maps = @($configured[$MapId])
if ($SecondMapId) { $maps += $configured[$SecondMapId] }
if ($ParkingMapId -and $ParkingMapId -ne $MapId -and $ParkingMapId -ne $SecondMapId) { $maps += $configured[$ParkingMapId] }
$env:IMMERSAL_MAPS_JSON = ConvertTo-Json -InputObject $maps -Compress
try {
    $waitingPreview = Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
        Where-Object { $_.CommandLine -like ('*' + (Join-Path $PSScriptRoot 'serve-demo.cjs') + '*') -or
            $_.CommandLine -like ('*' + ((Join-Path $PSScriptRoot 'serve-demo.cjs') -replace '\\','/') + '*') }
    foreach ($preview in $waitingPreview) {
        Stop-Process -Id $preview.ProcessId
        Wait-Process -Id $preview.ProcessId -Timeout 5 -ErrorAction SilentlyContinue
    }
    Start-Process -FilePath (Get-Command node).Source -ArgumentList ('"{0}"' -f (Join-Path $PSScriptRoot 'serve-demo.cjs')) -WindowStyle Hidden
    Write-Host 'Se solicitó el inicio de la prueba. Vuelve al chat para verificar la conexión.'
} finally {
    Remove-Item Env:IMMERSAL_MAPS_JSON
    Remove-Variable configured, maps, result -ErrorAction SilentlyContinue
}
