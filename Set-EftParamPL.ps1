# ### 1. Paramètres #############
$ErrorActionPreference = 'Stop'
$ini   = 'C:\DAC\APL3\eftparam.ini'
$liste = 'D:\Osiris\package\lafonapl3\POS_Liste.txt'
$log   = 'D:\Osiris\logs\package\lafonapl3\EftParamPL.log'

New-Item -ItemType Directory -Path (Split-Path $log) -Force | Out-Null

function Log($message) {
    Add-Content $log "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $message"
}

try {
    $PCs       = Get-Content $liste | ForEach-Object { $_.Trim() }
    $dansListe = $PCs -contains $env:COMPUTERNAME
    $PL        = if ($dansListe) { 'PL=1' } else { 'PL=0' }
    Log "Début - PC $env:COMPUTERNAME -> $PL"

# ### 2. Traitement #############
    $lignes     = Get-Content $ini
    $resultat   = @()
    $sectionOPT = ''
    $PLExiste   = $false
    $nbOPT      = 0
    Log "$($lignes.Count) lignes lues dans $ini"

    foreach ($ligne in $lignes) {
        if ($ligne -match '^\s*\[') {
            if ($sectionOPT -and -not $PLExiste) {
                if ($resultat[-1].Trim() -eq '') { $resultat[-1] = $PL; $resultat += '' } else { $resultat += $PL }
                Log "$sectionOPT : $PL ajouté"
            }
            $sectionOPT = if ($ligne -match '^\s*\[OPT') { $ligne.Trim() } else { '' }
            if ($sectionOPT) { $nbOPT++ }
            $PLExiste   = $false
        }
        elseif ($sectionOPT -and $ligne -match '^\s*PL\s*=') {
            if ($PLExiste) { Log "$sectionOPT : doublon '$ligne' supprimé"; continue }
            $PLExiste = $true
            if ($ligne.Trim() -ne $PL) { Log "$sectionOPT : '$ligne' remplacé par $PL"; $ligne = $PL }
        }
        $resultat += $ligne
    }
    if ($sectionOPT -and -not $PLExiste) { $resultat += $PL; Log "$sectionOPT : $PL ajouté" }
    Log "$nbOPT section(s) OPT trouvée(s)"

# ### 3. Écriture #############
    Set-Content $ini $resultat
    Log "Fin"
}
catch {
    Log "ERREUR : $($_.Exception.Message)"
    exit 1
}
exit 0
