// Führt durch Intervalle, auch bei gesperrtem iPhone: Ansage, Vibration und Dynamic Island.
// Damit iOS die App dafür wach hält, läuft während der Einheit eine lautlose Tonspur. Musik spielt normal weiter.
import ActivityKit
import AudioToolbox
import AVFoundation

@MainActor final class GuideCenter: NSObject, AVSpeechSynthesizerDelegate {
    static let shared = GuideCenter()
    private(set) var guide: Guide?
    /// Meldet Änderungen von außen an die Web-App
    var changed: (() -> Void)?
    private var timer: Timer?, silence: AVAudioPlayer?, last = -1
    private let voice = AVSpeechSynthesizer()

    override private init() {
        super.init(); voice.usesApplicationAudioSession = true; voice.delegate = self
        GuideRemote.toggle = { [weak self] in await self?.act { $0.toggle() } }
        GuideRemote.skip = { [weak self] in await self?.act { $0.skip() } }
        NotificationCenter.default.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] n in
            let ended = (n.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt) == AVAudioSession.InterruptionType.ended.rawValue
            Task { @MainActor in if ended { self?.keepAwake() } } // nach einem Anruf weitermachen
        }
    }
    // Stand aus der Web-App
    func set(_ g: Guide?) async {
        let fresh = g != nil && g?.id != guide?.id; guide = g
        guard let g else { await finish(say: nil); return }
        if fresh { last = -1 }
        keepAwake(); await show(g); schedule(fresh: fresh)
    }
    private func act(_ f: (inout Guide) -> Void) async {
        guard var g = guide else { return }
        f(&g); guide = g; changed?(); keepAwake(); await show(g); schedule(fresh: false)
    }
    // Immer genau bis zum nächsten Wechsel warten
    private func schedule(fresh: Bool) {
        timer?.invalidate(); guard let g = guide, g.paused == nil else { return }
        guard let now = g.at() else { Task { await finish(say: L("Fertig. Stark gelaufen.", "Finished. Great run.")) }; return }
        if now.i != last { last = now.i; announce(now.step.say) }
        let t = Timer(timeInterval: max(0.05, now.left + 0.02), repeats: false) { [weak self] _ in Task { @MainActor in guard let self, let g = self.guide else { return }; if g.at() != nil { await self.show(g) }; self.schedule(fresh: false) } }
        RunLoop.main.add(t, forMode: .common); timer = t
    }
    private func announce(_ s: String) {
        AudioServicesPlaySystemSound(kSystemSoundID_Vibrate)
        let u = AVSpeechUtterance(string: s); u.voice = AVSpeechSynthesisVoice(language: L("de-DE", "en-GB")); u.prefersAssistiveTechnologySettings = false
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .voicePrompt, options: [.mixWithOthers, .duckOthers]) // Musik kurz leiser
        voice.stopSpeaking(at: .immediate); voice.speak(u)
    }
    nonisolated func speechSynthesizer(_ s: AVSpeechSynthesizer, didFinish u: AVSpeechUtterance) { Task { @MainActor in self.quiet() } }
    // Nach der Ansage wieder ohne Absenken. Ist alles vorbei, gibt die App den Ton ganz frei.
    private func quiet() {
        let a = AVAudioSession.sharedInstance()
        if guide == nil { silence?.stop(); silence = nil; try? a.setActive(false, options: .notifyOthersOnDeactivation) }
        else { try? a.setActive(false, options: .notifyOthersOnDeactivation); keepAwake() }
    }
    private func keepAwake() {
        guard guide != nil else { return }; let a = AVAudioSession.sharedInstance()
        try? a.setCategory(.playback, mode: .default, options: [.mixWithOthers]); try? a.setActive(true)
        if silence == nil { silence = try? AVAudioPlayer(data: Self.wav); silence?.numberOfLoops = -1 }
        silence?.play()
    }
    private func finish(say: String?) async {
        timer?.invalidate(); timer = nil; guide = nil; last = -1
        for a in Activity<GuideAttributes>.activities { await a.end(nil, dismissalPolicy: .immediate) }
        if let say { announce(say) } else { voice.stopSpeaking(at: .immediate); quiet() }
    }
    private func show(_ g: Guide) async {
        guard let x = g.at() else { return }
        let m = { (s: Double) in s.truncatingRemainder(dividingBy: 60) == 0 ? "\(Int(s / 60)) min" : "\(Int(s)) s" }
        let s = GuideAttributes.ContentState(title: x.step.n, sub: x.step.r.map { L("Runde \($0) von \(x.step.of ?? 1)", "Round \($0) of \(x.step.of ?? 1)") } ?? g.name, next: x.next.map { L("Danach \($0.n), \(m($0.s))", "Next: \($0.n), \(m($0.s))") } ?? L("Letzter Abschnitt", "Last section"), hard: x.step.k == "hard", from: x.to.addingTimeInterval(-x.step.s), to: x.to, left: x.left, paused: g.paused != nil, i: x.i, n: g.steps.count)
        let c = ActivityContent(state: s, staleDate: g.paused == nil ? x.to.addingTimeInterval(20) : nil, relevanceScore: 200)
        if let a = Activity<GuideAttributes>.activities.first(where: { $0.attributes.id == g.id }) { await a.update(c) }
        else { for o in Activity<GuideAttributes>.activities { await o.end(nil, dismissalPolicy: .immediate) }; if ActivityAuthorizationInfo().areActivitiesEnabled { _ = try? Activity.request(attributes: GuideAttributes(id: g.id, name: g.name, accent: g.accent ?? "#9db8ff"), content: c) } }
    }
    // Eine Sekunde Stille als WAV
    private static let wav: Data = {
        let n = 8000; var d = Data(); func s(_ t: String) { d.append(contentsOf: Array(t.utf8)) }; func i4(_ v: Int) { withUnsafeBytes(of: UInt32(v).littleEndian) { d.append(contentsOf: $0) } }; func i2(_ v: Int) { withUnsafeBytes(of: UInt16(v).littleEndian) { d.append(contentsOf: $0) } }
        s("RIFF"); i4(36 + n * 2); s("WAVEfmt "); i4(16); i2(1); i2(1); i4(n); i4(n * 2); i2(2); i2(16); s("data"); i4(n * 2); d.append(Data(count: n * 2)); return d
    }()
}
