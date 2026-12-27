package com.ms.api.unit.modules.greeting.domain

import com.ms.api.modules.greeting.domain.GreetingName
import com.ms.api.modules.greeting.domain.GreetingService
import com.ms.api.modules.greeting.domain.spi.AudienceClient
import com.ms.api.tech.lang.Fault
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class GreetingServiceTest {

    private val service = GreetingService(object : AudienceClient {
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
