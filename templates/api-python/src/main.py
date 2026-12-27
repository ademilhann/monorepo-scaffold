import os
from pathlib import Path

import waitress

from cs.setting import settings_from
from di.app import application

VERSION_FILE = Path(__file__).parent.parent / "VERSION"


def main() -> None:
    settings = settings_from(os.environ, VERSION_FILE.read_text().strip())
    print(f"Hello World from ms-api {settings.version} on http://localhost:{settings.port}", flush=True)
    waitress.serve(application(settings), host="0.0.0.0", port=settings.port, _quiet=True)


if __name__ == "__main__":
    main()
