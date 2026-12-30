package com.sf.api.modules.greeting.rest.dto.converter

import com.sf.api.modules.greeting.domain.Greeting
import com.sf.api.modules.greeting.rest.dto.resp.ReadGreetingResponse
import org.springframework.stereotype.Component

@Component
class GreetingRespConverter {

    fun toReadResponse(greeting: Greeting): ReadGreetingResponse = ReadGreetingResponse(greeting.message)
}
