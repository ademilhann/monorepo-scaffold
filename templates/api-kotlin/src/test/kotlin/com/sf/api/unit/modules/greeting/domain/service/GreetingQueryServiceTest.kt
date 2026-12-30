package com.sf.api.unit.modules.greeting.domain.service

import com.sf.api.modules.greeting.domain.GreetingName
import com.sf.api.modules.greeting.domain.client.AudienceClient
import com.sf.api.modules.greeting.domain.service.GreetingQueryService
import com.sf.api.tech.lang.Fault
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class GreetingQueryServiceTest {

    private val service = GreetingQueryService(object : AudienceClient {
        override fun defaultName() = "World"
    })

    @Test
    fun `without a name the default audience is greeted`() {
        assertThat(service.greet("  ").message).isEqualTo("Hello World")
    }

    @Test
    fun `a name is greeted`() {
        assertThat(service.greet(" Ada ").message).isEqualTo("Hello Ada")
    }

    @Test
    fun `a name may have fifty characters`() {
        service.greet("é".repeat(GreetingName.MAX_LENGTH))

        assertThatThrownBy { service.greet("é".repeat(GreetingName.MAX_LENGTH + 1)) }
            .isInstanceOf(Fault::class.java)
            .hasMessage("greeting.name-too-long")
    }
}
