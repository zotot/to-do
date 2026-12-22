$ErrorActionPreference = 'Stop'
$subKeyPath = 'SOFTWARE\OSIRIS\Software\Dotnet'

try {
    $kbList = @(Get-HotFix |
        Select-Object -ExpandProperty HotFixID |
        Where-Object { $_ -match '^KB\d+$' } |
        Sort-Object -Unique)

    $result = $kbList -join ' | '

    # Ecriture forcee dans la vue 64 bits du registre (comme REG ADD /reg:64 dans Install.bat)
    $hklm = [Microsoft.Win32.RegistryKey]::OpenBaseKey(
        [Microsoft.Win32.RegistryHive]::LocalMachine,
        [Microsoft.Win32.RegistryView]::Registry64)
    $key = $hklm.CreateSubKey($subKeyPath)
    try {
        $key.SetValue('KB_Installed', $result, [Microsoft.Win32.RegistryValueKind]::String)
    }
    finally {
        $key.Close()
        $hklm.Close()
    }

    Write-Output "KbToReg : $($kbList.Count) KB ecrits dans HKLM\$subKeyPath\KB_Installed"
    exit 0
}
catch {
    Write-Output "KbToReg : ERREUR - $($_.Exception.Message)"
    exit 1
}
