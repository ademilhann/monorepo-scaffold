package com.sf.api.modules.greeting.rest.manager

import com.sf.api.modules.greeting.domain.service.GreetingQueryService
import com.sf.api.modules.greeting.rest.dto.converter.GreetingRespConverter
import com.sf.api.modules.greeting.rest.dto.resp.ReadGreetingResponse
import org.springframework.stereotype.Component

@Component
class GreetingManager(private val greetings: GreetingQueryService, private val converter: GreetingRespConverter) {

    fun read(name: String?): ReadGreetingResponse = converter.toReadResponse(greetings.greet(name))
}
