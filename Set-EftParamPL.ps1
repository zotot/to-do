# ### 1. Paramètres #############
$ini   = 'C:\DAC\APL3\eftparam.ini'
$liste = Get-Content 'D:\Osiris\package\lafonapl3\POS_Liste.txt'

$PL = if ($liste -contains $env:COMPUTERNAME) { 'PL=1' } else { 'PL=0' }

# ### 2. Traitement #############
$resultat = @()
$dansOpt  = $false
$aDejaPL  = $false

foreach ($ligne in Get-Content $ini) {
    if ($ligne -match '^\[') {
        if ($dansOpt -and -not $aDejaPL) {
            if ($resultat[-1] -eq '') { $resultat[-1] = $PL; $resultat += '' } else { $resultat += $PL }
        }
        $dansOpt = $ligne -match '^\[OPT_'
        $aDejaPL = $false
    }
    elseif ($dansOpt -and $ligne -match '^PL=') { $aDejaPL = $true }
    $resultat += $ligne
}
if ($dansOpt -and -not $aDejaPL) { $resultat += $PL }

# ### 3. Écriture #############
Set-Content $ini $resultat
