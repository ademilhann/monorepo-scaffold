package com.ms.api.arch

import com.tngtech.archunit.core.domain.JavaClasses
import com.tngtech.archunit.core.importer.ClassFileImporter
import com.tngtech.archunit.core.importer.ImportOption.DoNotIncludeTests
import com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses
import com.tngtech.archunit.library.dependencies.SlicesRuleDefinition.slices
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource

private const val ROOT = "com.ms.api"

private val CLASSES: JavaClasses = ClassFileImporter().withImportOption(DoNotIncludeTests()).importPackages(ROOT)

private val OUTER_RINGS = mapOf(
    "tech" to listOf("tool", "cs", "iam", "modules", "api", "bff"),
    "tool" to listOf("cs", "iam", "modules", "api", "bff"),
    "cs" to listOf("iam", "modules", "api", "bff"),
    "iam" to listOf("cs", "modules", "api", "bff"),
    "modules" to listOf("api", "bff"),
    "api" to listOf("bff"),
    "bff" to listOf("api"),
)

class ArchitectureTest {

    @ParameterizedTest
    @ValueSource(strings = ["tech", "tool", "cs", "iam", "modules", "api", "bff"])
    fun `dependencies point inward`(ring: String) {
        val outer = OUTER_RINGS.getValue(ring).map { "$ROOT.$it.." }.toTypedArray()

        noClasses().that().resideInAPackage("$ROOT.$ring..")
            .should().dependOnClassesThat().resideInAnyPackage(*outer)
            .check(CLASSES)
    }

    @ParameterizedTest
    @ValueSource(strings = ["cs", "iam", "modules"])
    fun `slices do not reach into each other`(ring: String) {
        slices().matching("$ROOT.$ring.(*)..").should().notDependOnEachOther().check(CLASSES)
    }

    @Test
    fun `a domain knows neither its infrastructure nor its rest layer`() {
        noClasses().that().resideInAPackage("..domain..")
            .should().dependOnClassesThat().resideInAnyPackage("..infrastructure..", "..rest..")
            .check(CLASSES)
    }

    @Test
    fun `a domain names no framework beyond the stereotype that wires it`() {
        noClasses().that().resideInAPackage("..domain..")
            .should().dependOnClassesThat().resideInAnyPackage("org.springframework.web..", "org.springframework.boot..", "jakarta..", "tools.jackson..")
            .check(CLASSES)
    }

    @Test
    fun `the innermost rings run without spring`() {
        noClasses().that().resideInAnyPackage("$ROOT.tech..", "$ROOT.tool..")
            .should().dependOnClassesThat().resideInAPackage("org.springframework..")
            .check(CLASSES)
    }
}
