import org.springframework.boot.gradle.plugin.SpringBootPlugin

plugins {
    id("org.springframework.boot") version "4.2.1" apply false
}

subprojects {
    apply(plugin = "java")

    group = "com.mirro"
    version = "1.0.0"

    repositories {
        mavenCentral()
    }

    extensions.configure<JavaPluginExtension> {
        toolchain {
            languageVersion = JavaLanguageVersion.of(21)
        }
    }

    dependencies {
        val springBootBom = platform(SpringBootPlugin.BOM_COORDINATES)
        listOf("implementation", "compileOnly", "annotationProcessor", "testCompileOnly", "testAnnotationProcessor")
            .forEach { configuration -> add(configuration, springBootBom) }

        add("compileOnly", "org.projectlombok:lombok")
        add("annotationProcessor", "org.projectlombok:lombok")
        add("testCompileOnly", "org.projectlombok:lombok")
        add("testAnnotationProcessor", "org.projectlombok:lombok")

        add("testImplementation", "org.springframework.boot:spring-boot-starter-test")
        add("testRuntimeOnly", "org.junit.platform:junit-platform-launcher")
    }

    tasks.withType<JavaCompile> {
        options.encoding = "UTF-8"
        options.compilerArgs.addAll(listOf("-parameters", "-Xlint:deprecation"))
    }

    tasks.withType<Test> {
        useJUnitPlatform()
        // Integration tests in every module migrate their embedded database with the API's Flyway scripts.
        systemProperty("mirro.migrations", rootProject.file("api/src/main/resources/db/migration").absolutePath)
        testLogging {
            events("failed")
            exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL
        }
    }
}
