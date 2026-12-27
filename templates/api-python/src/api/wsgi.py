import json
import logging
from collections.abc import Callable, Iterable, Mapping
from dataclasses import asdict, dataclass
from http import HTTPStatus
from typing import Any
from urllib.parse import parse_qsl
from wsgiref.types import StartResponse, WSGIEnvironment

from tech.fault import Fault

UNEXPECTED = "unexpected"
READY_ROUTE = "GET /_monitoring/ready"

Endpoint = Callable[[Mapping[str, str]], Any]


@dataclass(frozen=True)
class Answer:
    status: HTTPStatus
    body: bytes
    content_type: str = "application/json"


def as_json(status: HTTPStatus, content: Mapping[str, Any]) -> Answer:
    return Answer(status, json.dumps(content, ensure_ascii=False, separators=(",", ":")).encode())


@dataclass(frozen=True)
class Application:
    routes: Mapping[str, Endpoint]
    cors_origin: str

    def __call__(self, environ: WSGIEnvironment, start_response: StartResponse) -> Iterable[bytes]:
        answer = self._answer(environ)
        headers = [("Content-Type", answer.content_type), ("Content-Length", str(len(answer.body)))]
        if self.cors_origin:
            headers.append(("Access-Control-Allow-Origin", self.cors_origin))
        start_response(f"{answer.status.value} {answer.status.phrase}", headers)
        return [answer.body]

    def _answer(self, environ: WSGIEnvironment) -> Answer:
        route = f"{environ['REQUEST_METHOD']} {environ.get('PATH_INFO', '/')}"
        if route == READY_ROUTE:
            return Answer(HTTPStatus.OK, b"OK", "text/plain")
        endpoint = self.routes.get(route)
        if endpoint is None:
            return as_json(HTTPStatus.NOT_FOUND, {"code": "not-found"})
        return self._call(endpoint, dict(parse_qsl(environ.get("QUERY_STRING", ""))))

    @staticmethod
    def _call(endpoint: Endpoint, query: Mapping[str, str]) -> Answer:
        try:
            return as_json(HTTPStatus.OK, asdict(endpoint(query)))
        except Fault as fault:
            return as_json(HTTPStatus.BAD_REQUEST, {"code": fault.code})
        except Exception:
            logging.exception("an endpoint failed")
            return as_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"code": UNEXPECTED})
