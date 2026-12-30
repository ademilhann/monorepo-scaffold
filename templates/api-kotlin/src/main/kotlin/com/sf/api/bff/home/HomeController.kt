package com.sf.api.bff.home

import com.sf.api.cs.setting.AppSettings
import com.sf.api.modules.greeting.domain.service.GreetingQueryService
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RestController

data class HomeResponse(val greeting: String, val version: String)

@RestController
class HomeController(private val greetings: GreetingQueryService, private val settings: AppSettings) {

    @GetMapping("/bff/v1/home")
    fun home(): HomeResponse = HomeResponse(greetings.greet(name = null).message, settings.version)
}
