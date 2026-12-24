plugins {
    application
}

val embeddedPostgresVersion = project.property("embeddedPostgresVersion") as String

dependencies {
    implementation("io.zonky.test:embedded-postgres:$embeddedPostgresVersion")
    implementation("org.postgresql:postgresql")
    runtimeOnly("ch.qos.logback:logback-classic")
}

application {
    mainClass = "com.mirro.devdb.DevDatabase"
}

tasks.named<JavaExec>("run") {
    // Run from the repository root so the data directory lands in <repo>/.devdb/pgdata.
    workingDir = rootProject.projectDir.parentFile
    standardInput = System.`in`
}
