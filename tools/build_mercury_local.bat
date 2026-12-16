@echo off
setlocal
call "E:\VSBuildTools\VC\Auxiliary\Build\vcvars64.bat" || goto :error

set "CEF_ROOT=E:/cef/cef_binary_150.0.25+g326fdac+chromium-150.0.7871.290_windows64"
set "BUILD_DIR=E:\mercury_build2"
set "CMAKE=E:\VSBuildTools\Common7\IDE\CommonExtensions\Microsoft\CMake\CMake\bin\cmake.exe"
set "NINJA=E:\VSBuildTools\Common7\IDE\CommonExtensions\Microsoft\CMake\Ninja\ninja.exe"

"%CMAKE%" -S "E:\mercury" -B "%BUILD_DIR%" -G Ninja -DCMAKE_BUILD_TYPE=Release -DCEF_ROOT="%CEF_ROOT%" -DCMAKE_MAKE_PROGRAM="%NINJA%" || goto :error
"%CMAKE%" --build "%BUILD_DIR%" --target mercury || goto :error

echo MERCURY_BUILD_OK
exit /b 0

:error
set "ERR=%errorlevel%"
echo MERCURY_BUILD_FAILED %ERR%
exit /b %ERR%
