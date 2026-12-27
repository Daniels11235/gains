import SwiftUI
import AppIntents
import UserNotifications

@main
struct ZenitApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            WebScreen(web: .shared)
                .ignoresSafeArea()
                .background(Color("LaunchBackground"))
                .onOpenURL { WebModel.shared.open($0) }
                .onChange(of: phase) { _, p in if p == .active { WebModel.shared.resume(); Task { for s in [0, 400, 900] { try? await Task.sleep(for: .milliseconds(s)); Router.collect() } } } }
                .onReceive(NotificationCenter.default.publisher(for: .pendingChanged)) { _ in if UIApplication.shared.applicationState == .active { WebModel.shared.resume() } }
        }
    }
}

final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(_ app: UIApplication, didFinishLaunchingWithOptions o: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        Router.open = { WebModel.shared.route($0) }
        app.shortcutItems = [("start", L("Training starten", "Start workout"), "dumbbell.fill"), ("eat", L("Essen eintragen", "Log food"), "fork.knife"), ("weight", L("Gewicht eintragen", "Log weight"), "scalemass.fill"), ("check", L("Tages-Check", "Daily check-in"), "heart.text.square.fill")]
            .map { UIApplicationShortcutItem(type: $0.0, localizedTitle: $0.1, localizedSubtitle: nil, icon: UIApplicationShortcutIcon(systemImageName: $0.2)) }
        return true
    }
    func application(_ app: UIApplication, configurationForConnecting s: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        if let i = options.shortcutItem { WebModel.shared.route(i.type) }
        let c = UISceneConfiguration(name: nil, sessionRole: s.role); c.delegateClass = SceneDelegate.self; return c
    }
    // App ist offen: Die Pause zeigt sie selbst an, eine Mitteilung wäre doppelt
    func userNotificationCenter(_ c: UNUserNotificationCenter, willPresent n: UNNotification) async -> UNNotificationPresentationOptions { [] }
    func userNotificationCenter(_ c: UNUserNotificationCenter, didReceive r: UNNotificationResponse) async { await MainActor.run { WebModel.shared.route("workout") } }
}
final class SceneDelegate: NSObject, UIWindowSceneDelegate {
    func windowScene(_ s: UIWindowScene, performActionFor i: UIApplicationShortcutItem, completionHandler: @escaping (Bool) -> Void) { WebModel.shared.route(i.type); completionHandler(true) }
}

// ---------- Kurzbefehle, Siri und Aktionstaste ----------
struct FormShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: StartWorkoutIntent(), phrases: ["Starte mein Training mit \(.applicationName)", "\(.applicationName) Training starten"], shortTitle: "Training starten", systemImageName: "dumbbell.fill")
        AppShortcut(intent: LogFoodIntent(), phrases: ["Trag Essen in \(.applicationName) ein"], shortTitle: "Essen eintragen", systemImageName: "fork.knife")
        AppShortcut(intent: LogWeightIntent(), phrases: ["Trag mein Gewicht in \(.applicationName) ein"], shortTitle: "Gewicht eintragen", systemImageName: "scalemass.fill")
    }
}
