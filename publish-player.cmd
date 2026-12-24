@echo off
title Open RimWorld Web on your own Cloudflare Pages
cd /d "%~dp0"
echo This uploads the empty player, about 25 MB, to your own Cloudflare account.
echo No game files are uploaded. Anyone with the address can open the player,
echo but needs their own copy of the game.
echo.
echo Close this window to stop, or
pause
node tools\publish.mjs --online %*
pause
