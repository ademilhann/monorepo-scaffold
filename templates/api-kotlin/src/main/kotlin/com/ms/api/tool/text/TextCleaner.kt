package com.ms.api.tool.text

private val WHITESPACE = Regex("\\s+")

fun String.cleaned(): String = trim().replace(WHITESPACE, " ")
