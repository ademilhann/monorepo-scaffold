@echo off
rem The same commands as on a Mac or on Linux, from any Windows terminal: .\make panel
rem It puts the tools of Git for Windows in front, and hands everything over to make.
setlocal
cd /d "%~dp0"

call :find_git
if not defined GIT_HOME (
  echo Git for Windows is needed first. Trying: winget install --exact --id Git.Git
  winget install --exact --id Git.Git
  call :find_git
)
if not defined GIT_HOME (
  echo Install Git from https://git-scm.com/download/win and start again.
  goto :failed
)
set "PATH=%GIT_HOME%\usr\bin;%GIT_HOME%\mingw64\bin;%GIT_HOME%\clangarm64\bin;%PATH%"

call :look
if defined MISSING (
  bash scripts/env/ready.sh
  call :fresh_path
  call :look
)
if defined MISSING goto :failed

if "%~1"=="" (
  make.exe panel
) else (
  make.exe %*
)
if errorlevel 1 goto :failed
exit /b 0

:look
set "MISSING="
for %%T in (make.exe jq.exe node.exe) do where %%T >nul 2>nul || set "MISSING=yes"
exit /b 0

:find_git
set "GIT_HOME="
for %%P in ("%ProgramFiles%\Git" "%LocalAppData%\Programs\Git") do if not defined GIT_HOME if exist "%%~P\usr\bin\bash.exe" set "GIT_HOME=%%~P"
if defined GIT_HOME exit /b 0
for /f "delims=" %%G in ('where git.exe 2^>nul') do for %%H in ("%%~dpG.." "%%~dpG..\..") do if not defined GIT_HOME if exist "%%~fH\usr\bin\bash.exe" set "GIT_HOME=%%~fH"
exit /b 0

:fresh_path
for /f "usebackq delims=" %%N in (`powershell -NoProfile -Command "[Environment]::GetEnvironmentVariable('Path','User') + ';' + [Environment]::GetEnvironmentVariable('Path','Machine')"`) do set "PATH=%PATH%;%%N"
exit /b 0

:failed
rem A window that was opened with a double click would close before anybody can read it.
if "%~1"=="" pause
exit /b 1
