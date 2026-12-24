plugins {
    `java-library`
    `java-test-fixtures`
}

val embeddedPostgresVersion = project.property("embeddedPostgresVersion") as String
val mockWebServerVersion = project.property("mockWebServerVersion") as String

dependencies {
    api("org.springframework.boot:spring-boot-starter-data-r2dbc")
    api("org.springframework.boot:spring-boot-starter-webclient")
    api("org.springframework.boot:spring-boot-starter-validation")
    api("org.springframework.security:spring-security-oauth2-jose")
    api("org.postgresql:r2dbc-postgresql")
    api("org.apache.commons:commons-lang3")

    testFixturesApi(platform(org.springframework.boot.gradle.plugin.SpringBootPlugin.BOM_COORDINATES))
    testFixturesApi("io.zonky.test:embedded-postgres:$embeddedPostgresVersion")
    testFixturesApi("org.flywaydb:flyway-core")
    testFixturesImplementation("org.flywaydb:flyway-database-postgresql")
    testFixturesImplementation("org.postgresql:postgresql")

    testImplementation("org.springframework.boot:spring-boot-starter-data-r2dbc-test")
    testImplementation("io.projectreactor:reactor-test")
    testImplementation("com.squareup.okhttp3:mockwebserver:$mockWebServerVersion")
}
