import io
from unittest import TestCase
from wsgiref.types import WSGIEnvironment
from wsgiref.util import setup_testing_defaults

from cs.setting import Settings
from di.app import application


class AppTest(TestCase):
    app = staticmethod(application(Settings(port=0, cors_origin="*", version="1.2.3")))

    def get(self, path: str, query: str = "") -> tuple[str, dict[str, str], str]:
        environ: WSGIEnvironment = {"PATH_INFO": path, "QUERY_STRING": query, "wsgi.input": io.BytesIO()}
        setup_testing_defaults(environ)
        seen: list[tuple[str, dict[str, str]]] = []
        body = b"".join(self.app(environ, lambda status, headers: seen.append((status, dict(headers)))))
        return *seen[0], body.decode()

    def test_the_endpoints_answer(self) -> None:
        cases = [
            ("/_monitoring/ready", "", "200 OK", "OK"),
            ("/api/v1/greetings", "", "200 OK", '{"message":"Hello World"}'),
            ("/api/v1/greetings", "name=Ada", "200 OK", '{"message":"Hello Ada"}'),
            ("/api/v1/greetings", "name=" + "a" * 51, "400 Bad Request", '{"code":"greeting.name-too-long"}'),
            ("/bff/v1/home", "", "200 OK", '{"greeting":"Hello World","version":"1.2.3"}'),
            ("/nothing", "", "404 Not Found", '{"code":"not-found"}'),
        ]
        for path, query, status, body in cases:
            with self.subTest(path=path, query=query):
                answered, _, text = self.get(path, query)
                self.assertEqual((status, body), (answered, text))

    def test_the_configured_origin_may_read(self) -> None:
        _, headers, _ = self.get("/api/v1/greetings")
        self.assertEqual("*", headers["Access-Control-Allow-Origin"])
