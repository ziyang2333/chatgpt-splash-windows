@echo off
setlocal
cd /d "%~dp0"
set "NET=%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319"
if not exist "%NET%\csc.exe" set "NET=%SystemRoot%\Microsoft.NET\Framework\v4.0.30319"
if not exist "%NET%\csc.exe" (
 echo .NET Framework 4.8 is required.
 pause
 exit /b 1
)
set "OUTPUT=/target:winexe /out:OrbitDawn.exe"
set "TEST="
if /i "%~1"=="verify" (
 set "OUTPUT=/target:exe /out:Verify.exe /main:Verify /define:VERIFY"
 set "TEST=src\Verify.cs src\Surrogate.cs"
)
"%NET%\csc.exe" /nologo /optimize+ /platform:anycpu /codepage:65001 %OUTPUT% ^
 /win32icon:src\Orbit.ico /resource:src\LastFrame.png,End.png ^
 /reference:System.dll,System.Drawing.dll,System.Windows.Forms.dll,System.Xaml.dll,System.Core.dll,Microsoft.CSharp.dll ^
 /reference:"%NET%\WPF\WindowsBase.dll" /reference:"%NET%\WPF\PresentationCore.dll" /reference:"%NET%\WPF\PresentationFramework.dll" ^
 src\Windows.cs src\Splash.cs src\Startup.cs src\Tray.cs src\Frame.cs src\Launch.cs src\Clips.cs %TEST%
if errorlevel 1 (
 echo Could not build. Exit the running tray app before rebuilding.
 if "%~1"=="" pause
 exit /b 1
)
echo Build complete.
