# ### 1. Paramètres #############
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
    Log "$sectionOPT : $PL ajouté"
}

try {
    $PCs       = Get-Content $liste | ForEach-Object { $_.Trim() }
    $dansListe = $PCs -contains $env:COMPUTERNAME
    $PL        = if ($dansListe) { 'PL=1' } else { 'PL=0' }
    Log "Début - PC $env:COMPUTERNAME -> $PL"

# ### 2. Traitement #############
    $lignes     = Get-Content $ini
    $resultat   = New-Object System.Collections.Generic.List[string]
    $sectionOPT = ''
    $PLExiste   = $false
    $nbOPT      = 0
    Log "$($lignes.Count) lignes lues dans $ini"

    foreach ($ligne in $lignes) {
        if ($ligne -match '^\s*\[') {
            if ($sectionOPT -and -not $PLExiste) { AjouterPL }
            $sectionOPT = if ($ligne -match '^\s*\[OPT') { $ligne.Trim() } else { '' }
            if ($sectionOPT) { $nbOPT++ }
            $PLExiste   = $false
        }
        elseif ($sectionOPT -and $ligne -match '^\s*PL\s*=') {
            if ($PLExiste) { Log "$sectionOPT : doublon '$ligne' supprimé"; continue }
            $PLExiste = $true
            if ($ligne.Trim() -ne $PL) { Log "$sectionOPT : '$ligne' remplacé par $PL"; $ligne = $PL }
        }
        $resultat.Add($ligne)
    }
    if ($sectionOPT -and -not $PLExiste) { AjouterPL }
    Log "$nbOPT section(s) OPT trouvée(s)"

# ### 3. Écriture #############
    Set-Content $ini $resultat.ToArray()
    Log "Fin"
}
catch {
    Log "ERREUR : $($_.Exception.Message)"
    exit 1
}
exit 0
