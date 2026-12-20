"""Controlled tamper demonstration script for CaseChronicle's demo investigation only.

Usage:
    backend\\.venv\\Scripts\\python.exe scripts\\tamper_demo.py --list
    backend\\.venv\\Scripts\\python.exe scripts\\tamper_demo.py --tamper
    backend\\.venv\\Scripts\\python.exe scripts\\tamper_demo.py --restore

Safety rules:
- Operates ONLY on the fictional sample investigation titled
  'Sample Investigation — Office Login & Network Activity (Fictional)'
  or a specified temporary copy path. Never touches real user evidence.
- Creates a .bak backup before writing one clearly marked comment/byte change so
  '--restore' cleanly returns the demo copy to its original SHA-256 hash.
"""

import argparse
import hashlib
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DB_PATH = ROOT / "backend" / "casechronicle.db"
DEMO_TITLE = "Sample Investigation — Office Login & Network Activity (Fictional)"


def find_demo_file() -> tuple[str, Path, str] | None:
    if not DB_PATH.exists():
        print("Database not found at backend/casechronicle.db")
        return None
    conn = sqlite3.connect(f"file:{DB_PATH}?mode=ro", uri=True)
    try:
        row = conn.execute(
            """
            SELECT ef.original_filename, ef.stored_path, ef.sha256_hash
            FROM evidence_files ef
            JOIN investigation_cases ic ON ef.case_id = ic.id
            WHERE ic.title = ? AND ic.status != 'archived'
            ORDER BY ef.uploaded_at ASC
            LIMIT 1
            """,
            (DEMO_TITLE,),
        ).fetchone()
        if not row:
            return None
        return str(row[0]), Path(row[1]), str(row[2])
    finally:
        conn.close()


def sha256_of(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> int:
    parser = argparse.ArgumentParser(description="Controlled SHA-256 tamper demo for fictional demo case only.")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--list", action="store_true", help="Inspect demo file hash status without changing anything")
    group.add_argument("--tamper", action="store_true", help="Backup demo copy and alter one harmless trailing byte")
    group.add_argument("--restore", action="store_true", help="Restore demo copy from .bak backup")
    args = parser.parse_args()

    found = find_demo_file()
    if not found:
        print("No active fictional demo investigation found. Click 'Try the Demo' in the app first.")
        return 1

    name, target_path, expected_sha = found
    backup_path = target_path.with_suffix(target_path.suffix + ".demo_bak")

    if not target_path.exists():
        print(f"Demo file missing on disk: {target_path}")
        return 1

    current_sha = sha256_of(target_path)
    if args.list:
        print(f"Demo file: {name}")
        print(f"Expected SHA-256: {expected_sha}")
        print(f"Current  SHA-256: {current_sha}")
        print(f"Status: {'OK' if current_sha == expected_sha else 'MISMATCH'}")
        return 0

    if args.tamper:
        if not backup_path.exists():
            backup_path.write_bytes(target_path.read_bytes())
        raw = target_path.read_bytes()
        if current_sha == expected_sha:
            target_path.write_bytes(raw + b"\n")
            print(f"Controlled tamper applied to demo copy '{name}'.")
        else:
            print(f"Demo copy '{name}' is already altered.")
        print(f"Run 'Verify all files' in the UI now to see the SHA-256 MISMATCH warning.")
        return 0

    if args.restore:
        if not backup_path.exists():
            print("No .demo_bak backup found.")
            return 1
        target_path.write_bytes(backup_path.read_bytes())
        backup_path.unlink(missing_ok=True)
        print(f"Restored '{name}' to original SHA-256: {sha256_of(target_path)}")
        return 0

    return 0


if __name__ == "__main__":
    sys.exit(main())
