package com.ms.api.modules.greeting.rest.controller

import com.ms.api.modules.greeting.domain.Greeting
import com.ms.api.modules.greeting.domain.GreetingService
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

@RestController
class GreetingController(private val service: GreetingService) {

    @GetMapping("/api/v1/greetings")
    fun greet(@RequestParam(required = false) name: String?): Greeting = service.greet(name)
}
