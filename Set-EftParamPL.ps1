#############  1. Paramètres #############
$ErrorActionPreference = 'Stop'
$ini   = 'C:\DAC\APL3\eftparam.ini'
$liste = 'D:\Osiris\packages\lafonapl3\POS_Liste.txt'
$log   = 'D:\Osiris\logs\package\lafonapl3\EftParamPL.log'

New-Item -ItemType Directory -Path (Split-Path $log) -Force | Out-Null

function Log($message) {
    Add-Content $log "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $message"
}

function AjouterPL {
    $pos = $resultat.Count
    while ($pos -gt 0 -and $resultat[$pos - 1].Trim() -eq '') { $pos-- }
    $resultat.Insert($pos, $PL)
    if (-not $ancienPL) { Log "$sectionOPT : $PL ajouté" }
    elseif ($ancienPL -ne $PL) { Log "$sectionOPT : '$ancienPL' remplacé par $PL" }
}

try {
    $PCs       = Get-Content $liste | ForEach-Object { $_.Trim() }
    $dansListe = $PCs -contains $env:COMPUTERNAME
    $PL        = if ($dansListe) { 'PL=1' } else { 'PL=0' }
    Log "Début - PC $env:COMPUTERNAME -> $PL"

#############  2. Traitement #############
    $lignes     = Get-Content $ini
    $resultat   = New-Object System.Collections.Generic.List[string]
    $sectionOPT = ''
    $ancienPL   = ''
    $nbOPT      = 0
    Log "$($lignes.Count) lignes lues dans $ini"

    foreach ($ligne in $lignes) {
        if ($ligne -match '^\s*\[') {
            if ($sectionOPT) { AjouterPL }
            $sectionOPT = if ($ligne -match '^\s*\[OPT') { $ligne.Trim() } else { '' }
            if ($sectionOPT) { $nbOPT++ }
            $ancienPL   = ''
        }
        elseif ($sectionOPT -and $ligne -match '^\s*PL\s*=') {
            if ($ancienPL) { Log "$sectionOPT : doublon '$ligne' supprimé" }
            else { $ancienPL = $ligne.Trim() }
            continue
        }
        $resultat.Add($ligne)
    }
    if ($sectionOPT) { AjouterPL }
    Log "$nbOPT section(s) OPT trouvée(s)"

#############  3. Écriture #############
    Set-Content $ini $resultat.ToArray()
    Log "Fin"
}
catch {
    Log "ERREUR : $($_.Exception.Message)"
    exit 1
}
exit 0
