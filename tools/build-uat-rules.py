#!/usr/bin/env python3
"""0.93.16：從 firestore.rules 的正式規則自動產生 UAT 區（env/uat/）的規則，寫回同一個檔案。

改了 firestore.rules 的任何正式規則之後執行一次（Update-Game.cmd 會自動執行）：
    python3 tools/build-uat-rules.py           # 更新
    python3 tools/build-uat-rules.py --check   # 只檢查是不是最新（測試用）

UAT 規則和正式規則一模一樣，只差在：
  - 路徑前面多 env/uat/（例如 env/uat/saves/{userId}）
  - 後台帳號與權限 admins、staff、roles 兩邊共用，不另外產生
  - 自動警報（alerts、alertstate、alertsub…）只有正式環境，UAT 不產生
  - lsess、bday 在 UAT 叫 uat_lsess、uat_bday（全部玩家一起查時，正式與 UAT 不會混在一起）
  - 函式名稱後面加 U（get()/exists() 查的路徑也換成 env/uat/）
請不要手動修改「UAT（自動產生）」標記之間的內容。

0.93.22：同樣的方式再產生一份「壓測」區 env/load/（函式字尾 L、lsess／bday 叫 load_lsess／load_bday），
給 tools/stress/ 的壓力測試 bot 用，和正式、UAT 資料都分開。
"""
import re, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
RULES = ROOT / 'firestore.rules'
ENVS = [  # (環境, 函式字尾, 開始標記, 結束標記)
    ('uat', 'U', '    // ===== UAT（自動產生：tools/build-uat-rules.py，請勿手動修改）=====', '    // ===== UAT 結束 ====='),
    ('load', 'L', '    // ===== 壓測 env/load（自動產生：tools/build-uat-rules.py，請勿手動修改）=====', '    // ===== 壓測 結束 ====='),
]
SHARED = ('admins', 'staff', 'roles')
GROUPS = ('lsess', 'bday')


def blocks(body):
    """Top-level items (4-space indent) of the documents block: ('match'|'function'|'other', text)."""
    lines = body.split('\n'); i = 0; out = []
    while i < len(lines):
        ln = lines[i]
        m = re.match(r'    (match|function) ', ln)
        if not m:
            out.append(('other', ln)); i += 1; continue
        depth = 0; buf = []
        while True:
            l = lines[i]; buf.append(l)
            code = re.sub(r'//.*', '', l)
            depth += code.count('{') - code.count('}')
            i += 1
            if depth == 0 and '{' in ''.join(re.sub(r'//.*', '', x) for x in buf):
                break
        out.append((m.group(1), '\n'.join(buf)))
    return out


def group_rename(t, env):
    for g in GROUPS:
        t = re.sub(r'/' + g + r'/', '/' + env + '_' + g + '/', t)
    return t


def build(src):
    head, sep, rest = src.partition('  match /databases/{database}/documents {\n')
    assert sep, 'documents block not found'
    # strip the old generated sections
    for _, _, BEGIN, END in ENVS:
        rest = re.sub(re.escape(BEGIN) + r'.*?' + re.escape(END) + r'\n', '', rest, flags=re.S)
    body, tail = rest.rsplit('\n  }\n}', 1)
    body = body.rstrip('\n')
    items = blocks(body)
    funcs = [re.match(r'    function (\w+)\(', t).group(1) for k, t in items if k == 'function']
    fre = re.compile(r'(?<![\w.])(' + '|'.join(map(re.escape, funcs)) + r')\(')
    gens = []
    for env, suf, BEGIN, END in ENVS:
        def fix(t):
            t = fre.sub(lambda m: m.group(1) + suf + '(', t)
            t = re.sub(r'/databases/\$\(database\)/documents/(?!(?:' + '|'.join(SHARED) + r')/)',
                       '/databases/$(database)/documents/env/' + env + '/', t)
            return group_rename(t, env)
        out = [BEGIN]
        for kind, t in items:
            if kind == 'function':
                out.append(fix(t))
            elif kind == 'match':
                hdr = t.split('\n', 1)[0]
                p = re.match(r'    match (\S+) \{', hdr).group(1)
                if p == '/{document=**}' or p.startswith('/alert') or any(p.startswith('/' + s + '/') for s in SHARED):
                    continue
                t = fix(t)
                if not p.startswith('/{path=**}'):
                    t = t.replace('    match /', '    match /env/' + env + '/', 1)
                out.append(t)
        out.append(END)
        gens.append('\n'.join(out))
    return head + sep + body + '\n\n' + '\n\n'.join(gens) + '\n  }\n}' + tail


if __name__ == '__main__':
    src = RULES.read_text(encoding='utf-8')
    new = build(src)
    if '--check' in sys.argv:
        if new != src:
            print('firestore.rules 的 UAT／壓測區不是最新：請執行 python3 tools/build-uat-rules.py'); sys.exit(1)
        print('UAT rules up to date'); sys.exit(0)
    if new != src:
        RULES.write_text(new, encoding='utf-8'); print('firestore.rules：UAT／壓測區已更新')
    else:
        print('firestore.rules：UAT／壓測區已是最新')
