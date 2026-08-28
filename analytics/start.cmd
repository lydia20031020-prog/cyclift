@echo off
cd /d C:\sites\cyclift-analytics
set "ANALYTICS_HOST=127.0.0.1"
set "ANALYTICS_PORT=8788"
set "ANALYTICS_DB_PATH=C:\sites\cyclift-analytics\data\analytics.sqlite"
set "ANALYTICS_ALLOWED_ORIGIN=https://www.cyclift.lydiaowo.com"
"C:\Program Files\nodejs\node.exe" server.mjs >> analytics.log 2>&1
