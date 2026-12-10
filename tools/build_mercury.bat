@echo off
setlocal
REM MERCURY browser foundation build script (Milestone 2).
call "X:\VSBuildTools\VC\Auxiliary\Build\vcvars64.bat" || goto :error

set "CEF_ROOT=X:/cef/cef_binary_150.0.25+g326fdac+chromium-150.0.7871.290_windows64"
set "BUILD_DIR=X:\mercury_build"
set "CMAKE=C:\Program Files\CMake\bin\cmake.exe"

"%CMAKE%" -S "X:\mercury" -B "%BUILD_DIR%" -G Ninja -DCMAKE_BUILD_TYPE=Release -DCEF_ROOT="%CEF_ROOT%" || goto :error
"%CMAKE%" --build "%BUILD_DIR%" --target mercury || goto :error

echo MERCURY_BUILD_OK
exit /b 0

:error
set "ERR=%errorlevel%"
echo MERCURY_BUILD_FAILED %ERR%
exit /b %ERR%
