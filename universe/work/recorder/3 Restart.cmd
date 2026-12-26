@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -STA -File "%~dp0WorkRecorder.ps1" -Restart
start "" powershell.exe -NoProfile -ExecutionPolicy Bypass -STA -WindowStyle Hidden -File "%~dp0WorkRecorder.ps1" -SelfTest
