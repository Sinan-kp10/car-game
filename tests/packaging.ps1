# Run from the project root after build/test. No dependency or build output is packaged.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
Add-Type -AssemblyName System.IO.Compression
$taskRoot = (Get-Location).Path
$taskZip = Join-Path $taskRoot 'TrailForge.zip'
if (Test-Path -LiteralPath $taskZip) { throw 'TrailForge.zip already exists; inspect it before replacing it.' }
$taskInputs = @('src','public','docs','tests','.gitignore','package.json','package-lock.json','tsconfig.json','vite.config.js','index.html','README.md')
$taskArchive = [IO.Compression.ZipFile]::Open($taskZip,[IO.Compression.ZipArchiveMode]::Create)
try {
  foreach ($taskInput in $taskInputs) {
    $taskItem = Get-Item -LiteralPath (Join-Path $taskRoot $taskInput)
    $taskFiles = if ($taskItem.PSIsContainer) { Get-ChildItem -LiteralPath $taskItem.FullName -Recurse -File } else { @($taskItem) }
    foreach ($taskFile in $taskFiles) {
      $taskName = $taskFile.FullName.Substring($taskRoot.Length + 1).Replace('\','/')
      if ($taskName -match '\.(zip|log)$|(^|/)\.env($|\.)') { throw "Unexpected package input: $taskName" }
      [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($taskArchive,$taskFile.FullName,$taskName,[IO.Compression.CompressionLevel]::Optimal) | Out-Null
    }
  }
} finally { $taskArchive.Dispose() }
Write-Output "Created $taskZip"
