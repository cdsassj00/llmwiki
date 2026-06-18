# Windows 설치 가이드 (처음부터 끝까지)

이미 **Python · Git · VS Code** 가 있으면 거의 다 된 상태입니다.
아래를 위에서부터 순서대로 따라 하세요. 명령은 **PowerShell** 또는 **명령 프롬프트(cmd)** 에 붙여넣습니다.

> PowerShell 여는 법: 시작 메뉴에서 `PowerShell` 검색 → 클릭.

---

## 0단계. 가진 것 확인 (1분)

PowerShell에 한 줄씩 붙여넣고 버전이 나오면 OK:

```powershell
python --version
git --version
code --version
```
- `python` 이 안 되면 `py --version` 도 시도. 둘 다 안 되면 <https://www.python.org/downloads> 에서 설치(설치 화면에서 **"Add Python to PATH" 체크**).

---

## 1단계. Claude Code 설치 (실제 "정리"를 해 줄 두뇌)

VS Code가 있으니 **확장(Extension)** 으로 까는 게 가장 쉽습니다.

1. VS Code 실행 → 왼쪽 **확장 아이콘**(네모 4개) 클릭
2. 검색창에 **`Claude Code`** 입력 → Anthropic 의 **Claude Code** 확장 설치
3. 안내에 따라 **로그인**(Anthropic 계정). 계정이 없으면 <https://claude.com/claude-code> 에서 만들 수 있습니다.

> 터미널 CLI를 선호하면 <https://claude.com/claude-code> 의 Windows 설치 안내를 따르세요. 둘 중 하나만 있으면 됩니다.

---

## 2단계. 이 프로젝트 내려받기 (clone)

문서를 보관할 위치(예: 문서 폴더)에서:

```powershell
cd $HOME\Documents
git clone https://github.com/cdsassj00/llmwiki.git
cd llmwiki
git checkout claude/llm-wiki-desktop-app-fwy5cm
```

> 마지막 줄은 작업 중인 브랜치를 받는 명령입니다. 나중에 이 브랜치가 `main`에 합쳐지면 생략해도 됩니다.

---

## 3단계. 문서 변환 도구 설치 (자동)

방금 받은 폴더 안에서 **`setup.bat` 을 더블클릭**하거나 PowerShell에서:

```powershell
.\setup.bat
```

이게 `markitdown`(문서→텍스트 변환기)을 자동 설치하고, LibreOffice 유무를 확인해 줍니다.

---

## 4단계. (hwp 쓸 때만) LibreOffice 설치

한글(.hwp/.hwpx)·옛날 .ppt/.doc 를 넣으려면 필요합니다.
<https://www.libreoffice.org/download> 에서 받아 설치하세요. (pdf/docx/pptx/xlsx/csv만 쓰면 건너뛰어도 됩니다.)

---

## 5단계. 내 목적 적기

VS Code로 `llmwiki` 폴더를 열고(`code .`), **`purpose.md`** 와 **`schema.md`** 를 내 상황에 맞게 한 번 고칩니다. (예: "회사 회의록·계약서를 정리한다")

---

## 6단계. 문서 넣고 → 정리시키기

```powershell
# 다른 폴더에서 문서 찾아보기 (선택)
python tools\find_docs.py $HOME\Downloads -q 회의록

# 문서 추가 (원본 보관 + 텍스트 추출)
python tools\ingest.py "$HOME\Downloads\회의록.hwp"
```

그다음 **VS Code의 Claude Code**에게 한국어로:

> **"새로 추출한 문서들을 위키로 컴파일해줘"**

끝입니다. `wiki/` 폴더에 정리된 페이지가 생깁니다. 질문도 그냥 하면 됩니다 — "이번 분기 회의에서 결정된 거 정리해줘".

---

## 자주 막히는 곳

| 증상 | 해결 |
|------|------|
| `python` 명령이 없다고 함 | `py` 로 시도, 또는 Python 재설치 시 "Add to PATH" 체크 |
| `setup.bat` 글자가 깨짐 | 무시해도 동작함. 또는 PowerShell에서 직접 `pip install -r tools\requirements.txt` |
| hwp 변환이 안 됨 | LibreOffice 설치 확인 (4단계) |
| `.\setup.bat` 실행이 막힘 | 파일 탐색기에서 **더블클릭**으로 실행 |
