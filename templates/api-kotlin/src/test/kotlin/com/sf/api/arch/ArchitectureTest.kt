package com.sf.api.arch

import com.tngtech.archunit.core.domain.JavaClass.Predicates.resideInAPackage
import com.tngtech.archunit.core.domain.JavaClasses
import com.tngtech.archunit.core.importer.ClassFileImporter
import com.tngtech.archunit.core.importer.ImportOption.DoNotIncludeTests
import com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes
import com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses
import com.tngtech.archunit.library.dependencies.SlicesRuleDefinition.slices
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.CsvSource
import org.junit.jupiter.params.provider.ValueSource
import org.springframework.web.bind.annotation.RestController

private const val ROOT = "com.sf.api"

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

private val FRAMEWORKS = arrayOf(
    "org.springframework.web..",
    "org.springframework.http..",
    "org.springframework.boot..",
    "org.springframework.data..",
    "org.hibernate..",
    "jakarta..",
    "tools.jackson..",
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
    fun `slices reach each other through a client or a message only`(ring: String) {
        slices().matching("$ROOT.$ring.(*)..").should().notDependOnEachOther()
            .ignoreDependency(resideInAPackage("$ROOT.modules.*.infrastructure.client.."), resideInAPackage("$ROOT.modules.*.domain.."))
            .ignoreDependency(resideInAPackage("$ROOT.modules.*.listener.."), resideInAPackage("$ROOT.modules.*.domain.event.."))
            .check(CLASSES)
    }

    @ParameterizedTest
    @CsvSource(
        "domain, infrastructure",
        "domain, rest",
        "domain, listener",
        "domain, job",
        "infrastructure, rest",
        "infrastructure, listener",
        "infrastructure, job",
        "rest, infrastructure",
        "rest, listener",
    )
    fun `the layers of a slice stay apart`(layer: String, unknown: String) {
        noClasses().that().resideInAPackage("$ROOT.modules.*.$layer..")
            .should().dependOnClassesThat().resideInAPackage("$ROOT.modules.*.$unknown..")
            .allowEmptyShould(true)
            .check(CLASSES)
    }

    @Test
    fun `a domain names no framework beyond the stereotype that wires it`() {
        noClasses().that().resideInAPackage("..domain..")
            .should().dependOnClassesThat().resideInAnyPackage(*FRAMEWORKS)
            .check(CLASSES)
    }

    @Test
    fun `a controller only knows its manager`() {
        noClasses().that().resideInAPackage("..rest.controller..")
            .should().dependOnClassesThat().resideInAnyPackage("..domain..", "..infrastructure..")
            .check(CLASSES)
    }

    @Test
    fun `an endpoint of a slice lives in its controller package`() {
        classes().that().resideInAPackage("$ROOT.modules..").and().areAnnotatedWith(RestController::class.java)
            .should().resideInAPackage("..rest.controller..").andShould().haveSimpleNameEndingWith("Controller")
            .check(CLASSES)
    }

    @Test
    fun `a screen of the bff reads services and never the persistence`() {
        noClasses().that().resideInAPackage("$ROOT.bff..")
            .should().dependOnClassesThat().resideInAnyPackage("..domain.repo..", "..infrastructure..")
            .check(CLASSES)
    }

    @ParameterizedTest
    @CsvSource(
        "CommandHandler, ..domain.command.handler..",
        "Command, ..domain.command..",
        "Repo, ..domain.repo..",
        "Criteria, ..domain.repo.criteria..",
        "QueryService, ..domain.service..",
        "Dao, ..infrastructure..",
        "ClientImpl, ..infrastructure.client..",
        "Manager, ..rest.manager..",
        "Req, ..rest.dto.req..",
        "Response, ..rest.dto.resp..",
        "Listener, ..listener..",
    )
    fun `the name of a class says where it lives`(suffix: String, home: String) {
        classes().that().resideInAPackage("$ROOT.modules..").and().haveNameMatching(".*[a-z]$suffix")
            .should().resideInAPackage(home)
            .allowEmptyShould(true)
            .check(CLASSES)
    }

    @Test
    fun `the innermost rings run without spring`() {
        noClasses().that().resideInAnyPackage("$ROOT.tech..", "$ROOT.tool..")
            .should().dependOnClassesThat().resideInAPackage("org.springframework..")
            .check(CLASSES)
    }
}
