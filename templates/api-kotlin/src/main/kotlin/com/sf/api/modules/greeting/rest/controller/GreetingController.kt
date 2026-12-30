package com.sf.api.modules.greeting.rest.controller

import com.sf.api.modules.greeting.rest.dto.resp.ReadGreetingResponse
import com.sf.api.modules.greeting.rest.manager.GreetingManager
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

@RestController
class GreetingController(private val manager: GreetingManager) {

    @GetMapping("/api/v1/greetings")
    fun read(@RequestParam(required = false) name: String?): ReadGreetingResponse = manager.read(name)
}
