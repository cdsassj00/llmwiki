@echo off
chcp 65001 >nul
REM ============================================
REM   LLM Wiki - Windows 설치 도우미
REM   더블클릭하거나 터미널에서 setup.bat 실행
REM ============================================
echo.
echo ============================================
echo    LLM Wiki - Windows 설치 도우미
echo ============================================
echo.

REM --- Python 찾기 (py 우선, 없으면 python) ---
set "PY="
where py >nul 2>nul && set "PY=py"
if not defined PY ( where python >nul 2>nul && set "PY=python" )
if not defined PY (
  echo [X] Python 을 찾을 수 없습니다.
  echo     https://www.python.org/downloads 에서 설치 후 다시 실행하세요.
  echo     ^(설치 시 "Add Python to PATH" 체크!^)
  pause
  exit /b 1
)
echo [OK] Python 확인:
%PY% --version
echo.

REM --- 문서 변환 도구 설치 ---
echo [*] 문서 변환 도구(markitdown) 설치 중... 잠시 기다리세요.
%PY% -m pip install --upgrade pip >nul
%PY% -m pip install -r tools\requirements.txt
if errorlevel 1 (
  echo [X] 설치 중 오류가 발생했습니다. 위 메시지를 확인하세요.
  pause
  exit /b 1
)
echo [OK] 파이썬 도구 설치 완료
echo.

REM --- LibreOffice 확인 (hwp/hwpx 용) ---
if exist "C:\Program Files\LibreOffice\program\soffice.exe" (
  echo [OK] LibreOffice 발견 - hwp/hwpx/ppt/doc 변환 가능
) else (
  echo [i] LibreOffice 가 없습니다.
  echo     hwp/hwpx/구형 ppt,doc 를 쓰려면 설치하세요:
  echo       https://www.libreoffice.org/download
  echo     pdf/docx/pptx/xlsx/csv 만 쓰면 없어도 됩니다.
)
echo.

echo ============================================
echo    설치 완료! 다음 단계:
echo    1) purpose.md, schema.md 를 내 목적에 맞게 편집
echo    2) python tools\ingest.py "문서경로"  로 문서 추가
echo    3) VS Code 에서 Claude Code 에게
echo       "새 문서 위키로 컴파일해줘" 라고 요청
echo ============================================
echo.
pause
