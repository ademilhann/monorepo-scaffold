package com.sf.api.unit.tool.text

import com.sf.api.tool.text.cleaned
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class TextCleanerTest {

    @Test
    fun `one space stays between words`() {
        assertThat("  Ada \n Lovelace ".cleaned()).isEqualTo("Ada Lovelace")
    }
}
