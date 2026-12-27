package com.ms.api.bff.home

import com.ms.api.cs.setting.AppSettings
import com.ms.api.modules.greeting.domain.GreetingService
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RestController

data class HomeResponse(val greeting: String, val version: String)

@RestController
class HomeController(private val greetings: GreetingService, private val settings: AppSettings) {

    @GetMapping("/bff/v1/home")
    fun home(): HomeResponse = HomeResponse(greetings.greet(name = null).message, settings.version)
}
