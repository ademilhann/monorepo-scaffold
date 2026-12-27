package com.ms.api.cs.setting

import org.springframework.boot.context.properties.ConfigurationProperties

@ConfigurationProperties("app")
data class AppSettings(val version: String, val corsOrigin: String)
