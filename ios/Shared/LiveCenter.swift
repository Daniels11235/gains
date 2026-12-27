// Hält Dynamic Island, Sperrbildschirm und die Pause-Mitteilung im Gleichtakt.
// Sätze lassen sich von dort abhaken. Die Web-App übernimmt sie, sobald sie wieder vorn ist.
import ActivityKit
import AppIntents
import UserNotifications

extension Notification.Name { static let pendingChanged = Notification.Name("form.pending") }

enum LiveCenter {
    static var workout: LiveWorkout? { get { Shared.read("live", as: LiveWorkout.self) } set { Shared.write("live", newValue) } }
    static var pending: Pending { get { Shared.read("pending", as: Pending.self) ?? Pending() } set { Shared.write("pending", newValue) } }

    private static func content(_ w: LiveWorkout) -> ActivityContent<WorkoutAttributes.ContentState> {
        let r = w.rest.flatMap { $0.date > .now ? $0 : nil }
        let s = WorkoutAttributes.ContentState(done: w.done, total: w.total, next: w.queue.first, restEnd: r?.date, restStart: r.map { $0.date.addingTimeInterval(-$0.total) })
        // Ab dem Ende der Pause gilt der Stand als veraltet: So wechselt die Anzeige von selbst auf „Los geht's“
        return ActivityContent(state: s, staleDate: r?.date, relevanceScore: 100)
    }
    // Stand aus der Web-App übernehmen
    static func update(_ w: LiveWorkout?) async {
        workout = w
        guard let w else { await end(); return }
        if let a = Activity<WorkoutAttributes>.activities.first(where: { $0.attributes.id == w.id && $0.activityState != .dismissed && $0.activityState != .ended }) { await a.update(content(w)) }
        else {
            for old in Activity<WorkoutAttributes>.activities { await old.end(nil, dismissalPolicy: .immediate) }
            if ActivityAuthorizationInfo().areActivitiesEnabled {
                _ = try? Activity.request(attributes: WorkoutAttributes(id: w.id, name: w.name, start: Date(timeIntervalSince1970: w.start / 1000), accent: w.accent), content: content(w))
            }
        }
        await notify(w)
    }
    static func end() async {
        for a in Activity<WorkoutAttributes>.activities { await a.end(nil, dismissalPolicy: .immediate) }
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: ["rest"])
    }
    private static func notify(_ w: LiveWorkout) async {
        let c = UNUserNotificationCenter.current(); c.removePendingNotificationRequests(withIdentifiers: ["rest"])
        guard let r = w.rest, r.date.timeIntervalSinceNow > 1 else { return }
        let n = UNMutableNotificationContent(); n.title = L("Pause vorbei", "Rest over")
        n.body = w.queue.first.map { "\($0.ex), \($0.what): \($0.load)" } ?? L("Weiter geht's.", "Keep going.")
        n.sound = .default; n.interruptionLevel = .timeSensitive; n.threadIdentifier = "rest"
        try? await c.add(UNNotificationRequest(identifier: "rest", content: n, trigger: UNTimeIntervalNotificationTrigger(timeInterval: r.date.timeIntervalSinceNow, repeats: false)))
    }

    // ---------- Aktionen von außen ----------
    static func finishSet() async {
        guard var w = workout, let s = w.queue.first else { return }
        w.queue.removeFirst(); w.done += 1
        w.rest = w.queue.isEmpty ? nil : RestTimer(end: Date.now.addingTimeInterval(Double(s.rest)).timeIntervalSince1970 * 1000, total: Double(s.rest))
        var p = pending; p.sets.append(DoneSet(i: s.i, j: s.j, at: Date.now.timeIntervalSince1970 * 1000)); p.restChanged = true; p.rest = w.rest
        pending = p; await update(w); NotificationCenter.default.post(name: .pendingChanged, object: nil)
    }
    static func rest(add seconds: Double?) async {
        guard var w = workout else { return }
        if let seconds, let r = w.rest, r.date > .now { w.rest = RestTimer(end: r.end + seconds * 1000, total: r.total + seconds) } else { w.rest = nil }
        var p = pending; p.restChanged = true; p.rest = w.rest
        pending = p; await update(w); NotificationCenter.default.post(name: .pendingChanged, object: nil)
    }
}

struct FinishSetIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Satz fertig"
    static let isDiscoverable = false
    func perform() async throws -> some IntentResult { await LiveCenter.finishSet(); return .result() }
}
struct AddRestIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Pause verlängern"
    static let isDiscoverable = false
    func perform() async throws -> some IntentResult { await LiveCenter.rest(add: 15); return .result() }
}
struct SkipRestIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Pause beenden"
    static let isDiscoverable = false
    func perform() async throws -> some IntentResult { await LiveCenter.rest(add: nil); return .result() }
}
