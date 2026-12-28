@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

echo ========================================================
echo   OMNINOVEL - CAP NHAT DATABASE D1 VA DEPLOY CLOUDFLARE
echo ========================================================
echo.

echo [1/3] Kiem tra dang nhap Cloudflare...
set "WRANGLER_CFG=%APPDATA%\xdg.config\.wrangler\config\default.toml"
if not exist "%WRANGLER_CFG%" (
  echo Ban chua dang nhap Cloudflare tren may nay. Trinh duyet se mo de ban bam Allow...
  call "%~dp0wrangler.bat" login
  if errorlevel 1 (
    echo [LOI] Dang nhap Cloudflare that bai.
    pause
    exit /b 1
  )
) else (
  call "%~dp0wrangler.bat" whoami | findstr /I /C:"not authenticated" >nul
  if not errorlevel 1 (
    echo Phien dang nhap Cloudflare da het han. Trinh duyet se mo de ban dang nhap lai...
    call "%~dp0wrangler.bat" login
    if errorlevel 1 (
      echo [LOI] Dang nhap Cloudflare that bai.
      pause
      exit /b 1
    )
  )
)

echo.
echo [2/3] Cap nhat bang tinh luot doc ^& Anti-Cheat len Cloudflare D1 (Remote)...
call "%~dp0wrangler.bat" d1 migrations apply omninovel-db --remote
if errorlevel 1 (
  echo [LOI] Khong the chay migration D1 remote.
  pause
  exit /b 1
)

echo.
echo [3/3] Deploy Worker va kich hoat Cronjob gom lo 5 phut len Cloudflare...
call "%~dp0wrangler.bat" deploy
if errorlevel 1 (
  echo [LOI] Deploy Worker that bai.
  pause
  exit /b 1
)

echo.
echo ========================================================
echo   HOAN TAT! Trang web cua ban da duoc cap nhat thanh cong!
echo ========================================================
pause
