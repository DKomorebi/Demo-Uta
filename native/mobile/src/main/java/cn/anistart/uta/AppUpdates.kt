package cn.anistart.uta

import android.app.Activity
import android.app.Application
import android.content.Intent
import android.content.pm.PackageManager
import android.net.*
import android.provider.Settings
import androidx.compose.runtime.*
import androidx.core.content.FileProvider
import java.io.File
import kotlinx.coroutines.*

internal class AppUpdates(
    private val app: Application,
    private val vm: MusicModel,
    private val scope: CoroutineScope,
) {
    private val pm = app.packageManager
    private val installed =
        pm.getPackageInfo(app.packageName, PackageManager.GET_SIGNING_CERTIFICATES)
    val version = installed.longVersionCode
    private val base = File(app.applicationInfo.sourceDir)
    private val dir = File(app.cacheDir, "updates")
    private val apk = File(dir, "ready.apk")
    private var checkedAt = 0L
    private var pendingPermission = false
    var wifi by mutableStateOf(vm.prefs.getBoolean("updateWifi", false))
        private set

    var release by mutableStateOf<Release?>(null)
        private set

    var busy by mutableStateOf(false)
        private set

    var ready by mutableStateOf(false)
        private set

    var progress by mutableIntStateOf(-1)
        private set

    var status by mutableStateOf("")
        private set

    fun changeWifi(value: Boolean) {
        wifi = value
        vm.prefs.edit().putBoolean("updateWifi", value).apply()
    }

    private fun onWifi(): Boolean {
        val cm = app.getSystemService(ConnectivityManager::class.java)
        return cm.getNetworkCapabilities(cm.activeNetwork)
            ?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true
    }

    fun checkVersion(manual: Boolean = false) {
        if (manual) vm.sheet = "应用更新"
        val now = System.currentTimeMillis()
        if (busy || vm.user.isBlank() || (!manual && now - checkedAt in 0L..21599999L)) return
        checkedAt = now
        busy = true
        status = "正在检查更新"
        scope.launch {
            try {
                val data = vm.api.call("app/update")
                val next = withContext(Dispatchers.IO) { parseRelease(data, version, base) }
                release = next
                ready =
                    withContext(Dispatchers.IO) {
                        if (next == null) {
                            apk.delete()
                            false
                        } else next.full.matches(apk)
                    }
                status = if (next == null) "已是最新版本" else if (ready) "已下载，可安装" else ""
                if (next != null && vm.user.isNotBlank()) {
                    if (
                        !manual &&
                            vm.sheet.isEmpty() &&
                            !vm.full &&
                            now >= vm.prefs.getLong("later${next.code}", 0L)
                    )
                        vm.sheet = "应用更新"
                    if (!manual && wifi && !ready && onWifi()) fetch(next, true)
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                checkedAt = now - 21000000L
                status = if (e is IllegalStateException) e.message ?: "检查失败" else "检查失败，请稍后重试"
            } finally {
                busy = false
            }
        }
    }

    fun later() {
        release?.let {
            vm.prefs
                .edit()
                .putLong("later${it.code}", System.currentTimeMillis() + 86400000L)
                .apply()
        }
        vm.sheet = ""
    }

    private fun validate(file: File, r: Release) {
        check(r.full.matches(file)) { "安装包校验失败" }
        val info = pm.getPackageArchiveInfo(file.path, PackageManager.GET_SIGNING_CERTIFICATES)
        val signers = installed.signingInfo?.apkContentsSigners?.toSet().orEmpty()
        check(
            info != null &&
                info.packageName == app.packageName &&
                info.longVersionCode == r.code &&
                r.code > version &&
                signers.isNotEmpty() &&
                info.signingInfo?.apkContentsSigners?.toSet() == signers
        ) {
            "更新版本或签名不匹配"
        }
    }

    private suspend fun fetch(r: Release, auto: Boolean) =
        withContext(Dispatchers.IO) {
            dir.mkdirs()
            val patch = File(dir, "change.tmp")
            val temp = File(dir, "new.apk")
            fun download(name: String, a: Artifact) {
                if (auto && !onWifi()) error("等待 Wi-Fi")
                progress = 0
                vm.api.downloadUpdate(name, a, if (a == r.full) temp else patch) { percent ->
                    if (progress != percent) {
                        if (auto && !onWifi()) error("等待 Wi-Fi")
                        progress = percent
                    }
                }
            }
            try {
                ready = false
                val merged =
                    if (r.delta == null) false
                    else
                        try {
                            status = "下载增量包"
                            download("$version-${r.code}.dut", r.delta)
                            status = "正在合并"
                            applyDelta(base, patch, temp, r.full.size)
                            validate(temp, r)
                            true
                        } catch (e: CancellationException) {
                            throw e
                        } catch (_: Exception) {
                            false
                        }
                if (!merged) {
                    status = if (r.delta == null) "下载完整包" else "已切换至完整包"
                    download("${r.code}.apk", r.full)
                    status = "正在校验"
                    validate(temp, r)
                }
                check(temp.renameTo(apk)) { "无法保存更新，请检查存储空间" }
                ready = true
                status = "已下载，可安装"
            } finally {
                patch.delete()
                temp.delete()
                progress = -1
            }
        }

    fun resume(activity: Activity) {
        if (pendingPermission) {
            pendingPermission = false
            if (pm.canRequestPackageInstalls()) install(activity) else status = "允许安装后可继续"
        }
    }

    fun install(activity: Activity) {
        val r = release ?: return
        if (busy || vm.user.isBlank()) return
        busy = true
        scope.launch {
            try {
                if (!ready || !apk.exists()) fetch(r, false)
                else withContext(Dispatchers.IO) { validate(apk, r) }
                if (
                    vm.sheet != "应用更新" ||
                        vm.user.isBlank() ||
                        activity.isFinishing ||
                        activity.isDestroyed
                )
                    return@launch
                if (!pm.canRequestPackageInstalls()) {
                    activity.startActivity(
                        Intent(
                            Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                            Uri.parse("package:${app.packageName}"),
                        )
                    )
                    pendingPermission = true
                } else {
                    val uri = FileProvider.getUriForFile(app, "${app.packageName}.updates", apk)
                    activity.startActivity(
                        Intent(Intent.ACTION_VIEW)
                            .setDataAndType(uri, "application/vnd.android.package-archive")
                            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    )
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                ready = false
                status =
                    if (e is IllegalStateException) e.message ?: "更新失败" else "更新失败，请检查网络和存储空间后重试"
            } finally {
                busy = false
            }
        }
    }
}
