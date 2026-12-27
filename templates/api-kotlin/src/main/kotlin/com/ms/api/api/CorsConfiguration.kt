package com.ms.api.api

import com.ms.api.cs.setting.AppSettings
import org.springframework.context.annotation.Configuration
import org.springframework.web.servlet.config.annotation.CorsRegistry
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer

@Configuration
class CorsConfiguration(private val settings: AppSettings) : WebMvcConfigurer {

    override fun addCorsMappings(registry: CorsRegistry) {
        if (settings.corsOrigin.isNotBlank()) {
            registry.addMapping("/**").allowedOrigins(settings.corsOrigin)
        }
    }
}
