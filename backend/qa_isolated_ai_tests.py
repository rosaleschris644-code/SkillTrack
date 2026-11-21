"""Explicit opt-in isolated local PostgreSQL QA. Never loads project .env files."""
import json
import os
from pathlib import Path
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile


def main():
    binary = Path(r"C:\Program Files\PostgreSQL\18\bin")
    port = 55432
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", port))
    root = Path(tempfile.mkdtemp(prefix="skilltrack-ai-db-qa-" )).resolve()
    data = root / "data"
    password_file = root / "bootstrap-password"
    # Retain only OS necessities; no inherited DB/provider/email configuration.
    clean = {key: value for key, value in os.environ.items()
             if key.upper() in {"SYSTEMROOT", "WINDIR", "COMSPEC", "SYSTEMDRIVE", "TEMP", "TMP", "PATH"}}
    os.environ.clear()
    os.environ.update(clean)
    sid_data = subprocess.check_output(["whoami", "/user", "/fo", "csv", "/nh"], text=True)
    import csv
    sid = next(csv.reader([sid_data.strip()]))[1]
    subprocess.run(["icacls", str(root), "/inheritance:r", "/grant:r", f"*{sid}:(OI)(CI)F"],
                   check=True, capture_output=True)
    password = secrets.token_urlsafe(32)
    # File is beneath the newly private directory and removed immediately after initdb.
    with password_file.open("x", encoding="utf-8") as stream:
        stream.write(password + "\n")
    started = False
    verified = False
    stage = "initdb"
    print("Disposable directory:", root, flush=True)
    try:
        result = subprocess.run([str(binary / "initdb.exe"), "-D", str(data), "-U", "skilltrack_ai_qa",
                                 "--auth=scram-sha-256", "--encoding=UTF8", "--locale=C",
                                 f"--pwfile={password_file}"], capture_output=True, text=True, timeout=120)
        password_file.unlink()
        if result.returncode:
            # Never echo native output that might contain sensitive values.
            print("BLOCKED: initdb failed; partial directory preserved; exit", result.returncode, flush=True)
            return 2
        control = subprocess.check_output([str(binary / "pg_controldata.exe"), str(data)], text=True)
        system_id = next(line.split(":", 1)[1].strip() for line in control.splitlines()
                         if line.startswith("Database system identifier:"))
        stage = "pg_ctl start"
        started = True  # Also attempt a scoped stop after a partial startup.
        result = subprocess.run([str(binary / "pg_ctl.exe"), "-D", str(data), "-l", str(root / "server.log"),
                                 "-o", f"-h 127.0.0.1 -p {port}", "-w", "start"],
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=30)
        if result.returncode:
            print("BLOCKED: pg_ctl start failed; directory preserved; exit", result.returncode, flush=True)
            return 2
        stage = "pg_isready"
        subprocess.run([str(binary / "pg_isready.exe"), "-h", "127.0.0.1", "-p", str(port), "-t", "5"], check=True, timeout=10)
        passfile = root / "connection-password"
        with passfile.open("x", encoding="utf-8") as stream:
            stream.write(f"127.0.0.1:{port}:*:skilltrack_ai_qa:{password}\n")
        os.environ["PGPASSFILE"] = str(passfile)
        stage = "authenticated psql"
        result = subprocess.run([str(binary / "psql.exe"), "-X", "-w", "-v", "ON_ERROR_STOP=1",
                                 f"host=127.0.0.1 port={port} dbname=postgres user=skilltrack_ai_qa connect_timeout=5",
                                 "-At", "-c", "SELECT inet_server_addr(),inet_server_port(),current_database(),current_user,current_setting('server_version')"],
                                capture_output=True, text=True, timeout=12)
        if result.returncode:
            print("BLOCKED at authenticated psql:", result.stderr.replace(password, "[redacted]")[-1500:], flush=True)
            return 2
        print("Authenticated psql:", result.stdout.strip(), flush=True)
        stage = "authenticated psycopg"
        import psycopg
        with psycopg.connect(host="127.0.0.1", port=port, dbname="postgres", user="skilltrack_ai_qa",
                             password=password, sslmode="disable", gssencmode="disable", connect_timeout=5, autocommit=True) as conn:
            with conn.cursor() as cursor:
                # inet::text includes /32; host(inet) returns the bare address
                # required by the exact loopback comparison below.
                cursor.execute("SELECT host(inet_server_addr()), inet_server_port(), current_database(), current_user, current_setting('data_directory'), current_setting('listen_addresses'), (SELECT system_identifier::text FROM pg_control_system()), (SELECT rolcreatedb FROM pg_roles WHERE rolname=current_user)")
                host, actual_port, db, role, directory, listeners, actual_id, createdb = cursor.fetchone()
                stage = "cluster identity/capability guard"
                print(json.dumps({"connected_host": host, "connected_port": actual_port,
                                  "connected_database": db, "connected_user": role,
                                  "listen_addresses": listeners, "system_id_matches": actual_id == system_id,
                                  "data_directory_matches": Path(directory).resolve() == data.resolve(),
                                  "rolcreatedb": createdb}), flush=True)
                for label, actual, expected in (
                    ("server address", host, "127.0.0.1"),
                    ("server port", actual_port, port),
                    ("maintenance database", db, "postgres"),
                    ("authenticated role", role, "skilltrack_ai_qa"),
                    ("loopback-only listener", listeners, "127.0.0.1"),
                    ("cluster system identifier", actual_id, system_id),
                    ("CREATE DATABASE attribute", createdb, True),
                ):
                    if actual != expected:
                        raise RuntimeError(f"Isolation check failed: {label}")
                stage = "data-directory guard"
                if Path(directory).resolve() != data.resolve():
                    raise RuntimeError("Isolation check failed: data directory")
                stage = "test-database absence guard"
                test_name = "test_skilltrack_ai_" + secrets.token_hex(6)
                cursor.execute("SELECT count(*) FROM pg_database WHERE datname=%s", (test_name,))
                if cursor.fetchone()[0] != 0:
                    raise RuntimeError("Isolation check failed: test database already exists")
        verified = True
        print("Authenticated psycopg: PASS (SSL/GSS disabled; exact cluster identity matched)", flush=True)
        stage = "Django tests"
        os.environ.update(PYTHON_DOTENV_DISABLED="1", PYTHONDONTWRITEBYTECODE="1",
                          DJANGO_SETTINGS_MODULE="config.settings", DJANGO_SECRET_KEY=secrets.token_urlsafe(32),
                          DB_HOST=host, DB_PORT=str(port), DB_NAME=db, DB_USER=role, DB_PASSWORD=password,
                          AI_QUESTION_MULTI_PROVIDER_ENABLED="False")
        from django.conf import settings
        settings.DATABASES["default"]["TEST"] = {"NAME": test_name}
        settings.DATABASES["default"]["OPTIONS"] = {"sslmode": "disable", "gssencmode": "disable", "connect_timeout": 5}
        settings.EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
        # The APIClient uses local HTTP. Keep production hardening unchanged
        # in application settings, but do not redirect isolated test requests.
        settings.SECURE_SSL_REDIRECT = False
        resolved = settings.DATABASES["default"]
        assert resolved["ENGINE"] == "django.db.backends.postgresql"
        assert (resolved["HOST"], resolved["PORT"], resolved["NAME"], resolved["USER"]) == (host, str(port), db, role)
        assert resolved["TEST"]["NAME"] == test_name
        assert not any(key in os.environ for key in ("DATABASE_URL", "GEMINI_API_KEY", "GROQ_API_KEY", "CLOUDFLARE_API_TOKEN"))
        print(json.dumps({"host": host, "port": port, "maintenance_database": db, "test_database": test_name,
                          "user": role, "system_id": system_id, "listen_addresses": listeners,
                          "createdb": createdb, "dotenv_disabled": True}), flush=True)
        import django
        django.setup()
        from django.test.runner import DiscoverRunner
        from unittest.mock import patch
        labels = ["assessments.test_essay_suggestion_api_multi_provider",
                  "assessments.test_essay_grading_suggestions", "assessments.test_essay_grading",
                  "assessments.test_api_recommendations", "assessments.test_recommendations_multi_provider",
                  "assessments.test_essay_suggestion_multi_provider", "assessments.test_api_ai_question_drafts",
                  "assessments.test_question_generation", "assessments.test_document_typed_drafts",
                  "assessments.test_question_generation_integration.GenerationServiceIntegrationTests"]
        # Block real network transports, not adapters: transport-integration
        # tests exercise real adapters using httpx.MockTransport.
        with patch("httpx.AsyncHTTPTransport.handle_async_request", side_effect=AssertionError("Real provider transport prohibited")), \
             patch("httpx.HTTPTransport.handle_request", side_effect=AssertionError("Real provider transport prohibited")):
            failures = DiscoverRunner(verbosity=1, interactive=False).run_tests(labels)
        return int(bool(failures))
    except Exception as exc:
        print(f"BLOCKED at {stage}: {type(exc).__name__}: {str(exc).replace(password, '[redacted]')[:1500]}", flush=True)
        return 2
    finally:
        if started:
            stopped = subprocess.run([str(binary / "pg_ctl.exe"), "-D", str(data), "-m", "fast", "-w", "stop"],
                                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=30)
            print("Temporary cluster stopped:", stopped.returncode == 0, flush=True)
            if stopped.returncode == 0:
                assert root.parent == Path(tempfile.gettempdir()).resolve()
                assert root.name.startswith("skilltrack-ai-db-qa-") and not root.is_symlink() and not root.is_junction()
                shutil.rmtree(root)
                print("Removed only this disposable cluster and its credentials.", flush=True)


if __name__ == "__main__":
    sys.dont_write_bytecode = True
    raise SystemExit(main())
