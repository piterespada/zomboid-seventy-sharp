[CmdletBinding()]
param([switch]$Publish)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$assets = (Resolve-Path -LiteralPath (Join-Path $root 'public\textures')).Path
$m = Get-Content -LiteralPath (Join-Path $assets 'manifest.json') -Raw | ConvertFrom-Json
if ($m.version -ne 1 -or $m.complete -ne $true -or $m.cells.Count -ne 4161 -or $m.missingTiles -ne 0 -or (@($m.levels) -join ',') -ne '2,8') {
    throw 'Expected complete 4,161-cell manifest, zero missing sprites and levels 2,8.'
}
$allowed = @{'manifest.json'=$true; 'missing-tiles.txt'=$true; 'index.html'=$true; '_headers'=$true}
foreach ($c in $m.cells) {
    foreach ($level in $m.levels) {
        $rel = "$level\$($c.x)_$($c.y).webp"
        if ($allowed.ContainsKey($rel)) { throw "Duplicate cell: $rel" }
        $allowed[$rel] = $true
        if (-not (Test-Path -LiteralPath (Join-Path $assets $rel) -PathType Leaf)) { throw "Missing image: $rel" }
    }
}
$files = @(Get-ChildItem -LiteralPath $assets -Recurse -File)
foreach ($f in $files) {
    $rel = $f.FullName.Substring($assets.Length + 1)
    if (-not $allowed.ContainsKey($rel)) { throw "Unexpected file: $rel. Remove it from the deploy directory before continuing." }
    if ($f.Length -gt 25MB) { throw "File exceeds 25 MiB: $rel" }
}
if ($files.Count + 2 -gt 20000) { throw 'Too many static files for Workers Free.' }
$size = ($files | Measure-Object Length -Sum).Sum
Write-Host ("Verified {0} files, {1:N2} GiB, 4161 cells." -f $files.Count, ($size / 1GB))
if (-not $Publish) { Write-Host 'Validation only. Run again with -Publish after confirming rights and Workers Free.'; return }
Write-Host 'This will make the rendered map images publicly accessible. No original game packs will be uploaded.'
$approval = Read-Host 'Confirm you have the necessary rights, the project is non-commercial, and your account is Workers Free. Type PUBLICAR'
if ($approval -cne 'PUBLICAR') { Write-Host 'Cancelled.'; return }
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'texture-hosting\index.html') -Destination (Join-Path $assets 'index.html') -Force
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'texture-hosting\_headers') -Destination (Join-Path $assets '_headers') -Force
$work = Join-Path $env:TEMP 'zss-cloudflare-textures'
New-Item -ItemType Directory -Path $work -Force | Out-Null
$config = Join-Path $work 'wrangler.json'
$json = @{name='zomboid-seventy-sharp-textures';compatibility_date='2026-12-22';workers_dev=$true;assets=@{directory=$assets}} | ConvertTo-Json -Depth 5
[System.IO.File]::WriteAllText($config, $json, (New-Object System.Text.UTF8Encoding -ArgumentList $false))
Push-Location $work
try {
    & npx.cmd --yes wrangler@4.177.0 deploy --config $config
    if ($LASTEXITCODE -ne 0) { throw "Wrangler deploy failed (exit $LASTEXITCODE)." }
} finally { Pop-Location }
