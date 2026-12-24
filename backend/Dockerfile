# Builds both Spring Boot apps once, then offers two runnable targets:
#   docker build --target api    -t mirro-api    backend
#   docker build --target worker -t mirro-worker backend
# A host that cannot choose a target sets the build argument APP to "api" or "worker" instead.

ARG APP=api

FROM eclipse-temurin:21-jdk AS build
WORKDIR /src
# Wrapper and build scripts first, so the Gradle download and dependency layers are cached between code changes.
COPY gradlew settings.gradle.kts build.gradle.kts gradle.properties ./
COPY gradle ./gradle
RUN chmod +x gradlew && ./gradlew --version --no-daemon
COPY common ./common
COPY api ./api
COPY worker ./worker
COPY devdb ./devdb
RUN ./gradlew :api:bootJar :worker:bootJar --no-daemon

FROM eclipse-temurin:21-jre AS runtime
RUN groupadd --system mirro && useradd --system --gid mirro --home-dir /app mirro
WORKDIR /app
USER mirro

FROM runtime AS api
ENV JAVA_TOOL_OPTIONS="-Xmx512m -XX:+ExitOnOutOfMemoryError"
COPY --from=build /src/api/build/libs/api.jar /app/app.jar
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "/app/app.jar"]

FROM runtime AS worker
ENV JAVA_TOOL_OPTIONS="-Xmx256m -XX:+ExitOnOutOfMemoryError"
COPY --from=build /src/worker/build/libs/worker.jar /app/app.jar
EXPOSE 8081
ENTRYPOINT ["java", "-jar", "/app/app.jar"]

FROM ${APP}
