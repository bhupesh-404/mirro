plugins {
    id("org.springframework.boot")
}

val anthropicVersion = project.property("anthropicVersion") as String
val mockWebServerVersion = project.property("mockWebServerVersion") as String
val victoolsVersion = project.property("victoolsVersion") as String

dependencies {
    implementation(project(":common"))
    implementation("org.springframework.boot:spring-boot-starter-webflux")
    implementation("org.springframework.boot:spring-boot-starter-actuator")
    implementation("com.anthropic:anthropic-java:$anthropicVersion")
    implementation("com.github.victools:jsonschema-generator:$victoolsVersion")
    implementation("com.github.victools:jsonschema-module-jackson:$victoolsVersion")

    testImplementation(testFixtures(project(":common")))
    testImplementation("io.projectreactor:reactor-test")
    testImplementation("com.squareup.okhttp3:mockwebserver:$mockWebServerVersion")
}

tasks.bootJar {
    archiveFileName = "worker.jar"
}

tasks.jar {
    enabled = false
}
