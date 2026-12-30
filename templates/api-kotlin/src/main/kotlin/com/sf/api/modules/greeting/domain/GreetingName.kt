package com.sf.api.modules.greeting.domain

import com.sf.api.tech.lang.Fault
import com.sf.api.tool.text.cleaned

@ConsistentCopyVisibility
data class GreetingName private constructor(val value: String) {

    companion object {
        const val MAX_LENGTH = 50

        fun of(text: String): GreetingName {
            val name = text.cleaned()
            if (name.codePointCount(0, name.length) > MAX_LENGTH) throw Fault("greeting.name-too-long")
            return GreetingName(name)
        }
    }
}
