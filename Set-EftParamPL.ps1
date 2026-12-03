# ### 1. Paramètres #############
$ini   = 'C:\DAC\APL3\eftparam.ini'
$liste = Get-Content 'D:\Osiris\package\lafonapl3\POS_Liste.txt'
$log   = 'D:\Osiris\logs\package\lafonapl3\EftParamPL.log'

New-Item -ItemType Directory -Path (Split-Path $log) -Force | Out-Null

function Log($message) {
    Add-Content $log "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $message"
}

$PL = if ($liste -contains $env:COMPUTERNAME) { 'PL=1' } else { 'PL=0' }
Log "Début - PC $env:COMPUTERNAME -> $PL"

# ### 2. Traitement #############
$resultat   = @()
$sectionOPT = ''
$PLExiste   = $false

foreach ($ligne in Get-Content $ini) {
    if ($ligne -match '^\[') {
        if ($sectionOPT -and -not $PLExiste) {
            if ($resultat[-1] -eq '') { $resultat[-1] = $PL; $resultat += '' } else { $resultat += $PL }
            Log "$sectionOPT : $PL ajouté"
        }
        elseif ($sectionOPT) { Log "$sectionOPT : PL déjà présent, rien modifié" }
        $sectionOPT = if ($ligne -match '^\[OPT_') { $ligne.Trim() } else { '' }
        $PLExiste   = $false
    }
    elseif ($sectionOPT -and $ligne -match '^PL=') { $PLExiste = $true }
    $resultat += $ligne
}
if ($sectionOPT -and -not $PLExiste) { $resultat += $PL; Log "$sectionOPT : $PL ajouté" }
elseif ($sectionOPT) { Log "$sectionOPT : PL déjà présent, rien modifié" }

# ### 3. Écriture #############
Set-Content $ini $resultat
Log "Fin"
