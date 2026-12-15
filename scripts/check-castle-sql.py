from pathlib import Path
from pglast import parse_sql

ROOT = Path(__file__).resolve().parents[1]
SQL_ROOT = ROOT / "supabase"
FILES = sorted(SQL_ROOT.rglob("*.sql"))

failed = False
for path in FILES:
    try:
        statements = parse_sql(path.read_text(encoding="utf-8"))
        print(f"SQL syntax OK: {path.relative_to(ROOT)} ({len(statements)} statements)")
    except Exception as exc:
        failed = True
        print(f"SQL syntax ERROR: {path.relative_to(ROOT)}: {exc}")

if failed:
    raise SystemExit(1)

print(f"PostgreSQL syntax validation complete: {len(FILES)} SQL files checked.")
