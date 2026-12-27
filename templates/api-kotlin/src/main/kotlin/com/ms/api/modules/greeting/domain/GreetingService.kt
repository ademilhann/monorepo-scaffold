package com.ms.api.modules.greeting.domain

import com.ms.api.modules.greeting.domain.spi.AudienceClient
import org.springframework.stereotype.Service

@Service
class GreetingService(private val audience: AudienceClient) {

    fun greet(name: String?): Greeting {
        val greeted = GreetingName.of(if (name.isNullOrBlank()) audience.defaultName() else name)
        return Greeting("Hello ${greeted.value}")
    }
}
