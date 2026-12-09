@echo off
setlocal
cd /d "%~dp0"

echo ==========================================
echo  Install dependensi - Otomasi Realisasi SKP
echo ==========================================
echo.

if not exist "package.json" (
  echo [ERROR] package.json tidak ditemukan. Jalankan file ini dari folder proyek.
  pause
  exit /b 1
)

node -v >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js belum terinstall.
  echo Download Node.js LTS: https://nodejs.org
  pause
  exit /b 1
)

echo Node.js:
node -v
echo.

echo [1/2] npm install...
call npm install
if errorlevel 1 (
  echo [ERROR] npm install gagal.
  pause
  exit /b 1
)
echo.

echo [2/2] Install browser Chromium untuk Playwright...
call npx playwright install chromium
if errorlevel 1 (
  echo [ERROR] Gagal mengunduh browser Playwright.
  pause
  exit /b 1
)
echo.

echo ==========================================
echo  Selesai. Jalankan aplikasi dengan:
echo    node server.mjs
echo  lalu buka http://127.0.0.1:3077
echo ==========================================
pause
