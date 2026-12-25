buildscript {
    if (project.hasProperty("preview")) {
        repositories { google(); mavenCentral() }
        dependencies { classpath("app.cash.paparazzi:paparazzi-gradle-plugin:1.3.5") }
    }
}
plugins {
    id("com.android.application") version "8.9.2"
    id("org.jetbrains.kotlin.android") version "2.1.20"
    id("org.jetbrains.kotlin.plugin.compose") version "2.1.20"
}
if (project.hasProperty("preview")) apply(plugin = "app.cash.paparazzi")
android {
    if (project.hasProperty("preview")) sourceSets["test"].java.srcDir("src/preview/java")
    namespace = "cn.anistart.uta"
    compileSdk = 35
    defaultConfig {
        applicationId = "cn.anistart.uta"
        minSdk = 28
        targetSdk = 35
        versionCode = 20024
        versionName = "beta"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    buildFeatures { compose = true; buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
dependencies {
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    testImplementation("org.json:json:20240303")
    implementation(platform("androidx.compose:compose-bom:2025.04.01"))
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.activity:activity-compose:1.10.1")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.7")
    implementation("androidx.media3:media3-exoplayer:1.6.1")
    implementation("androidx.media3:media3-session:1.6.1")
    implementation("io.coil-kt:coil-compose:2.7.0")
    testImplementation("junit:junit:4.13.2")
}
