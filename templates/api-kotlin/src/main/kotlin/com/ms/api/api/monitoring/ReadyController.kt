package com.ms.api.api.monitoring

import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RestController

@RestController
class ReadyController {

    @GetMapping("/_monitoring/ready")
    fun ready(): String = "OK"
}
