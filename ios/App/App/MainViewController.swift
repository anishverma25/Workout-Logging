import UIKit
import WebKit
import Capacitor

/// The app's web view (docs/store-apps.md). Main.storyboard uses this in place of
/// CAPBridgeViewController so the app moves like an iPhone app.
///
/// Swipe from the left edge to go back a page, as in Settings or Mail. The page follows the
/// finger; let go past a third of the screen (or with a quick flick) and the app goes back one
/// page in its own history. WebKit's built-in back swipe did nothing for the app's pages (owner's
/// iPhone, 14 Dec 2026), so the gesture is our own and asks the page what to do:
/// - it only goes back within the app (React Router's `history.state.idx` above 0), never out
///   of it to an empty page;
/// - while a sheet or dialog is open it does nothing (the sheet has its own close button).
class MainViewController: CAPBridgeViewController {
    private var canGoBack = false

    private static let checkScript = """
    (function () {
      if (document.querySelector('dialog[open]')) return false;
      var s = window.history.state;
      return !!(s && typeof s.idx === 'number' && s.idx > 0);
    })()
    """

    private static let backScript = "window.history.back();"

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        // Sign in with Apple and Google (NativeAuthPlugin.swift, src/app/nativeSignIn.ts).
        bridge?.registerPluginInstance(NativeAuthPlugin())
        guard let webView = webView else { return }
        webView.allowsBackForwardNavigationGestures = false
        let edge = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(edgePan(_:)))
        edge.edges = .left
        webView.addGestureRecognizer(edge)
        // A swipe that starts at the very edge is a back swipe, not a scroll.
        webView.scrollView.panGestureRecognizer.require(toFail: edge)
    }

    @objc private func edgePan(_ gesture: UIScreenEdgePanGestureRecognizer) {
        guard let webView = webView else { return }
        let width = view.bounds.width
        let x = max(0, gesture.translation(in: view).x)

        switch gesture.state {
        case .began:
            canGoBack = false
            webView.evaluateJavaScript(Self.checkScript) { [weak self] result, _ in
                self?.canGoBack = (result as? Bool) == true
            }
        case .changed:
            guard canGoBack else { return }
            webView.transform = CGAffineTransform(translationX: x, y: 0)
        case .ended:
            let flick = gesture.velocity(in: view).x > 600
            if canGoBack && (x > width / 3 || flick) {
                UIImpactFeedbackGenerator(style: .light).impactOccurred()
                UIView.animate(withDuration: 0.18, delay: 0, options: .curveEaseOut, animations: {
                    webView.transform = CGAffineTransform(translationX: width, y: 0)
                }, completion: { _ in
                    webView.evaluateJavaScript(Self.backScript, completionHandler: nil)
                    // The page it goes back to slides in from the left, as on iPhone.
                    webView.transform = CGAffineTransform(translationX: -width / 4, y: 0)
                    UIView.animate(withDuration: 0.22, delay: 0, options: .curveEaseOut, animations: {
                        webView.transform = .identity
                    }, completion: nil)
                })
            } else {
                UIView.animate(withDuration: 0.2) { webView.transform = .identity }
            }
        case .cancelled, .failed:
            UIView.animate(withDuration: 0.2) { webView.transform = .identity }
        default:
            break
        }
    }
}
