# Build and test with Maven, then run on a small Java runtime image.
FROM maven:3.9-eclipse-temurin-17 AS build
WORKDIR /workspace
COPY pom.xml ./
# Download dependencies first so Docker can cache this layer.
RUN mvn -B -q dependency:go-offline
COPY src ./src
# Runs the tests too: the image is not built if a test fails.
RUN mvn -B -q package

FROM eclipse-temurin:17-jre
RUN useradd --create-home appuser
WORKDIR /app
COPY --from=build /workspace/target/order-service.jar app.jar
USER appuser
EXPOSE 8082
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
