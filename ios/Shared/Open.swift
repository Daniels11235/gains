// Direkt an die richtige Stelle der App: für Siri, Kurzbefehle, Aktionstaste und Kontrollzentrum
import AppIntents
import Foundation

@MainActor enum Router {
    private static var waiting: String?
    static var open: ((String) -> Void)? { didSet { if let w = waiting, let open { waiting = nil; open(w) } } }
    static func go(_ to: String) { if let open { open(to) } else { waiting = to; Shared.defaults.set([to, "\(Date.now.timeIntervalSince1970)"], forKey: "route") } }
    /// iOS führt Knöpfe aus dem Kontrollzentrum manchmal im Widget-Prozess aus. Dann holt die App das Ziel beim Öffnen ab.
    static func collect() {
        guard let r = Shared.defaults.stringArray(forKey: "route"), r.count == 2 else { return }
        Shared.defaults.removeObject(forKey: "route"); if let t = Double(r[1]), Date.now.timeIntervalSince1970 - t < 20 { open?(r[0]) }
    }
}
struct StartWorkoutIntent: AppIntent {
    static let title: LocalizedStringResource = "Training starten"
    static let description = IntentDescription("Startet dein nächstes Krafttraining.")
    static let openAppWhenRun = true
    @MainActor func perform() async throws -> some IntentResult { Router.go("start"); return .result() }
}
struct LogFoodIntent: AppIntent {
    static let title: LocalizedStringResource = "Essen eintragen"
    static let openAppWhenRun = true
    @MainActor func perform() async throws -> some IntentResult { Router.go("eat"); return .result() }
}
struct LogWeightIntent: AppIntent {
    static let title: LocalizedStringResource = "Gewicht eintragen"
    static let openAppWhenRun = true
    @MainActor func perform() async throws -> some IntentResult { Router.go("weight"); return .result() }
}
