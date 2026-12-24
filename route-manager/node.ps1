$ErrorActionPreference='Stop'
$path=Join-Path $PSScriptRoot '.venv/node.exe'
Invoke-WebRequest -Uri 'https://nodejs.org/dist/v22.16.0/win-x64/node.exe' -OutFile "$path.download"
if ((Get-FileHash "$path.download").Hash -ne 'C5FF4C736112DD483C750FD4149D30C8A116DB1A49B8B3EC88BE4B65E6C86C19'){throw 'Runtime checksum mismatch'}
Move-Item -LiteralPath "$path.download" -Destination $path -Force
