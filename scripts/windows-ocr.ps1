param([string]$Manifest, [string]$Output, [string]$Language = 'zh-Hans', [switch]$Probe)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
$null = [Windows.Globalization.Language,Windows.Foundation,ContentType=WindowsRuntime]
$null = [Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType,Windows.Storage.Streams,ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.SoftwareBitmap,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrResult,Windows.Foundation,ContentType=WindowsRuntime]
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
function Wait-Operation($operation, [Type]$resultType) {
    $task = $asTask.MakeGenericMethod($resultType).Invoke($null, @($operation))
    return $task.GetAwaiter().GetResult()
}
$lang = [Windows.Globalization.Language]::new($Language)
$available = @([Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages | ForEach-Object { $_.LanguageTag })
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($lang)
$info = [ordered]@{ requested=$Language; available=$available; selected=$null; maxDimension=[Windows.Media.Ocr.OcrEngine]::MaxImageDimension }
if ($null -ne $engine) { $info.selected = $engine.RecognizerLanguage.LanguageTag }
if ($Probe) { $info | ConvertTo-Json -Depth 5 -Compress; exit 0 }
if (!$Manifest -or !$Output) { throw 'Manifest and Output are required.' }
$rows = ConvertFrom-Json -InputObject (Get-Content -LiteralPath $Manifest -Raw -Encoding UTF8)
$results = @(foreach ($row in $rows) {
    $stream = $null; $bitmap = $null
    try {
        if ($null -eq $engine) { throw "Requested OCR language is unavailable: $Language" }
        $file = Wait-Operation ([Windows.Storage.StorageFile]::GetFileFromPathAsync([string]$row.path)) ([Windows.Storage.StorageFile])
        $stream = Wait-Operation ($file.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
        $decoder = Wait-Operation ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
        $bitmap = Wait-Operation ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
        $result = Wait-Operation ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
        $lines = @($result.Lines | ForEach-Object { $_.Text })
        $status = if ($lines.Count) { 'read' } else { 'empty' }
        [ordered]@{ id=$row.id; page=$row.page; status=$status; text=($lines -join "`n") }
    } catch {
        [ordered]@{ id=$row.id; page=$row.page; status='failed'; text=''; reason=$_.Exception.Message }
    } finally {
        if ($null -ne $bitmap) { $bitmap.Dispose() }; if ($null -ne $stream) { $stream.Dispose() }
    }
})
if (Test-Path -LiteralPath $Output) { throw 'OCR output already exists.' }
[IO.File]::WriteAllText($Output, ([ordered]@{engine=$info; pages=$results} | ConvertTo-Json -Depth 6), (New-Object Text.UTF8Encoding($false)))
