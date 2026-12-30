package com.sf.api.modules.greeting.domain.service

import com.sf.api.modules.greeting.domain.Greeting
import com.sf.api.modules.greeting.domain.GreetingName
import com.sf.api.modules.greeting.domain.client.AudienceClient
import org.springframework.stereotype.Service

@Service
class GreetingQueryService(private val audience: AudienceClient) {

    fun greet(name: String?): Greeting {
        val greeted = GreetingName.of(if (name.isNullOrBlank()) audience.defaultName() else name)
        return Greeting("Hello ${greeted.value}")
    }
}
