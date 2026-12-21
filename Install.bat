@echo off
REM ######################################################################################################
REM #
REM #	name: 			Install.bat
REM #
REM #	author:			OSIRIS TEAM
REM #	version:		1000
REM #	Release:		Update
REM #	date:			2026, 30th of September
REM #	description:	This script performs to install Dotnet (KB5137289 - NDP 4.8)
REM #
REM ######################################################################################################

SET VERSION=1000
SET PACKAGENAME=Dotnet

REM Horodatage du log (les espaces avant 10h sont remplaces par des 0)
SET "TS=%date:~0,2%-%date:~3,2%-%date:~6,4%_%time:~0,2%-%time:~3,2%-%time:~6,2%"
SET "TS=%TS: =0%"
SET LOGFILE="D:\OSIRIS\LOGS\PACKAGES\%PACKAGENAME%\Install_%TS%.txt"

IF NOT EXIST "D:\OSIRIS\LOGS\PACKAGES\%PACKAGENAME%\" MD "D:\OSIRIS\LOGS\PACKAGES\%PACKAGENAME%\"
IF NOT EXIST "D:\OSIRIS\PACKAGES\%PACKAGENAME%\" MD "D:\OSIRIS\PACKAGES\%PACKAGENAME%\"

SET "NOW=%DATE%_%TIME:~0,5%"
SET "NOW=%NOW: =0%"
SET REGOPT=/reg:64
SET "SCRIPTPATH=%~f0"

REM #########################################################
REM Check if this install.bat is already running
SET "PSCHECK=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
IF EXIST "%SystemRoot%\SysNative\WindowsPowerShell\v1.0\powershell.exe" SET "PSCHECK=%SystemRoot%\SysNative\WindowsPowerShell\v1.0\powershell.exe"
SET "NB=0"
FOR /F %%N IN ('%PSCHECK% -NoProfile -ExecutionPolicy Bypass -Command "$p=$env:SCRIPTPATH.ToLower(); $all=@(Get-CimInstance Win32_Process); $h=@{}; foreach($x in $all){$h[[int]$x.ProcessId]=$x}; $anc=@{}; $id=$PID; while($h.ContainsKey($id) -and -not $anc.ContainsKey($id)){$anc[$id]=1; $id=[int]$h[$id].ParentProcessId}; @($all | Where-Object { $_.Name -eq 'cmd.exe' -and -not $anc.ContainsKey([int]$_.ProcessId) -and $_.CommandLine -and $_.CommandLine.ToLower().Contains($p) }).Count"') DO SET "NB=%%N"
IF %NB% GEQ 1 (
    ECHO %DATE% - %TIME% WARNING: %PACKAGENAME% already running ^(%NB% other instance^) - exiting without action >> %LOGFILE% 2>&1
    EXIT
)

D:
CD /D "D:\Osiris\Packages\%PACKAGENAME%"

REM ################################################
REM START Update
ECHO ################################################### >> %LOGFILE% 2>&1
ECHO INSTALL %PACKAGENAME% VERSION %VERSION% STARTED ON %DATE% - %TIME% >> %LOGFILE% 2>&1
ECHO No other instance of %SCRIPTPATH% running >> %LOGFILE% 2>&1

REM #########################################################
REM Getting current architecture (OS reel, meme si cmd est en 32 bits)
REM #########################################################

ECHO Processor Architecture : %PROCESSOR_ARCHITECTURE% / W6432 : %PROCESSOR_ARCHITEW6432% >> %LOGFILE% 2>&1
IF /I "%PROCESSOR_ARCHITEW6432%" EQU "AMD64" GOTO X64_FROM_X86
IF /I "%PROCESSOR_ARCHITECTURE%" EQU "AMD64" GOTO X64_ARCHITECTURE
IF /I "%PROCESSOR_ARCHITECTURE%" EQU "x86" GOTO X86_ARCHITECTURE
GOTO UNKNOWN_ARCHITECTURE

:X64_ARCHITECTURE
ECHO X64 Architecture detected (64-bit process) >> %LOGFILE% 2>&1
SET "SYSDIR=%SystemRoot%\System32"
GOTO SET_BINARIES

:X64_FROM_X86
ECHO X64 Architecture detected (32-bit process, using SysNative) >> %LOGFILE% 2>&1
SET "SYSDIR=%SystemRoot%\SysNative"
GOTO SET_BINARIES

:X86_ARCHITECTURE
ECHO X86 Architecture detected >> %LOGFILE% 2>&1
ECHO ERROR: KB5137289 is an x64 package, unable to install on x86 OS >> %LOGFILE% 2>&1
GOTO END

:UNKNOWN_ARCHITECTURE
ECHO Architecture is Unknown >> %LOGFILE% 2>&1
ECHO Unable to start that package from unknown architecture >> %LOGFILE% 2>&1
GOTO END

:SET_BINARIES
SET "POWERSHELLBIN=%SYSDIR%\WindowsPowerShell\v1.0\powershell.exe"
SET "WUSABIN=%SYSDIR%\wusa.exe"
ECHO Powershell binary set to %POWERSHELLBIN% >> %LOGFILE% 2>&1

REM ################################################
REM Managing current user context
REM ################################################
:CURRENTUSER_DEF
ECHO Getting current user context >> %LOGFILE% 2>&1
IF /I "%USERNAME%" EQU "Administrator" GOTO ADMIN_SESSION
IF /I "%USERNAME%" EQU "Caissier" GOTO CASHIER_SESSION
IF /I "%USERNAME%" EQU "%COMPUTERNAME%$" GOTO LOCALSYSTEM_SESSION
GOTO UNKNOWN_SESSION

:ADMIN_SESSION
ECHO Administrator session detected >> %LOGFILE% 2>&1
GOTO GOAHEAD_IN_ADMIN

:CASHIER_SESSION
ECHO Cashier session detected >> %LOGFILE% 2>&1
ECHO Starting batch with Admin rights >> %LOGFILE% 2>&1
ECHO Running %POWERSHELLBIN% -file D:\Osiris\Software\SiteAssist\site\backend\ps\WINDOWS_StartCmdAsAdmin-Minimize.ps1 "%~f0" >> %LOGFILE% 2>&1
"%POWERSHELLBIN%" -ExecutionPolicy Bypass -file D:\Osiris\Software\SiteAssist\site\backend\ps\WINDOWS_StartCmdAsAdmin-Minimize.ps1 "%~f0"
EXIT

:LOCALSYSTEM_SESSION
ECHO LocalSystem session detected >> %LOGFILE% 2>&1
ECHO Unable to start that package from localSystem >> %LOGFILE% 2>&1
GOTO END

:UNKNOWN_SESSION
ECHO ERROR: Unknown session detected >> %LOGFILE% 2>&1
ECHO Unable to start that package from unknown session >> %LOGFILE% 2>&1
GOTO END

:GOAHEAD_IN_ADMIN
ECHO Going ahead with admin rights >> %LOGFILE% 2>&1

REM ######################################################################################################
REM # Installation package script
REM ######################################################################################################

setlocal enabledelayedexpansion

set "KB=KB5137289"
set "msu=windows10.0-kb5137289-x64-ndp48_5d3b4f017d57280abb45c0854871a2cf447a75b4.msu"
set "install=install.bat"
set "ps1script=KbToReg.ps1"
set "Posupdate=Posupdate.bat"

set "folder_KB=D:\Osiris\Packages\%PACKAGENAME%\Sources"

if not exist "%folder_KB%\" GOTO Prerequis
CD /D "%folder_KB%"

echo %DATE% - %TIME% : >> %LOGFILE% 2>&1

REM Liste des fichiers/dossiers a garder
set KEEP="%install%" "%ps1script%" "%Posupdate%" "%msu%"

echo Suppression des anciens fichiers et dossiers KB >> %LOGFILE% 2>&1
echo Contenu de %folder_KB% avant nettoyage : >> %LOGFILE% 2>&1
dir /b "%folder_KB%" >> %LOGFILE% 2>&1

REM SUPPRESSION DES FICHIERS
for /f "usebackq delims=" %%F in (`dir /b /a:-d "%folder_KB%"`) do (
    set "OK="
    for %%K in (%KEEP%) do (
        if /I "%%F"=="%%~K" set "OK=1"
    )
    if not defined OK (
        echo Suppression fichier : %%F >> %LOGFILE% 2>&1
        del /f /q "%folder_KB%\%%F" >> %LOGFILE% 2>&1
    )
)

REM SUPPRESSION DES DOSSIERS
for /f "usebackq delims=" %%D in (`dir /b /a:d "%folder_KB%"`) do (
    set "OK="
    for %%K in (%KEEP%) do (
        if /I "%%D"=="%%~K" set "OK=1"
    )
    if not defined OK (
        echo Suppression dossier : %%D >> %LOGFILE% 2>&1
        rmdir /s /q "%folder_KB%\%%D" >> %LOGFILE% 2>&1
    )
)

IF NOT EXIST "%folder_KB%\%msu%" GOTO Prerequis

REM ######################################################################################################
REM Installation
REM ######################################################################################################
echo %DATE% - %TIME% : Installation de %msu% >> %LOGFILE% 2>&1
start "" /wait "%WUSABIN%" "%folder_KB%\%msu%" /quiet /norestart
set "RC=!ERRORLEVEL!"
echo Code retour wusa : !RC! >> %LOGFILE% 2>&1
if "!RC!"=="0"           echo =^> Installation reussie >> %LOGFILE% 2>&1
if "!RC!"=="3010"        echo =^> Installation reussie, redemarrage requis >> %LOGFILE% 2>&1
if "!RC!"=="2359302"     echo =^> Mise a jour deja installee >> %LOGFILE% 2>&1
if "!RC!"=="-2145124329" echo =^> Mise a jour non applicable sur ce systeme >> %LOGFILE% 2>&1

timeout /t 20 /nobreak >nul

REM ######################################################################################################
REM Verification via le registre (Component Based Servicing + cle .NET Updates)
REM ######################################################################################################
set "KB_installed=0"
set "KB_pending=0"
set "CBSKEY=HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\Packages"
set "NETUPDKEY=HKLM\SOFTWARE\Microsoft\Updates"

echo %DATE% - %TIME% : Check de la mise a jour %KB% via le registre >> %LOGFILE% 2>&1

REM 1) Paquets CBS : Package_for_KB5137289~... avec CurrentState
REM    0x70 = installe, 0x80 = installe permanent, 0x60 = en attente de redemarrage
for /f "delims=" %%K in ('reg query "%CBSKEY%" /f "%KB%" /k %REGOPT% 2^>nul ^| findstr /i /c:"Package_for_%KB%"') do (
    for /f "tokens=3" %%S in ('reg query "%%K" /v CurrentState %REGOPT% 2^>nul ^| findstr /i "CurrentState"') do (
        echo Paquet CBS trouve : %%~nxK - CurrentState=%%S >> %LOGFILE% 2>&1
        if /i "%%S"=="0x70" set "KB_installed=4"
        if /i "%%S"=="0x80" set "KB_installed=4"
        if /i "%%S"=="0x60" set "KB_pending=1"
    )
)

REM 2) Repli : ancienne cle .NET Updates (HKLM\SOFTWARE\Microsoft\Updates\Microsoft .NET Framework 4.8\...)
if "!KB_installed!"=="0" (
    reg query "%NETUPDKEY%" /s /f "%KB%" /k %REGOPT% 2>nul | findstr /i /c:"%KB%" >nul
    if !ERRORLEVEL! EQU 0 (
        echo %KB% trouve sous %NETUPDKEY% >> %LOGFILE% 2>&1
        set "KB_installed=4"
    )
)

REM Version .NET installee (pour info)
for /f "tokens=3" %%R in ('reg query "HKLM\SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full" /v Release %REGOPT% 2^>nul ^| findstr /i "Release"') do (
    echo .NET Framework 4.x Release = %%R >> %LOGFILE% 2>&1
)

if "!KB_installed!"=="4" (
    echo La mise a jour %KB% est installee sur ce systeme. >> %LOGFILE% 2>&1
) else if "!KB_pending!"=="1" (
    echo La mise a jour %KB% est en attente de redemarrage. >> %LOGFILE% 2>&1
) else (
    echo La mise a jour %KB% n'est pas installee sur ce systeme. >> %LOGFILE% 2>&1
)

:SUCCEED
ECHO Setting up Version Key >> %LOGFILE% 2>&1
REG ADD "HKLM\SOFTWARE\Osiris\Software\%PACKAGENAME%" /v Version /t REG_SZ /d "%VERSION%" /f %REGOPT% >> %LOGFILE% 2>&1
REG ADD "HKLM\SOFTWARE\Osiris\Software\%PACKAGENAME%" /v PackageInstallTime /t REG_SZ /d "%NOW%" /f %REGOPT% >> %LOGFILE% 2>&1
REG ADD "HKLM\SOFTWARE\Osiris\Software\%PACKAGENAME%" /v PackageInstallStatus /t REG_SZ /d "!KB_installed!" /f %REGOPT% >> %LOGFILE% 2>&1

if exist "%folder_KB%\%ps1script%" (
    "%POWERSHELLBIN%" -NoProfile -ExecutionPolicy Bypass -File "%folder_KB%\%ps1script%" >> %LOGFILE% 2>&1
    echo Code retour KbToReg : !ERRORLEVEL! >> %LOGFILE% 2>&1
)

GOTO END

:Prerequis
echo Fichier %msu% ou dossier %folder_KB% introuvable >> %LOGFILE% 2>&1
ECHO Setting up Version Key >> %LOGFILE% 2>&1
REG ADD "HKLM\SOFTWARE\Osiris\Software\%PACKAGENAME%" /v Version /t REG_SZ /d "PrerequisError" /f %REGOPT% >> %LOGFILE% 2>&1
REG ADD "HKLM\SOFTWARE\Osiris\Software\%PACKAGENAME%" /v PackageInstallTime /t REG_SZ /d "%NOW%" /f %REGOPT% >> %LOGFILE% 2>&1
GOTO END

:END
echo %DATE% - %TIME% : >> %LOGFILE% 2>&1
ECHO Installation finished >> %LOGFILE% 2>&1
REM ######################################################################################################
Exit
