import re
import subprocess

from collectors.net import Problem
from core.subtype_exporter import digest


def action(root, cmd, files):
    def run(*args):
        result = subprocess.run(
            args,
            cwd=root,
            timeout=180,
            capture_output=True,
            creationflags=subprocess.CREATE_NO_WINDOW,
            env={
                **__import__("os").environ,
                "GIT_TERMINAL_PROMPT": "0",
                "GH_PROMPT_DISABLED": "1",
            },
        )
        if result.returncode:
            raise Problem(
                args[0] + " " + args[1] + " 실패 · 설치, 인증, 브랜치, 원격 상태 확인"
            )
        return result.stdout.decode("utf8", "replace").strip()

    def git(*args):
        return run("git", *args)

    branch = git("branch", "--show-current")
    if not re.fullmatch(
        r"(?:https://github.com/|git@github.com:)s3h0726/SUBTYPE(?:\.git)?/?",
        git("remote", "get-url", "--push", "origin"),
        re.IGNORECASE,
    ):
        raise Problem("origin 저장소 확인 필요")
    if cmd == "상태 확인":
        git("fetch", "origin", "main")
        return (
            branch
            + "  ·  main 대비 뒤처짐 / 앞섬  "
            + git("rev-list", "--left-right", "--count", "origin/main...HEAD")
            + "\n"
            + git("-c", "core.quotepath=false", "status", "--short")
        )
    if cmd == "새 브랜치":
        import time

        if branch != "main" or git("status", "--porcelain", "--untracked-files=no"):
            raise Problem("변경 없는 로컬 main에서 시작하세요")
        git("fetch", "origin", "main")
        if git("rev-parse", "origin/main") != git("rev-parse", "HEAD"):
            raise Problem("로컬 main과 origin/main 불일치")
        return git("switch", "-c", "routes/manager-" + str(int(time.time()))) or git(
            "branch", "--show-current"
        )
    if not re.fullmatch(r"routes/manager-\d+", branch):
        raise Problem("새 브랜치 버튼으로 먼저 브랜치를 만드세요")
    if not files or any(
        not re.fullmatch(
            r"data/kr/(canonical/manager-[a-z]+-[a-f0-9]{16}-batch.json|generated/routes/kr-[a-z0-9-]+.json|generated/index.json|publication-policy.json)|js/korea-index-data.js|reports/kr-rebuild/catalog-validation.json",
            n,
        )
        or digest(root / n) != h
        for n, h in files.items()
    ):
        raise Problem("등록 파일이 없거나 내용이 변경됨")
    if cmd == "자동 커밋":
        if git("diff", "--cached", "--name-only"):
            raise Problem("이미 스테이징된 작업이 있습니다")
        for i in range(0, len(files), 80):
            git("add", "--", *list(files)[i : i + 80])
        if set(git("diff", "--cached", "--name-only").splitlines()) - files.keys():
            raise Problem("스테이징 범위 오류")
        return git("commit", "-m", "Add verified Korean bus routes")
    git("fetch", "origin", "main")
    diff = set(git("diff", "--name-only", "origin/main...HEAD").splitlines())
    if (
        not diff
        or diff - files.keys()
        or git("status", "--porcelain", "--untracked-files=no")
    ):
        raise Problem("커밋 범위 및 변경 파일 확인 필요")
    if cmd == "Push":
        return git("push", "-u", "origin", branch) or "Push 완료"
    if cmd == "PR 생성":
        return run(
            "gh",
            "pr",
            "create",
            "--base",
            "main",
            "--head",
            branch,
            "--title",
            "검증된 한국 버스 노선 추가",
            "--body",
            "SUBTYPE Route Manager · canonical 검증 완료",
        )
    if cmd == "main 병합":
        if (
            run(
                "gh",
                "pr",
                "view",
                branch,
                "--json",
                "baseRefName",
                "--jq",
                ".baseRefName",
            )
            != "main"
        ):
            raise Problem("PR 대상 오류")
        return (
            run(
                "gh",
                "pr",
                "merge",
                branch,
                "--merge",
                "--match-head-commit",
                git("rev-parse", "HEAD"),
            )
            or "병합 완료"
        )
