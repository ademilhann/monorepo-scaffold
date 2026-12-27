package com.ms.api.api.error

import com.ms.api.tech.lang.Fault
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestControllerAdvice

data class ErrorResponse(val code: String)

@RestControllerAdvice
class FaultHandler {

    @ExceptionHandler
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    fun handle(fault: Fault): ErrorResponse = ErrorResponse(fault.code)
}
