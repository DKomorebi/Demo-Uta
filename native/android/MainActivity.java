package cn.anistart.uta;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipEntry;

public final class MainActivity extends Activity {
    private static native int boot(String js, String home, String ready);
    private static String address;
    private static boolean launched;
    private static volatile boolean stopped;
    private static final int NIGHT = Color.rgb(16, 19, 33);
    private WebView web;
    private TextView splash;
    private String origin;
    private String download;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(NIGHT);
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            if (android.os.Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets i = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(i.left,i.top,i.right,i.bottom);
            }
            return insets;
        });
        web = new WebView(this);
        web.setBackgroundColor(NIGHT);
        web.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
        root.addView(web);
        splash = new TextView(this);
        splash.setBackgroundColor(NIGHT);
        splash.setTextColor(Color.rgb(255,217,138));
        splash.setTextSize(22);
        splash.setGravity(Gravity.CENTER);
        splash.setText("でも、歌");
        root.addView(splash);
        setContentView(root);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                return !req.getUrl().toString().startsWith(origin);
            }
            @Override public void onPageFinished(WebView view, String url) {
                if (!url.equals(origin)) return;
                launched = true;
                CookieManager.getInstance().flush();
                splash.animate().alpha(0).setDuration(220).withEndAction(() -> splash.setVisibility(TextView.GONE)).start();
            }
        });
        web.setDownloadListener((url, ua, content, mime, length) -> {
            if (!url.startsWith(origin + "api/download/")) return;
            download = url;
            String song = Uri.parse(url).getQueryParameter("name");
            Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("audio/mpeg").addCategory(Intent.CATEGORY_OPENABLE);
            save.putExtra(Intent.EXTRA_TITLE, (song == null ? "Demo-Uta" : song) + ".mp3");
            startActivityForResult(save, 12);
        });
        new Thread(() -> {
            try {
                String url = startRuntime(getFilesDir());
                runOnUiThread(() -> {
                    if (isDestroyed()) return;
                    origin = url.substring(0, url.indexOf("/open/")) + "/";
                    web.loadUrl(launched ? origin : url);
                });
            } catch (Exception | LinkageError e) {
                runOnUiThread(() -> splash.setText("音乐服务启动失败\n请检查可用空间并重启应用"));
            }
        }, "uta-init").start();
    }

    private String startRuntime(File home) throws Exception {
        // Activity 重建时复用进程内的音乐服务，避免重复启动 Node 运行时。
        synchronized (MainActivity.class) {
            if (address != null) return address;
            System.loadLibrary("c++_shared");
            System.loadLibrary("node");
            System.loadLibrary("uta");
            File runtime = new File(home,"runtime");
            String version = String.valueOf(getPackageManager().getPackageInfo(getPackageName(),0).lastUpdateTime);
            File marker = new File(runtime, "installed-" + version);
            if (!marker.exists()) {
                try (ZipInputStream zip = new ZipInputStream(new BufferedInputStream(getAssets().open("bundle.zip")))) {
                    ZipEntry entry;
                    while ((entry = zip.getNextEntry()) != null) {
                        if (entry.isDirectory()) continue;
                        File file = new File(runtime, entry.getName());
                        if (!file.getCanonicalPath().startsWith(runtime.getCanonicalPath()+"/")) throw new IOException();
                        file.getParentFile().mkdirs();
                        try (FileOutputStream out = new FileOutputStream(file)) { copy(zip, out); }
                    }
                }
                marker.createNewFile();
            }
            // 每次启动使用独立的就绪文件，避免读取上次运行遗留的地址。
            final File ready = new File(home,"ready-" + UUID.randomUUID());
            final String script = new File(runtime,"server.cjs").getAbsolutePath();
            new Thread(null, () -> {
                boot(script, home.getAbsolutePath(), ready.getName());
                stopped = true;
            }, "uta-service", 8 * 1024 * 1024).start();
            for (int i = 0; i < 600 && !stopped; i++) {
                if (ready.exists()) {
                    try (BufferedReader reader = new BufferedReader(new InputStreamReader(new FileInputStream(ready), StandardCharsets.UTF_8))) {
                        String value = reader.readLine();
                        if (!value.matches("http://127\\.0\\.0\\.1:[0-9]+/open/[a-f0-9]{64}")) throw new IOException();
                        address = value;
                    }
                    ready.delete();
                    return address;
                }
                Thread.sleep(50);
            }
            throw new IOException();
        }
    }

    private static void copy(InputStream in, OutputStream out) throws IOException {
        byte[] buffer = new byte[65536];
        int n;
        while ((n = in.read(buffer)) != -1) out.write(buffer,0,n);
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code != 12 || result != RESULT_OK || data == null || data.getData()==null || download==null) return;
        final String file = download;
        final String cookie = CookieManager.getInstance().getCookie(origin);
        download = null;
        new Thread(() -> {
            try {
                HttpURLConnection conn = (HttpURLConnection)new URL(file).openConnection();
                conn.setInstanceFollowRedirects(false);
                conn.setRequestProperty("Cookie", cookie);
                conn.setConnectTimeout(10000);
                conn.setReadTimeout(30000);
                if (conn.getResponseCode()!=200) throw new IOException();
                try (InputStream in = conn.getInputStream(); OutputStream out = getContentResolver().openOutputStream(data.getData())) {
                    copy(in, out);
                } finally { conn.disconnect(); }
                runOnUiThread(() -> Toast.makeText(this, "音频已保存", Toast.LENGTH_SHORT).show());
            } catch(Exception e) {
                runOnUiThread(() -> Toast.makeText(this, "音频保存失败", Toast.LENGTH_SHORT).show());
            }
        }).start();
    }

    @Override public void onBackPressed() {
        if (!launched) { moveTaskToBack(true); return; }
        web.evaluateJavascript("(()=>{for(const label of ['关闭音源同步','关闭登录弹窗','关闭详情页','关闭曲库','收起控制面板','退出搜索','关闭结果','返回首页']){" +
            "const el=document.querySelector('[aria-label=\\\"'+label+'\\\"]');" +
            "if(el&&!el.closest('[aria-hidden=true]')){el.click();return true}}return false})()", v -> {
            if (!"true".equals(v)) moveTaskToBack(true);
        });
    }
    @Override protected void onPause() { CookieManager.getInstance().flush(); super.onPause(); }
    @Override protected void onDestroy() {
        if (web!=null) { web.stopLoading(); web.destroy(); }
        super.onDestroy();
    }
}
