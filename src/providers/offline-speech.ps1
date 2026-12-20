param([Parameter(Mandatory=$true)][string]$InputJson,[Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Speech
$request=Get-Content -LiteralPath $InputJson -Raw -Encoding utf8 | ConvertFrom-Json
$synth=New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
  $synth.SelectVoice($request.voice)
  $index=0
  foreach($word in $request.words){
    $wav=Join-Path $OutputDirectory ('word-'+$index+'.wav')
    $synth.SetOutputToWaveFile($wav)
    $synth.Speak([string]$word)
    $synth.SetOutputToNull()
    $index++
  }
} finally {$synth.Dispose()}
