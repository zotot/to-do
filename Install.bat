@ECHO OFF
REM ######################################################################################################
REM #
REM #	name: 			Install.bat
REM #
REM #	author:			OSIRIS TEAM
REM #	version:		2002
REM #	Release:		Update
REM #	date:			2026, 3rd of December
REM #	description:	This script performs to install LafonAPL3
REM #
REM ######################################################################################################

SET VERSION=2002 & REM Modifier cette valeur a chaque nouvelle version
SET PACKAGENAME=LafonAPL3
SET LOGFILE="D:\OSIRIS\LOGS\PACKAGES\%PACKAGENAME%\Install_%date:~0,2%-%date:~3,2%-%date:~6,4%_%time:~0,2%-%time:~3,2%-%time:~6,2%.txt"
SET SOFTDIR=D:\OSIRIS\Software\%PACKAGENAME%\
SET APL3VERS=8.0.6 PROD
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
IF NOT EXIST %SOFTDIR% MD %SOFTDIR%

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

D:
CD D:\OSIRIS\PACKAGES\%PACKAGENAME%\

ECHO Checking that previous install exists >> %LOGFILE% 2>&1
IF NOT EXIST C:\DAC\APL3\CfgApplis.xml GOTO NO_PREVIOUS_INSTALL

ECHO Installing Update... >> %LOGFILE% 2>&1
CD Sources
MagicPatch-console.exe

ECHO Execution completed, Checking version >> %LOGFILE% 2>&1
FINDSTR /I /C:"%APL3VERS%" C:\DAC\APL3\CfgApplis.xml >> %LOGFILE% 2>&1
IF %ERRORLEVEL% NEQ 0 GOTO VERSION_NOT_UPDATED

ECHO Now setting up IAS >> %LOGFILE% 2>&1
CD D:\OSIRIS\PACKAGES\%PACKAGENAME%\
IF EXIST D:\OSIRIS\TEMP\eftParam.sav DEL /Q /F D:\OSIRIS\TEMP\eftParam.sav >> %LOGFILE% 2>&1
COPY /Y C:\DAC\APL3\eftParam.ini D:\OSIRIS\TEMP\eftParam.sav >> %LOGFILE% 2>&1

IF EXIST D:\OSIRIS\TEMP\apl3tpmapptotal.sav DEL /Q /F D:\OSIRIS\TEMP\apl3tpmapptotal.sav >> %LOGFILE% 2>&1
COPY /Y C:\DAC\APL3\apl3tpmapptotal.ini D:\OSIRIS\TEMP\apl3tpmapptotal.sav >> %LOGFILE% 2>&1
IF EXIST D:\OSIRIS\TEMP\CfgDac.sav DEL /Q /F D:\OSIRIS\TEMP\CfgDac.sav >> %LOGFILE% 2>&1
COPY /Y C:\DAC\APL3\CfgDac.ini D:\OSIRIS\TEMP\CfgDac.sav >> %LOGFILE% 2>&1

cscript LafonFilesUpdate.vbs >> %LOGFILE% 2>&1
IF %ERRORLEVEL% NEQ 0 GOTO ERROR_FILE_update

ECHO Now copy New cfgproduct.xml if exist>> %LOGFILE% 2>&1
COPY /Y D:\OSIRIS\Packages\%PACKAGENAME%\CfgProducts.xml.new C:\DAC\APL3\CfgProducts.xml >> %LOGFILE% 2>&1
IF %ERRORLEVEL% NEQ 0 GOTO ERROR_FILE_update

ECHO Now copy New eftparam.ini if exist>> %LOGFILE% 2>&1
IF EXIST D:\Osiris\Packages\%PACKAGENAME%\TMP\eftParam.new (
COPY /Y D:\OSIRIS\Packages\%PACKAGENAME%\TMP\eftParam.new C:\DAC\APL3\eftParam.ini >> %LOGFILE% 2>&1
IF ERRORLEVEL 1 GOTO ERROR_FILE_update
)
ECHO Changing eftParam with PL >> %LOGFILE% 2>&1
%POWERSHELLBIN% -NoProfile -ExecutionPolicy Bypass -File "D:\Osiris\packages\%PACKAGENAME%\eftParam.ps1" >> %LOGFILE% 2>&1
IF %ERRORLEVEL% NEQ 0 GOTO ERROR_FILE_update

ECHO Now copy New apl3tpmapptotal.ini if exist>> %LOGFILE% 2>&1
IF EXIST D:\Osiris\Packages\%PACKAGENAME%\TMP\apl3tpmapptotal.new (
COPY /Y D:\OSIRIS\Packages\%PACKAGENAME%\TMP\apl3tpmapptotal.new C:\DAC\APL3\apl3tpmapptotal.ini >> %LOGFILE% 2>&1
IF ERRORLEVEL 1 GOTO ERROR_FILE_update
)
ECHO Now copy New CfgDac.ini if exist >> %LOGFILE% 2>&1
IF EXIST D:\Osiris\Packages\%PACKAGENAME%\TMP\CfgDac.new (
COPY /Y D:\OSIRIS\Packages\%PACKAGENAME%\TMP\CfgDac.new C:\DAC\APL3\CfgDac.ini >> %LOGFILE% 2>&1
IF ERRORLEVEL 1 GOTO ERROR_FILE_update
)
ECHO Now copy New CfgMaxxing.ini if exist >> %LOGFILE% 2>&1
IF EXIST D:\Osiris\Packages\%PACKAGENAME%\TMP\CfgMaxxing.new (
COPY /Y D:\OSIRIS\Packages\%PACKAGENAME%\TMP\CfgMaxxing.new C:\DAC\APL3\CfgMaxxing.ini >> %LOGFILE% 2>&1
IF ERRORLEVEL 1 GOTO ERROR_FILE_update
)
ECHO Update Cfgdac File with the new reboot time >> %LOGFILE% 2>&1
RestartOPT.exe 1111111 03:00 00:20 4
ECHO Now copy New loyalty_cards.xml if exist >> %LOGFILE% 2>&1
COPY /Y D:\OSIRIS\Packages\%PACKAGENAME%\loyalty_cards.xml.new C:\DAC\APL3\loyalty_cards.xml >> %LOGFILE% 2>&1
IF %ERRORLEVEL% NEQ 0 GOTO ERROR_FILE_update

ECHO Checking APL3 Version >> %LOGFILE% 2>&1
for /f tokens^=2^ delims^=^" %%A in ('findstr /i /c:"<CfgApplis Release=" "C:\DAC\APL3\CfgApplis.xml"') do (
    if not defined APLVER set "APLVER=%%A"
)

if not defined APLVER (
    echo Version introuvable dans "C:\DAC\APL3\CfgApplis.xml" >> %LOGFILE% 2>&1
)

ECHO Checking Namos Version >> %LOGFILE% 2>&1
FOR /F "tokens=3" %%L IN ('REG QUERY "HKEY_LOCAL_MACHINE\SOFTWARE\Wincor Nixdorf\NAMOS" /v Version /Reg:64^|FIND /i "Version"') DO SET VerN=%%L
FOR /F "tokens=1-3 delims=." %%G IN (" %VerN%") DO set NamosVer=%%G%%H%%I
IF %NamosVer% GEQ 71915160 goto IPFR
ECHO Now copy IPFR_INACTIVE_mops.xml to APL3>> %LOGFILE% 2>&1
COPY /Y D:\OSIRIS\Packages\%PACKAGENAME%\IPFR_INACTIVE_mops.xml C:\DAC\APL3\mops.xml >> %LOGFILE% 2>&1
IF %ERRORLEVEL% NEQ 0 GOTO ERROR_FILE_update

GOTO SUCCEED

:IPFR
REG QUERY "HKLM\SOFTWARE\OSIRIS\SITEPROPERTIES" /v SITESUBCATEGORY /Reg:64  >> %LOGFILE% 2>&1
FOR /F "tokens=3" %%L IN ('REG QUERY "HKLM\SOFTWARE\OSIRIS\SITEPROPERTIES" /v SITESUBCATEGORY /Reg:64^|FIND /i "SITESUBCATEGORY"') DO SET SITESUBCATEGORY=%%L >> %LOGFILE% 2>&1
ECHO SITESUBCATEGORY is %SITESUBCATEGORY% >> %LOGFILE% 2>&1
IF /I X%SITESUBCATEGORY% EQU XCORSE GOTO CORSE_SUBCAT
ECHO Now copy IPFR_ACTIVE_mops.xml  to APL3>> %LOGFILE% 2>&1
COPY /Y D:\OSIRIS\Packages\%PACKAGENAME%\IPFR_ACTIVE_mops.xml  C:\DAC\APL3\mops.xml >> %LOGFILE% 2>&1
IF %ERRORLEVEL% NEQ 0 GOTO ERROR_FILE_update

GOTO SUCCEED
:CORSE_SUBCAT
ECHO Now copy IPFR_INACTIVE_mops.xml to APL3>> %LOGFILE% 2>&1
COPY /Y D:\OSIRIS\Packages\%PACKAGENAME%\IPFR_INACTIVE_mops.xml C:\DAC\APL3\mops.xml >> %LOGFILE% 2>&1

GOTO SUCCEED
:PACKAGE_COPY_ERROR
ECHO Error has occured while copying package files >> %LOGFILE% 2>&1
GOTO FAILED

:FILE_NOT_PRESENT
ECHO The pupitre file has not been found >> %LOGFILE% 2>&1
GOTO FAILED

:NO_PREVIOUS_INSTALL
ECHO No previous install detected >> %LOGFILE% 2>&1
GOTO FAILED

:VERSION_NOT_UPDATED
ECHO New version not found in C:\DAC\APL3\CfgApplis.xml >> %LOGFILE% 2>&1
GOTO FAILED

:ERROR_FILE_BACKUP
ECHO Error has occured while backuping eftparam file >> %LOGFILE% 2>&1
GOTO FAILED

:ERROR_FILE_CHANGE
ECHO Error has occured while changing eftparam file, restoring backuped one >> %LOGFILE% 2>&1
IF EXIST C:\DAC\APL3\eftParam.ini DEL /Q /F C:\DAC\APL3\eftParam.ini >> %LOGFILE% 2>&1
COPY /Y D:\OSIRIS\TEMP\eftParam.sav C:\DAC\APL3\eftParam.ini >> %LOGFILE% 2>&1

IF %ERRORLEVEL% NEQ 0 GOTO ERROR_FILE_RESTORE
GOTO FAILED

:ERROR_FILE_RESTORE
ECHO Critical error has occured, eftpparam restore has failed! >> %LOGFILE% 2>&1
GOTO FAILED

:ERROR_FILE_update
ECHO error has occured,while updating lafonFiles... Update has failed! >> %LOGFILE% 2>&1
GOTO FAILED

:SUCCEED
ECHO Setting up Version Key >> %LOGFILE% 2>&1
REG ADD "HKLM\SOFTWARE\Osiris\Software\%PACKAGENAME%" /v Version /t REG_SZ /d %VERSION% %REGOPT% /f >> %LOGFILE% 2>&1
REG ADD "HKLM\SOFTWARE\Osiris\Software\%PACKAGENAME%" /v PackageInstallTime /t REG_SZ /d %NOW% %REGOPT% /f >> %LOGFILE% 2>&1
REG ADD "HKLM\SOFTWARE\Osiris\Software\%PACKAGENAME%" /v APL3_VERSION /t REG_SZ /d "%APLVER%" %REGOPT% /f >> %LOGFILE% 2>&1
GOTO END

:FAILED
REG ADD "HKLM\SOFTWARE\Osiris\Software\%PACKAGENAME%" /v Version /t REG_SZ /d NA %REGOPT% /f >> %LOGFILE% 2>&1
REG ADD "HKLM\SOFTWARE\Osiris\Software\%PACKAGENAME%" /v PackageInstallTime /t REG_SZ /d %NOW% %REGOPT% /f >> %LOGFILE% 2>&1

:END
ECHO Installation finished >> %LOGFILE% 2>&1
EXIT
