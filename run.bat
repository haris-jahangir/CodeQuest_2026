@echo off
echo Starting ReportFix App...
where py >nul 2>nul && (py run.py) || (python run.py)
pause
