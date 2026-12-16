@echo off
rem Starts Ember without a console window. Run "npm run build" after changing the source.
start "" "%~dp0node_modules\electron\dist\electron.exe" "%~dp0."
