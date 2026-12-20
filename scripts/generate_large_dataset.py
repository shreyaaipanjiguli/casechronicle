"""Generate a large synthetic CSV dataset (default 50,000 events) and optionally benchmark CaseChronicle APIs in isolation."""

from __future__ import annotations

import argparse
import csv
import os
import sys
import tempfile
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
BACKEND_DIR = REPO_ROOT / "backend"


def write_synthetic_csv(target_path: Path, count: int) -> Path:
    """Write `count` compact fictional evidence rows safely under 10 MB."""
    base = datetime(2026, 12, 18, 0, 0, 0, tzinfo=timezone.utc)
    event_types = ("login", "file_access", "network_connection", "download", "logout")
    ips = ("192.0.2.10", "192.0.2.11", "198.51.100.20", "203.0.113.5")

    with target_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(["event_id", "timestamp", "event_type", "user_id", "ip_address", "device_id", "summary"])
        for idx in range(count):
            ts = (base + timedelta(seconds=idx * 2)).strftime("%Y-%m-%dT%H:%M:%SZ")
            writer.writerow(
                [
                    f"S{idx:05d}",
                    ts,
                    event_types[idx % len(event_types)],
                    f"u{idx % 20:02d}",
                    ips[idx % len(ips)],
                    f"dev{idx % 8:02d}",
                    "Synthetic benchmark row",
                ]
            )
    return target_path


def run_isolated_benchmark(csv_path: Path) -> None:
    """Benchmark upload, Quick Import, paginated timeline, and 5,000-cap overview against an isolated temp DB."""
    if str(BACKEND_DIR) not in sys.path:
        sys.path.insert(0, str(BACKEND_DIR))

    from fastapi.testclient import TestClient
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker

    from app.core.config import Settings, get_settings
    from app.core.database import Base, get_db
    from app.main import app

    with tempfile.TemporaryDirectory(prefix="cc_perf_") as tmp_dir:
        tmp_path = Path(tmp_dir)
        db_file = tmp_path / "perf.db"
        upload_dir = tmp_path / "uploads"
        upload_dir.mkdir(parents=True, exist_ok=True)

        engine = create_engine(
            f"sqlite:///{db_file.as_posix()}",
            connect_args={"check_same_thread": False},
        )
        Base.metadata.create_all(bind=engine)
        SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

        def override_db():
            db = SessionLocal()
            try:
                yield db
            finally:
                db.close()

        def override_settings():
            return Settings(
                database_url=f"sqlite:///{db_file.as_posix()}",
                upload_dir=str(upload_dir),
            )

        app.dependency_overrides[get_db] = override_db
        app.dependency_overrides[get_settings] = override_settings
        try:
            with TestClient(app) as client:
                case_id = client.post(
                    "/api/v1/cases",
                    json={"title": "Benchmark 50k Case", "default_timezone": "UTC"},
                ).json()["id"]

                t0 = time.perf_counter()
                up_res = client.post(
                    f"/api/v1/cases/{case_id}/evidence",
                    files=[("files", (csv_path.name, csv_path.read_bytes(), "text/csv"))],
                )
                assert up_res.status_code == 201, up_res.text
                ev_id = up_res.json()["files"][0]["id"]
                t_upload = time.perf_counter() - t0

                t1 = time.perf_counter()
                qi_res = client.post(
                    f"/api/v1/cases/{case_id}/quick-import",
                    json={
                        "evidence_ids": [ev_id],
                        "answers": {ev_id: {"source_timezone": "UTC"}},
                        "default_timezone": "UTC",
                    },
                )
                assert qi_res.status_code == 200, qi_res.text
                qi_data = qi_res.json()
                t_import = time.perf_counter() - t1

                t2 = time.perf_counter()
                tl_res = client.get(f"/api/v1/cases/{case_id}/timeline?page=1&page_size=50")
                assert tl_res.status_code == 200
                tl_data = tl_res.json()
                t_tl_ms = (time.perf_counter() - t2) * 1000.0

                t3 = time.perf_counter()
                ov_res = client.get(f"/api/v1/cases/{case_id}/timeline/overview?group_by=user")
                assert ov_res.status_code == 200
                ov_data = ov_res.json()
                t_ov_ms = (time.perf_counter() - t3) * 1000.0

                print(f"CSV size: {csv_path.stat().st_size / (1024 * 1024):.2f} MB")
                print(f"Upload parse time: {t_upload:.2f}s")
                print(f"Quick Import time: {t_import:.2f}s (usable={qi_data['files'][0]['usable_records']})")
                print(f"Timeline paginated GET (page=1, size=50): {t_tl_ms:.1f} ms (total={tl_data['total']})")
                print(
                    f"Timeline overview GET (cap=5000): {t_ov_ms:.1f} ms "
                    f"(returned={ov_data['returned_events']}, total={ov_data['total_events']}, "
                    f"truncated={ov_data['is_truncated']})"
                )
        finally:
            app.dependency_overrides.clear()
            engine.dispose()


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate large synthetic CSV and optionally run isolated performance check.")
    parser.add_argument("--count", type=int, default=50000, help="Number of synthetic rows to generate (default: 50000)")
    parser.add_argument("--output", type=str, default=None, help="Optional CSV output path (defaults to temp directory)")
    parser.add_argument("--benchmark", action="store_true", help="Run isolated TempDB upload/import/timeline/overview timing check")
    args = parser.parse_args()

    if args.output:
        out_path = Path(args.output)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        write_synthetic_csv(out_path, args.count)
        print(f"Generated {args.count} rows at {out_path} ({out_path.stat().st_size / (1024 * 1024):.2f} MB)")
        if args.benchmark:
            run_isolated_benchmark(out_path)
    else:
        with tempfile.TemporaryDirectory(prefix="cc_csv_") as tmp_dir:
            out_path = Path(tmp_dir) / f"synthetic_{args.count}.csv"
            write_synthetic_csv(out_path, args.count)
            print(f"Generated {args.count} rows at {out_path} ({out_path.stat().st_size / (1024 * 1024):.2f} MB)")
            if args.benchmark:
                run_isolated_benchmark(out_path)


if __name__ == "__main__":
    os.environ.setdefault("PYTHONUTF8", "1")
    main()
