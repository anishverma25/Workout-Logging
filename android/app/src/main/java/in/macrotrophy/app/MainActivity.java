package in.macrotrophy.app;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

/**
 * The app's web view (docs/store-apps.md). Android's Back (button or edge swipe) behaves as in
 * any Android app, the counterpart of the iPhone back swipe in MainViewController.swift:
 * - an open sheet or dialog closes first (it gets the same cancel as the Escape key);
 * - otherwise it goes back one page inside the app (React Router's history.state.idx above 0);
 * - on the first page of the app it leaves to the home screen, keeping the app as it was.
 */
public class MainActivity extends BridgeActivity {

    static final String BACK_SCRIPT =
        "(function () {"
            + "var open = document.querySelectorAll('dialog[open]');"
            + "if (open.length) {"
            + "var d = open[open.length - 1];"
            + "if (d.dispatchEvent(new Event('cancel', { cancelable: true }))) d.close();"
            + "return 'closed';"
            + "}"
            + "var s = window.history.state;"
            + "if (s && typeof s.idx === 'number' && s.idx > 0) { window.history.back(); return 'back'; }"
            + "return 'exit';"
            + "})()";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = bridge == null ? null : bridge.getWebView();
                if (webView == null) {
                    moveTaskToBack(true);
                    return;
                }
                webView.evaluateJavascript(BACK_SCRIPT, value -> {
                    if ("\"exit\"".equals(value)) moveTaskToBack(true);
                });
            }
        });
    }
}
