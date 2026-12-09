# ---- build the jar with Maven (Java 21)
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /build
COPY pom.xml .
RUN mvn -q dependency:go-offline
COPY src ./src
RUN mvn -q -DskipTests package

# ---- run it
FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /build/target/prism-backend.jar app.jar
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]
