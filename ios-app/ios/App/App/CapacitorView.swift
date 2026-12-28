import SwiftUI
import Capacitor
import WebKit

/// Farbe, die die Web-App über <meta name="theme-color"> meldet (Tag, Nacht, Dino).
final class Themenfarbe: ObservableObject {
    static let tag = UIColor(red: 0xd6 / 255, green: 0xed / 255, blue: 1, alpha: 1)

    @Published var farbe: UIColor = Themenfarbe.tag

    /// Statusleiste in Weiß, sobald der Hintergrund dunkel ist.
    var dunkel: Bool {
        var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
        guard farbe.getRed(&r, green: &g, blue: &b, alpha: &a) else { return false }
        return 0.299 * r + 0.587 * g + 0.114 * b < 0.5
    }
}

final class RechenheldViewController: CAPBridgeViewController {
    var themenfarbe: Themenfarbe?
    private var beobachter: [NSKeyValueObservation] = []

    override func capacitorDidLoad() {
        guard let webView else { return }
        beobachter = [
            webView.observe(\.themeColor) { [weak self] webView, _ in self?.uebernimmFarbe(webView) },
            webView.observe(\.isLoading) { [weak self] webView, _ in self?.uebernimmFarbe(webView) },
        ]
    }

    /// Beim Laden steht im HTML noch die Nachtfarbe, erst danach setzt die Web-App die richtige.
    /// Ohne Farbe bleibt die letzte stehen.
    private func uebernimmFarbe(_ webView: WKWebView) {
        guard !webView.isLoading, let farbe = webView.themeColor else { return }
        DispatchQueue.main.async { [weak self] in self?.themenfarbe?.farbe = farbe }
    }
}

struct CapacitorView: UIViewControllerRepresentable {
    let themenfarbe: Themenfarbe

    func makeUIViewController(context: Context) -> RechenheldViewController {
        let controller = RechenheldViewController()
        controller.themenfarbe = themenfarbe
        return controller
    }

    func updateUIViewController(_ controller: RechenheldViewController, context: Context) {}
}

/// Die Web-App belegt nur den sicheren Bereich, die Ränder an Notch und Home-Indikator bekommen
/// die Themenfarbe. So stimmt 100dvh wie in Safari und nichts liegt unter der Statusleiste.
struct RechenheldAnsicht: View {
    @StateObject private var themenfarbe = Themenfarbe()

    var body: some View {
        ZStack {
            Color(uiColor: themenfarbe.farbe).ignoresSafeArea()
            // Um die Tastatur kümmert sich WebKit selbst.
            CapacitorView(themenfarbe: themenfarbe).ignoresSafeArea(.keyboard)
        }
        .preferredColorScheme(themenfarbe.dunkel ? .dark : .light)
    }
}
