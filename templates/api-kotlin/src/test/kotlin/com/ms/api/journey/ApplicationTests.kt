package com.ms.api.journey

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT
import org.springframework.boot.test.web.server.LocalServerPort
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.net.http.HttpResponse.BodyHandlers

@SpringBootTest(webEnvironment = RANDOM_PORT, properties = ["app.version=1.2.3", "app.cors-origin=*"])
class ApplicationTests(@param:LocalServerPort private val port: Int) {

    private val client = HttpClient.newHttpClient()

    @Test
    fun `the application is ready`() {
        assertThat(get("/_monitoring/ready").body()).isEqualTo("OK")
    }

    @Test
    fun `a greeting is sent as json`() {
        assertThat(get("/api/v1/greetings").body()).isEqualTo("""{"message":"Hello World"}""")
        assertThat(get("/api/v1/greetings?name=Ada").body()).isEqualTo("""{"message":"Hello Ada"}""")
    }

    @Test
    fun `a fault becomes a bad request with its code`() {
        val response = get("/api/v1/greetings?name=${"a".repeat(51)}")

        assertThat(response.statusCode()).isEqualTo(400)
        assertThat(response.body()).isEqualTo("""{"code":"greeting.name-too-long"}""")
    }

    @Test
    fun `the home screen gets everything in one call`() {
        assertThat(get("/bff/v1/home").body()).isEqualTo("""{"greeting":"Hello World","version":"1.2.3"}""")
    }

    @Test
    fun `the configured origin may read`() {
        assertThat(get("/api/v1/greetings").headers().firstValue("Access-Control-Allow-Origin")).hasValue("*")
    }

    private fun get(path: String): HttpResponse<String> {
        val request = HttpRequest.newBuilder(URI("http://localhost:$port$path")).header("Origin", "http://app.example")
        return client.send(request.build(), BodyHandlers.ofString())
    }
}
