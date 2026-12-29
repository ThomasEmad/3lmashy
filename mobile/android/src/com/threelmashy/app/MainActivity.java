package com.threelmashy.app;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

/**
 * The site, in its own window.
 *
 * The screen is never allowed to just be black. It shows what it is doing while
 * the page loads, and if the page does not arrive it says so in Arabic with the
 * reason instead of leaving a blank window - a silent black screen tells nobody
 * anything, least of all whoever has to fix it.
 */
public class MainActivity extends Activity {

    private static final String SITE_HOST = "3lmashy.vercel.app";
    private static final String START_URL = "https://" + SITE_HOST + "/";
    private static final long LOAD_TIMEOUT_MS = 20000L;

    private static final int ACCENT = 0xFF8CC4FF;
    private static final int MUTED = 0xFF9AA0A6;

    private WebView web;
    private LinearLayout overlay;
    private TextView status;
    private TextView details;
    private ProgressBar spinner;
    private Button retry;
    private Button browser;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private boolean arrived = false;

    private final Runnable timeout = new Runnable() {
        @Override
        public void run() {
            if (!arrived) fail("الصفحة خدت وقت أطول من المتوقع", "timeout after 20s", START_URL);
        }
    };

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);

        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        web.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setLoadsImagesAutomatically(true);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setSupportZoom(false);
        s.setSupportMultipleWindows(false);
        s.setMediaPlaybackRequiresUserGesture(true);
        //: The site is https only; nothing should quietly fall back to plain http.
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        //: Without this, any confirm() or alert() on the site is a button that does nothing.
        web.setWebChromeClient(new WebChromeClient());

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String scheme = uri.getScheme() == null ? "" : uri.getScheme();
                //: Our own host stays inside, redirects included. Everything else
                //: belongs to the phone's browser: a page shown in a window with no
                //: address bar is a page the person cannot check, and Google refuses
                //: its own sign-in inside a WebView anyway.
                String host = uri.getHost() == null ? "" : uri.getHost();
                boolean ours = host.equals(SITE_HOST) || host.endsWith("." + SITE_HOST);
                if (ours) return false;
                if (!scheme.equals("http") && !scheme.equals("https")) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    } catch (Exception ignored) {
                        //: No handler installed is not a reason to crash the app.
                    }
                    return true;
                }
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) {
                    //: No browser installed; the app keeps working for our own pages.
                }
                return true;
            }

            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
                if (!arrived) showLoading();
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                arrived = true;
                handler.removeCallbacks(timeout);
                hideOverlay();
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (!request.isForMainFrame()) return;
                int code = error == null ? 0 : error.getErrorCode();
                String reason = error == null ? "" : (code + " " + error.getDescription());
                fail(explain(code), reason, request.getUrl().toString());
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                if (!request.isForMainFrame() || response == null) return;
                int code = response.getStatusCode();
                if (code < 400) return;
                fail("السيرفر ردّ بخطأ", "HTTP " + code, request.getUrl().toString());
            }
        });

        root.addView(web);
        overlay = buildOverlay();
        root.addView(overlay, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        setContentView(root);

        if (state != null) {
            web.restoreState(state);
        } else {
            load();
        }
    }

    private LinearLayout buildOverlay() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(Color.BLACK);
        int pad = (int) (28 * getResources().getDisplayMetrics().density);
        box.setPadding(pad, pad, pad, pad);

        TextView brand = new TextView(this);
        brand.setText("عالماشي");
        brand.setTextColor(ACCENT);
        brand.setTextSize(26);
        brand.setTypeface(Typeface.DEFAULT_BOLD);
        brand.setGravity(Gravity.CENTER);
        box.addView(brand);

        spinner = new ProgressBar(this);
        LinearLayout.LayoutParams sp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        sp.topMargin = pad / 2;
        box.addView(spinner, sp);

        status = new TextView(this);
        status.setTextColor(Color.WHITE);
        status.setTextSize(16);
        status.setGravity(Gravity.CENTER);
        status.setText("بنجهّز عالماشي…");
        LinearLayout.LayoutParams st = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        st.topMargin = pad / 2;
        box.addView(status, st);

        details = new TextView(this);
        details.setTextColor(MUTED);
        details.setTextSize(12);
        details.setGravity(Gravity.CENTER);
        details.setVisibility(View.GONE);
        LinearLayout.LayoutParams dt = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        dt.topMargin = pad / 2;
        box.addView(details, dt);

        retry = new Button(this);
        retry.setText("جرّب تاني");
        retry.setVisibility(View.GONE);
        retry.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                load();
            }
        });
        LinearLayout.LayoutParams rb = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        rb.topMargin = pad;
        box.addView(retry, rb);

        browser = new Button(this);
        browser.setText("افتح في المتصفح");
        browser.setVisibility(View.GONE);
        browser.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(START_URL)));
                } catch (Exception ignored) {
                    //: Nothing to open it with; the retry button is still there.
                }
            }
        });
        LinearLayout.LayoutParams bb = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        bb.topMargin = pad / 3;
        box.addView(browser, bb);

        return box;
    }

    private void load() {
        arrived = false;
        showLoading();
        handler.removeCallbacks(timeout);
        handler.postDelayed(timeout, LOAD_TIMEOUT_MS);
        web.loadUrl(START_URL);
    }

    /** The common failures, said the way a person would say them. */
    private String explain(int code) {
        switch (code) {
            case -2:  return "مفيش اتصال بالإنترنت";
            case -6:  return "مش قادرين نوصل بسيرفر عالماشي";
            case -8:  return "السيرفر خد وقت طويل";
            case -11: return "مشكلة في شهادة الأمان";
            case -13: return "الاتصال اتقطع";
            default:  return "الصفحة مش عايزة تفتح";
        }
    }

    private void showLoading() {
        overlay.setVisibility(View.VISIBLE);
        spinner.setVisibility(View.VISIBLE);
        status.setText("بنجهّز عالماشي…");
        details.setVisibility(View.GONE);
        retry.setVisibility(View.GONE);
        browser.setVisibility(View.GONE);
    }

    private void hideOverlay() {
        overlay.setVisibility(View.GONE);
    }

    private void fail(String headline, String reason, String url) {
        handler.removeCallbacks(timeout);
        overlay.setVisibility(View.VISIBLE);
        spinner.setVisibility(View.GONE);
        status.setText(headline);
        //: The WebView's own version goes on screen too: an old one explains a
        //: page that never renders, and this is the only place it can be read
        //: without a cable.
        details.setText(reason + "\n" + url + "\n" + WebSettings.getDefaultUserAgent(this));
        details.setVisibility(View.VISIBLE);
        retry.setVisibility(View.VISIBLE);
        browser.setVisibility(View.VISIBLE);
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacks(timeout);
        if (web != null) web.destroy();
        super.onDestroy();
    }

    @Override
    public boolean onKeyDown(int code, KeyEvent event) {
        if (code == KeyEvent.KEYCODE_BACK && web != null && web.canGoBack()) {
            web.goBack();
            return true;
        }
        return super.onKeyDown(code, event);
    }
}
