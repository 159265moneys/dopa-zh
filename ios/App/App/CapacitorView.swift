import SwiftUI
import Capacitor

private final class GameBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        webView?.allowsLinkPreview = false
        webView?.allowsBackForwardNavigationGestures = false
        webView?.scrollView.pinchGestureRecognizer?.isEnabled = false
    }
}

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        GameBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}
