// Geführte Intervalle: gemeinsame Daten für App, Dynamic Island und Sperrbildschirm (Gegenstück zu js/guide.js)
import ActivityKit
import AppIntents
import Foundation

struct GuideStep: Codable, Hashable { var n: String, s: Double, k: String, say: String, r: Int?, of: Int?, hr: String? }
struct Guide: Codable, Hashable {
    var id: String, name: String
    var steps: [GuideStep]
    var start: Double // Millisekunden seit 1970
    var paused: Double?
    var accent: String?

    struct Now { var i: Int, step: GuideStep, next: GuideStep?, from: Date, to: Date, left: Double }
    /// Stand zu einem Zeitpunkt, nil heißt fertig. Rechnet nur mit der Uhr, genau wie die Web-App.
    func at(_ date: Date = .now) -> Now? {
        let ref = paused.map { Date(timeIntervalSince1970: $0 / 1000) } ?? date, begin = Date(timeIntervalSince1970: start / 1000)
        var t = ref.timeIntervalSince(begin), before = 0.0
        for (i, s) in steps.enumerated() {
            if t < s.s { let left = s.s - max(0, t); return Now(i: i, step: s, next: i + 1 < steps.count ? steps[i + 1] : nil, from: begin.addingTimeInterval(before), to: date.addingTimeInterval(left), left: left) }
            t -= s.s; before += s.s
        }
        return nil
    }
    mutating func toggle(_ now: Date = .now) { let ms = now.timeIntervalSince1970 * 1000; if let p = paused { start += ms - p; paused = nil } else { paused = ms } }
    mutating func skip(_ now: Date = .now) { if let x = at(now) { start -= x.left * 1000 } }
}

struct GuideAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable { var title: String, sub: String, next: String, hard: Bool, from: Date, to: Date, left: Double, paused: Bool, i: Int, n: Int }
    var id: String, name: String, accent: String
}

/// Die Knöpfe laufen im Prozess der App. Dort hängt sich GuideCenter ein.
@MainActor enum GuideRemote { static var toggle: (() async -> Void)?; static var skip: (() async -> Void)? }
struct GuideToggleIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Intervall-Timer anhalten oder fortsetzen"
    static let isDiscoverable = false
    @MainActor func perform() async throws -> some IntentResult { await GuideRemote.toggle?(); return .result() }
}
struct GuideSkipIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Abschnitt überspringen"
    static let isDiscoverable = false
    @MainActor func perform() async throws -> some IntentResult { await GuideRemote.skip?(); return .result() }
}
