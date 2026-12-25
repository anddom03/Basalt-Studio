"""Test-only launcher for the real Basalt router and its upstream swap engines."""
import json
import os
from pathlib import Path
import signal
import sys
import threading

sys.path.insert(0, os.environ["BASALT_SOURCE"])
from serve.tests.test_router import SwapEngine, ByteTokenizer, TEMPLATE, ChatTemplate
from serve.handler import serve
from serve.service import Service
from serve.router import Router

assert sys.argv[1:3] == ["serve", "--config"]
config = json.loads(Path(sys.argv[3]).read_text())
server = config["server"]
# Simulate a pack that rejects a particular context at startup.
if any(m.get("max-context") == 1048576 for m in config["models"]):
    sys.exit("Context exceeds this test model's limit.")
services = []
events = []
for m in config["models"]:
    tok = ByteTokenizer()
    engine = SwapEngine(tok, m["alias"], events)
    engine.model_path = m["model"]
    services.append(Service(engine, tok, ChatTemplate.from_file(TEMPLATE), model_name=m["alias"],
                            fit_max_tokens=m["fit-max-tokens"]))
router = Router(services)
if "--api-key-file" in sys.argv:
    router.shared.api_key = Path(sys.argv[sys.argv.index("--api-key-file") + 1]).read_text().strip()
done = threading.Event()
signal.signal(signal.SIGTERM, lambda *_: done.set())
httpd = serve(router, host=server["host"], port=server["port"])
if not server.get("lazy"):
    router.preload(services[0])
try:
    done.wait()
finally:
    router.stop()
    httpd.shutdown()
    httpd.server_close()
