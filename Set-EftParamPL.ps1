#############  1. Paramètres #############
$ErrorActionPreference = 'Stop'
$ini   = 'C:\DAC\APL3\eftparam.ini'
$liste = 'D:\Osiris\packages\lafonapl3\POS_Liste.txt'
$log   = 'D:\Osiris\logs\package\lafonapl3\EftParamPL.log'

New-Item -ItemType Directory -Path (Split-Path $log) -Force | Out-Null

function Log($message) {
    Add-Content $log "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $message"
}

function TraiterBloc($bloc) {
    if ($bloc.Count -eq 0) { return }
    $nom = "$($bloc[0])".Trim()
    if ($nom -notmatch '^\[OPT') { return $bloc }

    $terminalID = ''
    foreach ($l in $bloc) { if ($l -match '^\s*TERMINAL_ID\s*=\s*(.*?)\s*$') { $terminalID = $matches[1] } }

    if ($terminalIDs -notcontains $terminalID) {
        Log "$nom : TERMINAL_ID $terminalID absent de la liste, rien modifié"
        return $bloc
    }

    $anciensPL = @($bloc | Where-Object { $_ -match '^\s*PL\s*=' })
    $lignes    = New-Object System.Collections.Generic.List[string]
    $bloc | Where-Object { $_ -notmatch '^\s*PL\s*=' } | ForEach-Object { $lignes.Add($_) }

    $pos = $lignes.Count
    while ($pos -gt 1 -and $lignes[$pos - 1].Trim() -eq '') { $pos-- }
    $lignes.Insert($pos, 'PL=1')

    if ($anciensPL.Count -eq 0) { Log "$nom : TERMINAL_ID $terminalID -> PL=1 ajouté" }
    elseif ($anciensPL.Count -gt 1 -or $anciensPL[0].Trim() -ne 'PL=1') { Log "$nom : TERMINAL_ID $terminalID -> '$($anciensPL -join ', ')' remplacé par PL=1" }
    return $lignes
}

try {
    $terminalIDs = Get-Content $liste | ForEach-Object { $_.Trim() } | Where-Object { $_ }
    Log "Début - $($terminalIDs.Count) TERMINAL_ID dans la liste"

#############  2. Traitement #############
    $resultat = @()
    $bloc     = @()

    foreach ($ligne in Get-Content $ini) {
        if ($ligne -match '^\s*\[') {
            $resultat += @(TraiterBloc $bloc)
            $bloc = @()
        }
        $bloc += $ligne
    }
    $resultat += @(TraiterBloc $bloc)

#############  3. Écriture #############
    Set-Content $ini $resultat
    Log "Fin"
}
catch {
    Log "ERREUR : $($_.Exception.Message)"
    exit 1
}
exit 0
