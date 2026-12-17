#!/usr/bin/env python3
"""Ein Schein-`claude` für Tests: spricht dasselbe stream-json wie Claude Code `-p`.

Steuerung über Umgebungsvariablen:
  FAKE_CLAUDE_LOG   Datei, in die jeder Aufruf (argv, stdin, Systemprompt) als JSON-Zeile geschrieben wird
  FAKE_CLAUDE_MODUS normal | login | unbekannt | ohne_partials
"""
import json
import os
import sys
import uuid

argv = sys.argv[1:]

if "--version" in argv:
    print("9.9.9 (Fake Claude)")
    sys.exit(0)
if "--help" in argv:
    print("Options: --include-partial-messages --permission-mode --tools --allowedTools "
          "--disallowedTools --add-dir --effort --session-id --resume --model")
    sys.exit(0)


def wert(flag):
    if flag in argv:
        i = argv.index(flag)
        return argv[i + 1] if i + 1 < len(argv) else None
    return None


prompt_datei = wert("--append-system-prompt-file")
if prompt_datei and not os.path.exists(prompt_datei):
    print(f"Error: Append system prompt file not found: {prompt_datei}", file=sys.stderr)
    sys.exit(1)

eingabe = sys.stdin.read()
system = open(prompt_datei, encoding="utf-8").read() if prompt_datei else ""
modus = os.environ.get("FAKE_CLAUDE_MODUS", "normal")
log = os.environ.get("FAKE_CLAUDE_LOG")
if log:
    with open(log, "a", encoding="utf-8") as f:
        f.write(json.dumps({"argv": argv, "stdin": eingabe, "system": system, "cwd": os.getcwd()}) + "\n")

sid = wert("--session-id") or wert("--resume") or str(uuid.uuid4())


def aus(obj):
    print(json.dumps(obj, ensure_ascii=False), flush=True)


aus({"type": "system", "subtype": "init", "session_id": sid, "model": "fake-modell", "tools": []})

if modus == "login":
    aus({"type": "result", "subtype": "success", "is_error": True,
         "result": "Invalid API key · Please run /login", "session_id": sid})
    sys.exit(1)
if modus == "unbekannt" and wert("--resume"):
    print(f"No conversation found with session ID: {sid}", file=sys.stderr)
    sys.exit(1)

antwort = f"Echo: {eingabe.strip()[:60]}"
mid = "msg_" + uuid.uuid4().hex[:8]
if modus != "ohne_partials":
    aus({"type": "stream_event", "event": {"type": "message_start", "message": {"id": mid}}})
    aus({"type": "stream_event", "event": {"type": "content_block_start", "index": 0,
                                           "content_block": {"type": "text", "text": ""}}})
    for i in range(0, len(antwort), 7):
        aus({"type": "stream_event", "event": {"type": "content_block_delta", "index": 0,
                                               "delta": {"type": "text_delta", "text": antwort[i:i + 7]}}})
    aus({"type": "stream_event", "event": {"type": "content_block_start", "index": 1,
                                           "content_block": {"type": "tool_use", "id": "toolu_1", "name": "WebSearch",
                                                             "input": {}}}})
aus({"type": "assistant", "message": {"id": mid, "content": [
    {"type": "text", "text": antwort},
    {"type": "tool_use", "id": "toolu_1", "name": "WebSearch", "input": {"query": "orangene Wohnung"}},
]}})
aus({"type": "user", "message": {"content": [{"type": "tool_result", "tool_use_id": "toolu_1", "content": "ok"}]}})
aus({"type": "result", "subtype": "success", "is_error": False, "result": antwort, "session_id": sid,
     "total_cost_usd": 0.0012, "duration_ms": 42, "num_turns": 2})
