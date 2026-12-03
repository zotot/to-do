param(
    [string]  $IniPath  = (Join-Path $PSScriptRoot 'eftparam.ini'),
    [string]  $ListePC  = (Join-Path $PSScriptRoot 'liste_pc.txt'),
    [string[]]$PCs,
    [string]  $NomPC    = $env:COMPUTERNAME
)

# ### 1. Liste des PC #############
if (-not $PCs) {
    if (-not (Test-Path $ListePC)) { throw "Liste des PC introuvable : $ListePC" }
    $PCs = Get-Content $ListePC
}
$PCs = $PCs | ForEach-Object { $_.Trim() } | Where-Object { $_ -and -not $_.StartsWith('#') }

$valeurPL = if ($PCs -contains $NomPC) { 1 } else { 0 }
Write-Host "PC '$NomPC' -> PL=$valeurPL"

# ### 2. Lecture du fichier en conservant son encodage #############
if (-not (Test-Path $IniPath)) { throw "Fichier introuvable : $IniPath" }
$IniPath = (Resolve-Path $IniPath).Path

$reader   = New-Object System.IO.StreamReader($IniPath, [System.Text.Encoding]::Default, $true)
$contenu  = $reader.ReadToEnd()
$encodage = $reader.CurrentEncoding
$reader.Close()

$lignes = $contenu -split "\r?\n"
if ($lignes.Count -gt 0 -and $lignes[-1] -eq '') { $lignes = $lignes[0..($lignes.Count - 2)] }

# ### 3. Traitement #############
$resultat   = New-Object System.Collections.Generic.List[string]
$dansOpt    = $false
$nbSections = 0

function Fermer-Section {
    $pos = $resultat.Count
    while ($pos -gt 0 -and $resultat[$pos - 1].Trim() -eq '') { $pos-- }
    $resultat.Insert($pos, "PL=$valeurPL")
}

foreach ($ligne in $lignes) {
    $t = $ligne.Trim()

    if ($t -match '^\[.*\]$') {
        if ($dansOpt) { Fermer-Section }
        $dansOpt = $t -match '^\[OPT_[^\]]*\]$'
        if ($dansOpt) { $nbSections++ }
        $resultat.Add($ligne)
        continue
    }

    if ($dansOpt -and $t -match '^PL\s*=') { continue }

    $resultat.Add($ligne)
}
if ($dansOpt) { Fermer-Section }

# ### 4. Sauvegarde + écriture #############
Copy-Item $IniPath "$IniPath.bak" -Force
[System.IO.File]::WriteAllText($IniPath, (($resultat -join "`r`n") + "`r`n"), $encodage)

Write-Host "$nbSections section(s) [OPT_X] mise(s) à jour dans $IniPath (sauvegarde : $IniPath.bak)"
