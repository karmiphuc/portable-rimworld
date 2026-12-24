#!/bin/bash
# Builds the browser player into work/web
cd "$(dirname "$0")/.." || exit 1
CECIL=$(find ~/.dotnet/tools/.store/ilspycmd -name Mono.Cecil.dll | head -1)
ND=work/nuget/microsoft.netcore.app.runtime.mono.browser-wasm/10.0.8/runtimes/browser-wasm/native
# First build: fetch Microsoft's browser runtime and keep its untouched core library, which the patch starts from.
[ -d $ND ] || dotnet restore player/Web -v q -nologo || exit 1
[ -f work/patched/CoreLib.original.dll ] || { mkdir -p work/patched && cp $ND/System.Private.CoreLib.dll work/patched/CoreLib.original.dll; } || exit 1
(cd tools/runtime-patch && dotnet build -v q -nologo -p:Cecil="$CECIL" 2>&1 | grep ' error ' | sort -u)
dotnet tools/runtime-patch/bin/Debug/net10.0/runtime-patch.dll work/patched/CoreLib.original.dll work/patched/System.Private.CoreLib.dll | tail -1 && cp work/patched/System.Private.CoreLib.dll $ND/ || exit 1
cd player/Web && rm -rf ../../work/web && dotnet publish -c Release -o ../../work/web -nologo -v q 2>&1 | grep -E 'error|warn' | sort -u | cut -c1-300 | head -20; ls ../../work/web/wwwroot/_framework | wc -l
cd ../.. && node tools/finish.mjs
