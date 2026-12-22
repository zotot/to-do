@echo off
REM ######################################################################################################
REM #
REM #	name: 			Install.bat
REM #
REM #	author:			OSIRIS TEAM
REM #	version:		1000
REM #	Release:		Update
REM #	date:			2026, 30th of September
REM #	description:	This script performs to install Dotnet
REM #
REM ######################################################################################################

SET VERSION=1000
SET PACKAGENAME=Dotnet
SET LOGFILE="D:\OSIRIS\LOGS\PACKAGES\%PACKAGENAME%\Install_%date:~0,2%-%date:~3,2%-%date:~6,4%_%time:~0,2%-%time:~3,2%-%time:~6,2%.txt"
IF NOT EXIST D:\OSIRIS\LOGS\PACKAGES\%PACKAGENAME%\ MD D:\OSIRIS\LOGS\PACKAGES\%PACKAGENAME%\
IF NOT EXIST D:\OSIRIS\PACKAGES\%PACKAGENAME%\ MD D:\OSIRIS\PACKAGES\%PACKAGENAME%\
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

IF NOT EXIST D:\OSIRIS\LOGS\PACKAGES\%PACKAGENAME%\ MD D:\OSIRIS\LOGS\PACKAGES\%PACKAGENAME%\
IF NOT EXIST D:\OSIRIS\PACKAGES\%PACKAGENAME%\ MD D:\OSIRIS\PACKAGES\%PACKAGENAME%\

D:
CD D:\Osiris\Packages\%PACKAGENAME%

REM ################################################
REM START Update
ECHO ################################################### >> %LOGFILE% 2>&1
ECHO INSTALL %PACKAGENAME% VERSION %VERSION% STARTED ON %DATE% - %TIME% >> %LOGFILE% 2>&1
ECHO No other instance of %SCRIPTPATH% running >> %LOGFILE% 2>&1

REM #########################################################
REM Getting current architecture
REM #########################################################

ECHO Processor Architecture : %PROCESSOR_ARCHITECTURE% >> %LOGFILE% 2>&1
IF /I "%PROCESSOR_ARCHITECTURE%" EQU "AMD64" GOTO X64_ARCHITECTURE
IF /I "%PROCESSOR_ARCHITECTURE%" EQU "x86" GOTO X86_ARCHITECTURE
GOTO UNKNOWN_ARCHITECTURE

:X64_ARCHITECTURE
ECHO X64 Architecture detected >> %LOGFILE% 2>&1
ECHO Powershell binary set to C:\Windows\System32\WindowsPowershell\V1.0\Powershell.exe >> %LOGFILE% 2>&1
SET POWERSHELLBIN=C:\Windows\System32\WindowsPowershell\V1.0\Powershell.exe
GOTO CURRENTUSER_DEF

:X86_ARCHITECTURE
ECHO X86 Architecture detected >> %LOGFILE% 2>&1
ECHO Powershell binary set to C:\Windows\SysNative\WindowsPowershell\V1.0\Powershell.exe >> %LOGFILE% 2>&1
SET POWERSHELLBIN=C:\Windows\SysNative\WindowsPowershell\V1.0\Powershell.exe
GOTO CURRENTUSER_DEF

:UNKNOWN_ARCHITECTURE
ECHO Architecture is Unknown >> %LOGFILE% 2>&1
ECHO Unable to start that package from unknown architecture  >> %LOGFILE% 2>&1
GOTO END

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
ECHO Running %POWERSHELLBIN% -file D:\Osiris\Software\SiteAssist\site\backend\ps\WINDOWS_StartCmdAsAdmin-Minimize.ps1 %0 >> %LOGFILE% 2>&1
%POWERSHELLBIN% -file D:\Osiris\Software\SiteAssist\site\backend\ps\WINDOWS_StartCmdAsAdmin-Minimize.ps1 "%0"
EXIT

:LOCALSYSTEM_SESSION
ECHO LocalSystem session detected >> %LOGFILE% 2>&1
ECHO Unable to start that package from localSystem  >> %LOGFILE% 2>&1
GOTO END

:UNKNOWN_SESSION
ECHO ERROR: Unknown session detected >> %LOGFILE% 2>&1
ECHO Unable to start that package from unknown session  >> %LOGFILE% 2>&1
GOTO END

:GOAHEAD_IN_ADMIN
ECHO Going ahead with admin rights >> %LOGFILE% 2>&1

REM ######################################################################################################
REM # Installation package script
REM ######################################################################################################

D:
CD D:\Osiris\Packages\%PACKAGENAME%\Sources

REM ######################################################################################################
echo %DATE% - %TIME% : >> %LOGFILE% 2>&1
REM ######################################################################################################

setlocal enabledelayedexpansion

set "msu=windows10.0-kb5137289-x64-ndp48_5d3b4f017d57280abb45c0854871a2cf447a75b4.msu"
set "install=install.bat"
set "ps1script=KbToReg.ps1"
set "Posupdate=Posupdate.bat"

set "folder_KB=D:\Osiris\Packages\%PACKAGENAME%\Sources"

REM Liste des fichiers/dossiers à garder
set KEEP="%install%" "%ps1script%" "%Posupdate%" "%msu%"

if not exist "%folder_KB%" GOTO Prerequis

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
        del /q "%folder_KB%\%%F" >> %LOGFILE% 2>&1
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

echo Installation de la mise à jour en cours... >> %LOGFILE% 2>&1
echo Installation de %msu%... >> %LOGFILE% 2>&1
start "" /wait wusa.exe "%folder_KB%\%msu%" /quiet /norestart
set "RC=!ERRORLEVEL!"
call :WUSA_RESULT !RC!
echo Code retour wusa : !RC! - !RCMSG! >> %LOGFILE% 2>&1
if "!RCOK!"=="1" GOTO SUCCEED
GOTO INSTALL_ERROR

:SUCCEED
ECHO Setting up Version Key >> %LOGFILE% 2>&1
REG ADD "HKLM\SOFTWARE\Osiris\Software\%PACKAGENAME%" /v Version /t REG_SZ /d %VERSION% /f %REGOPT% >> %LOGFILE% 2>&1
REG ADD "HKLM\SOFTWARE\Osiris\Software\%PackageName%" /v PackageInstallTime /t Reg_sz /d %NOW% %REGOPT% /f >> %LOGFILE% 2>&1
REG ADD "HKLM\SOFTWARE\Osiris\Software\%PACKAGENAME%" /v PackageInstallStatus /t REG_SZ /d "!RC!" /f %REGOPT% >> %LOGFILE% 2>&1

call powershell -ExecutionPolicy Bypass -File "%folder_KB%\%ps1script%" >> %LOGFILE% 2>&1

GOTO END

:INSTALL_ERROR
echo ERREUR : echec de l'installation de %msu% ^(code !RC! - !RCMSG!^) >> %LOGFILE% 2>&1
ECHO Setting up Version Key >> %LOGFILE% 2>&1
REG ADD "HKLM\SOFTWARE\Osiris\Software\%PACKAGENAME%" /v Version /t REG_SZ /d "InstallError" /f %REGOPT% >> %LOGFILE% 2>&1
REG ADD "HKLM\SOFTWARE\Osiris\Software\%PackageName%" /v PackageInstallTime /t Reg_sz /d %NOW% %REGOPT% /f >> %LOGFILE% 2>&1
REG ADD "HKLM\SOFTWARE\Osiris\Software\%PACKAGENAME%" /v PackageInstallStatus /t REG_SZ /d "!RC!" /f %REGOPT% >> %LOGFILE% 2>&1
GOTO END

:Prerequis
echo Fichier MSU ou dossier introuvable dans %folder_KB% >> %LOGFILE% 2>&1
ECHO Setting up Version Key >> %LOGFILE% 2>&1
REG ADD "HKLM\SOFTWARE\Osiris\Software\%PACKAGENAME%" /v Version /t REG_SZ /d "PrerequisError" /f %REGOPT% >> %LOGFILE% 2>&1
REG ADD "HKLM\SOFTWARE\Osiris\Software\%PackageName%" /v PackageInstallTime /t Reg_sz /d %NOW% %REGOPT% /f >> %LOGFILE% 2>&1
GOTO END

:END
echo %DATE% - %TIME% : >> %LOGFILE% 2>&1
ECHO Installation finished >> %LOGFILE% 2>&1
REM ######################################################################################################
Exit

REM ######################################################################################################
REM # Gestionnaire des codes retour wusa
REM #   Entree : %1 = code retour
REM #   Sortie : RCOK = 1 si succes, 0 sinon / RCMSG = libelle du code
REM ######################################################################################################
:WUSA_RESULT
set "RCOK=0"
set "RCMSG=Code inconnu"
if "%~1"=="0"           (set "RCOK=1" & set "RCMSG=Installation reussie")
if "%~1"=="3010"        (set "RCOK=1" & set "RCMSG=Installation reussie, redemarrage requis")
if "%~1"=="1641"        (set "RCOK=1" & set "RCMSG=Installation reussie, redemarrage lance")
if "%~1"=="2359302"     (set "RCOK=1" & set "RCMSG=Mise a jour deja installee - 0x00240006")
if "%~1"=="-2145124329" (set "RCMSG=Mise a jour non applicable sur ce systeme - 0x80240017")
if "%~1"=="-2146498530" (set "RCMSG=Paquet non applicable - 0x800F081E")
if "%~1"=="-2145124330" (set "RCMSG=Une autre installation est en cours - 0x80240016")
if "%~1"=="1618"        (set "RCMSG=Une autre installation est en cours")
if "%~1"=="-2145124341" (set "RCMSG=Operation annulee - 0x8024000B")
if "%~1"=="5"           (set "RCMSG=Acces refuse")
if "%~1"=="-2147024891" (set "RCMSG=Acces refuse - 0x80070005")
if "%~1"=="-2147024894" (set "RCMSG=Fichier introuvable - 0x80070002")
if "%~1"=="87"          (set "RCMSG=Parametre incorrect")
goto :eof
