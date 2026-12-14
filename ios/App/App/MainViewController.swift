import UIKit
import Capacitor

/// The app's web view (docs/store-apps.md). Main.storyboard uses this in place of
/// CAPBridgeViewController so the app moves like an iPhone app: a swipe from the left edge of
/// the screen goes back a page (the router's history), as in Settings or Mail.
class MainViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        webView?.allowsBackForwardNavigationGestures = true
    }
}
