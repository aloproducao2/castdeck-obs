@echo off
setlocal
call "C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvars64.bat" >nul
cl /nologo /O2 /W3 /D_CRT_SECURE_NO_WARNINGS /I obs-studio\libobs castcall-output.c /LD /link obs.lib user32.lib ws2_32.lib /OUT:castcall-output.dll
endlocal
