// Gemeinsame Daten von App und Widgets. Die Web-App liefert sie, hier werden sie nur gelesen und angezeigt.
import ActivityKit
import SwiftUI
import UIKit

enum Shared {
    static let group = "group.io.github.daniels11235.zenit"
    static let scheme = "zenitapp"
    /// Sprache der App. Vor dem ersten Start zählt die des iPhones.
    static var english: Bool { (defaults.string(forKey: "lang") ?? (Locale.preferredLanguages.first?.hasPrefix("de") == false ? "en" : "de")) == "en" }
    static var defaults: UserDefaults { UserDefaults(suiteName: group) ?? .standard }

    static func read<T: Decodable>(_ key: String, as type: T.Type) -> T? {
        guard let d = defaults.data(forKey: key) else { return nil }
        return try? JSONDecoder().decode(T.self, from: d)
    }
    static func write<T: Encodable>(_ key: String, _ value: T?) {
        if let value, let d = try? JSONEncoder().encode(value) { defaults.set(d, forKey: key) } else { defaults.removeObject(forKey: key) }
    }
}

/// Text in der Sprache der App
func L(_ de: String, _ en: String) -> String { Shared.english ? en : de }

// Ein offener Satz, in der Reihenfolge, in der das Training weitergeht
struct NextSet: Codable, Hashable {
    var i: Int, j: Int
    var ex: String, what: String, load: String
    var rest: Int
}
struct RestTimer: Codable, Hashable {
    var end: Double // Millisekunden seit 1970, wie in JavaScript
    var total: Double
    var date: Date { Date(timeIntervalSince1970: end / 1000) }
}
struct LiveWorkout: Codable, Hashable {
    var id: String, name: String
    var start: Double
    var done: Int, total: Int
    var queue: [NextSet]
    var rest: RestTimer?
    var accent: String
}
// Außerhalb der App abgehakte Sätze, bis die Web-App sie übernommen hat
struct DoneSet: Codable, Hashable { var i: Int, j: Int, at: Double }
struct Pending: Codable { var sets: [DoneSet] = []; var restChanged = false; var rest: RestTimer? }

struct WorkoutAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var done: Int, total: Int
        var next: NextSet?
        var restEnd: Date?, restStart: Date?
    }
    var id: String, name: String
    var start: Date
    var accent: String
}

// Stand für die Widgets, siehe js/snapshot.js
struct Snapshot: Codable {
    struct Unit: Codable, Hashable { var icon: String, t: String, s: String, done: Bool }
    struct Day: Codable { var d: String, label: String, units: [Unit], kcal: Int, kcalGoal: Int, p: Int, pGoal: Int }
    struct Week: Codable { var done: Int, goal: Int, days: [Bool] }
    var day: String, accent: String, accentLight: String?, bg: String?, name: String
    /// Grund der Widgets: hell immer weiß, dunkel passend zur Farbwelt
    var ground: Color { let d = UIColor(Color(hex: bg ?? "#10141d")); return Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? d : .white }) }
    /// Farbe passend zum hellen oder dunklen Modus
    var ink: Color { let d = UIColor(Color(hex: accent)), l = UIColor(Color(hex: accentLight ?? accent)); return Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? d : l }) }
    var form: Double?, delta: Double?
    var line: [Double]
    var week: Week
    var streak: Int, level: Int?, weight: Double?
    var food: Bool
    var lang: String?
    var days: [Day]

    static var current: Snapshot? { Shared.read("snap", as: Snapshot.self) }
    static func key(_ date: Date) -> String {
        let f = DateFormatter(); f.calendar = Calendar(identifier: .gregorian); f.locale = Locale(identifier: "en_US_POSIX"); f.dateFormat = "yyyy-MM-dd"
        return f.string(from: date)
    }
    func on(_ date: Date) -> Day? { days.first { $0.d == Snapshot.key(date) } }
    /// Der nächste Tag mit Programm, zum Beispiel „Morgen: Oberkörper“
    func next(after date: Date) -> String? {
        let k = Snapshot.key(date); guard let d = days.first(where: { $0.d > k && !$0.units.isEmpty }), let t = d.units.first?.t else { return nil }
        let cal = Calendar.current, tomorrow = cal.date(byAdding: .day, value: 1, to: date).map(Snapshot.key)
        return (d.d == tomorrow ? L("Morgen", "Tomorrow") : d.label) + ": " + t
    }
    static let sample = Snapshot(day: key(.now), accent: "#9db8ff", accentLight: "#2f5bd8", bg: "#10141d", name: "", form: 64.9, delta: 6.2, line: [38, 41, 40, 44, 47, 46, 50, 52, 51, 55, 58, 57, 61, 65],
        week: Week(done: 3, goal: 5, days: [true, false, true, false, true, false, false]), streak: 4, level: 12, weight: 80, food: true,
        days: [Day(d: key(.now), label: L("Heute", "Today"), units: [Unit(icon: "run", t: L("Lockerer Lauf", "Easy run"), s: "6 km · 45 min", done: false), Unit(icon: "gym", t: L("Oberkörper", "Upper body"), s: L("8 Übungen", "8 exercises"), done: false)], kcal: 1370, kcalGoal: 2400, p: 73, pGoal: 180)])
}

extension Color {
    init(hex: String) {
        let v = UInt64(hex.trimmingCharacters(in: CharacterSet(charactersIn: "#")), radix: 16) ?? 0x8AA6FF
        self.init(red: Double((v >> 16) & 255) / 255, green: Double((v >> 8) & 255) / 255, blue: Double(v & 255) / 255)
    }
    static let good = Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? UIColor(red: 0.2, green: 0.82, blue: 0.49, alpha: 1) : UIColor(red: 0.05, green: 0.5, blue: 0.27, alpha: 1) })
}
func symbol(_ icon: String) -> String { ["run": "figure.run", "gym": "dumbbell.fill", "flag": "flag.checkered", "move": "figure.mixed.cardio", "rest": "moon.fill"][icon] ?? "bolt.fill" }
func de(_ v: Double, _ digits: Int = 1) -> String { v.formatted(.number.precision(.fractionLength(0...digits)).locale(Locale(identifier: L("de_DE", "en_GB")))) }
