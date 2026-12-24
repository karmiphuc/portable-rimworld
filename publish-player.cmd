@echo off
title Open RimWorld Web on your own Cloudflare Pages
cd /d "%~dp0"
echo This uploads the empty player, about 25 MB, to your own Cloudflare account.
echo Anyone with the address can open the player, but needs their own copy of the game.
if exist dist-private\download\pack.json echo Your own game pack goes along, encrypted, behind a password at /download.
if exist dist-private\download\pack.json echo The first time you choose that password here: at least 12 characters, used nowhere else.
if not exist dist-private\download\pack.json echo No game files are uploaded.
echo.
echo Close this window to stop, or
pause
node tools\publish.mjs --online %*
pause
