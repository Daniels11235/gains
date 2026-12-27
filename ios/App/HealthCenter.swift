// Liest Apple Health, schreibt nie hinein. Die Werte gehen nur an die Web-App auf diesem iPhone.
// Damit funktioniert jede Uhr und jedes Band, das mit Apple Health abgleicht, zum Beispiel Zepp, Garmin oder Apple Watch.
import CoreLocation
import HealthKit

@MainActor final class HealthCenter {
    static let shared = HealthCenter()
    private let store = HKHealthStore(), cal = Calendar.current
    static var available: Bool { HKHealthStore.isHealthDataAvailable() }

    fileprivate var types: Set<HKObjectType> {
        var t: Set<HKObjectType> = [HKCategoryType(.sleepAnalysis), HKObjectType.workoutType(), HKSeriesType.workoutRoute()]
        for q in [HKQuantityTypeIdentifier.stepCount, .activeEnergyBurned, .restingHeartRate, .heartRateVariabilitySDNN, .heartRate, .bodyMass, .vo2Max, .distanceWalkingRunning, .distanceCycling, .oxygenSaturation, .respiratoryRate] { t.insert(HKQuantityType(q)) }
        return t
    }
    // iOS verrät aus Datenschutz nicht, ob gelesen werden darf. Deshalb gibt es hier nur „gefragt“ oder „nicht gefragt“.
    func ask() async -> Bool { guard Self.available else { return false }; do { try await store.requestAuthorization(toShare: [], read: types); return true } catch { return false } }

    private func key(_ d: Date) -> String { Snapshot.key(d) }
    private func round(_ v: Double, _ n: Double = 10) -> Double { (v * n).rounded() / n }

    /// Alles seit einem Tag: days[Datum] = Tageswerte, weight[Datum], workouts mit Verlauf
    func read(days n: Int, workoutsSince: Date) async -> [String: Any] {
        let today = cal.startOfDay(for: .now), from = cal.date(byAdding: .day, value: -max(1, min(n, 400)), to: today)!
        async let steps = daily(.stepCount, .count(), .cumulativeSum, from), kcal = daily(.activeEnergyBurned, .kilocalorie(), .cumulativeSum, from)
        async let rest = daily(.restingHeartRate, .count().unitDivided(by: .minute()), .discreteAverage, from), hrv = daily(.heartRateVariabilitySDNN, .secondUnit(with: .milli), .discreteAverage, from)
        async let vo = daily(.vo2Max, HKUnit(from: "ml/kg*min"), .discreteAverage, from), ox = daily(.oxygenSaturation, .percent(), .discreteAverage, from), br = daily(.respiratoryRate, .count().unitDivided(by: .minute()), .discreteAverage, from), kg = daily(.bodyMass, .gramUnit(with: .kilo), .discreteAverage, from)
        async let nights = sleep(from), runs = workouts(workoutsSince)
        var D: [String: [String: Any]] = [:]
        func put(_ m: [String: Double], _ k: String, _ f: (Double) -> Double) { for (d, v) in m { D[d, default: [:]][k] = f(v) } }
        put(await steps, "steps") { $0.rounded() }; put(await kcal, "act") { $0.rounded() }; put(await rest, "rhr") { $0.rounded() }; put(await hrv, "hrv") { self.round($0) }
        put(await vo, "vo2") { self.round($0) }; put(await ox, "ox") { self.round($0 * 100) }; put(await br, "br") { self.round($0) }
        for (d, s) in await nights { D[d, default: [:]]["sl"] = s }
        return ["days": D, "weight": (await kg).mapValues { self.round($0) }, "workouts": await runs]
    }

    // Tagessummen und Tagesschnitte. HealthKit rechnet doppelte Schritte von iPhone und Uhr selbst heraus.
    private func daily(_ id: HKQuantityTypeIdentifier, _ unit: HKUnit, _ opt: HKStatisticsOptions, _ from: Date) async -> [String: Double] {
        await withCheckedContinuation { k in
            let q = HKStatisticsCollectionQuery(quantityType: HKQuantityType(id), quantitySamplePredicate: HKQuery.predicateForSamples(withStart: from, end: nil), options: opt, anchorDate: from, intervalComponents: DateComponents(day: 1))
            q.initialResultsHandler = { _, r, _ in
                var o: [String: Double] = [:]
                r?.enumerateStatistics(from: from, to: .now) { s, _ in if let v = (opt == .cumulativeSum ? s.sumQuantity() : s.averageQuantity())?.doubleValue(for: unit), v > 0 { o[Snapshot.key(s.startDate)] = v } }
                k.resume(returning: o)
            }
            store.execute(q)
        }
    }
    private func samples(_ type: HKSampleType, _ p: NSPredicate) async -> [HKSample] {
        await withCheckedContinuation { k in store.execute(HKSampleQuery(sampleType: type, predicate: p, limit: HKObjectQueryNoLimit, sortDescriptors: [NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: true)]) { _, s, _ in k.resume(returning: s ?? []) }) }
    }

    // Eine Nacht gehört zu dem Tag, an dem du aufwachst. Melden mehrere Geräte, zählt das mit den meisten Angaben.
    private func sleep(_ from: Date) async -> [String: [String: Any]] {
        let all = await samples(HKCategoryType(.sleepAnalysis), HKQuery.predicateForSamples(withStart: from.addingTimeInterval(-86400), end: nil)) as? [HKCategorySample] ?? []
        var N: [String: [String: [HKCategorySample]]] = [:]
        for s in all { N[key(s.endDate.addingTimeInterval(6 * 3600)), default: [:]][s.sourceRevision.source.bundleIdentifier, default: []].append(s) } // ab 18 Uhr zählt zur nächsten Nacht
        typealias V = HKCategoryValueSleepAnalysis
        let asleep: Set<Int> = [V.asleepUnspecified.rawValue, V.asleepCore.rawValue, V.asleepDeep.rawValue, V.asleepREM.rawValue]
        func hours(_ l: [HKCategorySample], _ v: Set<Int>) -> Double { // überlappende Abschnitte nur einmal zählen
            var t = 0.0, end = Date.distantPast
            for s in l where v.contains(s.value) { let a = max(s.startDate, end); if s.endDate > a { t += s.endDate.timeIntervalSince(a); end = s.endDate } }
            return t / 3600
        }
        var out: [String: [String: Any]] = [:]
        for (d, src) in N {
            let best = src.values.max { a, b in let x = Set(a.map(\.value)).count, y = Set(b.map(\.value)).count; return x == y ? hours(a, asleep) < hours(b, asleep) : x < y }!
            var h = hours(best, asleep); if h == 0 { h = hours(best, [V.inBed.rawValue]) }
            guard h >= 1, h <= 18 else { continue }
            // Beginn und Ende des längsten Blocks: Nickerchen verschieben die Schlafenszeit nicht
            let L = best.filter { asleep.contains($0.value) || $0.value == V.inBed.rawValue }; var blocks: [(Date, Date)] = []
            for s in L { if let b = blocks.last, s.startDate.timeIntervalSince(b.1) < 5400 { blocks[blocks.count - 1].1 = max(b.1, s.endDate) } else { blocks.append((s.startDate, s.endDate)) } }
            let main = blocks.max { $0.1.timeIntervalSince($0.0) < $1.1.timeIntervalSince($1.0) }!
            var o: [String: Any] = ["h": round(h, 100), "from": (main.0.timeIntervalSince1970 * 1000).rounded(), "to": (main.1.timeIntervalSince1970 * 1000).rounded()]
            for (k, v) in [("deep", V.asleepDeep), ("rem", V.asleepREM), ("core", V.asleepCore), ("awake", V.awake)] { let x = hours(best, [v.rawValue]); if x > 0 { o[k] = round(x, 100) } }
            out[d] = o
        }
        return out
    }

    // ---------- Einheiten ----------
    private func workouts(_ since: Date) async -> [[String: Any]] {
        let L = await samples(HKObjectType.workoutType(), HKQuery.predicateForSamples(withStart: since, end: nil)) as? [HKWorkout] ?? []
        var out: [[String: Any]] = []
        for w in L.suffix(400) {
            guard let sport = sport(w.workoutActivityType), w.duration > 120 else { continue }
            let bpm = HKUnit.count().unitDivided(by: .minute()), hr = w.statistics(for: HKQuantityType(.heartRate))
            var o: [String: Any] = ["sport": sport, "start": (w.startDate.timeIntervalSince1970 * 1000).rounded(), "dur": w.duration.rounded(), "el": w.endDate.timeIntervalSince(w.startDate).rounded(), "indoor": w.metadata?[HKMetadataKeyIndoorWorkout] as? Bool ?? false, "app": w.sourceRevision.source.name]
            if let d = (w.statistics(for: HKQuantityType(.distanceWalkingRunning)) ?? w.statistics(for: HKQuantityType(.distanceCycling)))?.sumQuantity()?.doubleValue(for: .meter()) ?? w.totalDistance?.doubleValue(for: .meter()), d > 0 { o["dist"] = d.rounded() }
            if let k = w.statistics(for: HKQuantityType(.activeEnergyBurned))?.sumQuantity()?.doubleValue(for: .kilocalorie()) { o["kcal"] = k.rounded() }
            if let a = hr?.averageQuantity()?.doubleValue(for: bpm) { o["hr"] = a.rounded() }; if let m = hr?.maximumQuantity()?.doubleValue(for: bpm) { o["hrMax"] = m.rounded() }
            // Verlauf nur für die letzten vier Monate, sonst würde der erste Abgleich ewig dauern
            if w.startDate > Date.now.addingTimeInterval(-120 * 86400), sport != "other" { o["points"] = await points(w, bpm) }
            out.append(o)
        }
        return out
    }
    // Punkte im selben Format wie beim Datei-Import: t in ms, hr, d in m, lat, lon, ele
    private func points(_ w: HKWorkout, _ bpm: HKUnit) async -> [[Double?]] {
        let p = HKQuery.predicateForSamples(withStart: w.startDate, end: w.endDate, options: .strictStartDate)
        async let H = samples(HKQuantityType(.heartRate), p), D = samples(HKQuantityType(.distanceWalkingRunning), NSCompoundPredicate(andPredicateWithSubpredicates: [p, HKQuery.predicateForObjects(from: w.sourceRevision.source)])), R = route(w)
        var P: [Int: [Double?]] = [:]; func at(_ d: Date, _ i: Int, _ v: Double) { let t = Int(d.timeIntervalSince1970); P[t, default: [Double(t) * 1000, nil, nil, nil, nil, nil]][i] = v }
        for s in await H as? [HKQuantitySample] ?? [] { at(s.startDate, 1, s.quantity.doubleValue(for: bpm).rounded()) }
        let loc = await R; for l in loc { at(l.timestamp, 3, (l.coordinate.latitude * 1e6).rounded() / 1e6); at(l.timestamp, 4, (l.coordinate.longitude * 1e6).rounded() / 1e6); if l.verticalAccuracy > 0 { at(l.timestamp, 5, round(l.altitude)) } }
        if loc.isEmpty { var sum = 0.0; at(w.startDate, 2, 0); for s in await D as? [HKQuantitySample] ?? [] { sum += s.quantity.doubleValue(for: .meter()); at(s.endDate, 2, round(sum)) } } else { _ = await D }
        let L = P.keys.sorted().map { P[$0]! }, step = max(1, L.count / 4000)
        return step == 1 ? L : L.enumerated().filter { $0.offset % step == 0 }.map(\.element)
    }
    private func route(_ w: HKWorkout) async -> [CLLocation] {
        guard let r = await samples(HKSeriesType.workoutRoute(), HKQuery.predicateForObjects(from: w)).first as? HKWorkoutRoute else { return [] }
        return await withCheckedContinuation { k in var all: [CLLocation] = [], done = false; store.execute(HKWorkoutRouteQuery(route: r) { _, l, end, e in all += l ?? []; if (end || e != nil) && !done { done = true; k.resume(returning: all) } }) }
    }
    private func sport(_ t: HKWorkoutActivityType) -> String? {
        switch t {
        case .running: "run"; case .cycling: "ride"; case .walking: "walk"; case .hiking: "hike"; case .swimming: "swim"
        case .traditionalStrengthTraining, .functionalStrengthTraining: nil // Krafttraining führst du in der App selbst
        case .rowing, .elliptical, .soccer, .tennis, .yoga, .dance, .climbing, .stairClimbing, .crossTraining, .highIntensityIntervalTraining, .mixedCardio, .basketball, .badminton, .skatingSports, .downhillSkiing, .crossCountrySkiing: "other"
        default: nil
        }
    }
}

#if DEBUG
// Nur für Tests im Simulator: legt Nächte, Tageswerte und einen Lauf in Apple Health an. In der fertigen App nicht enthalten.
extension HealthCenter {
    func fillForTest() async {
        let s = HKHealthStore(), cal = Calendar.current, Q = { (i: HKQuantityTypeIdentifier) in HKQuantityType(i) }, bpm = HKUnit.count().unitDivided(by: .minute())
        let w: Set<HKSampleType> = [HKCategoryType(.sleepAnalysis), Q(.stepCount), Q(.restingHeartRate), Q(.heartRateVariabilitySDNN), Q(.heartRate), Q(.distanceWalkingRunning), Q(.bodyMass), HKObjectType.workoutType()]
        guard (try? await s.requestAuthorization(toShare: w, read: types)) != nil else { return }
        var L: [HKSample] = []
        for i in 0..<30 {
            let day = cal.date(byAdding: .day, value: -i, to: cal.startOfDay(for: .now))!, d = Double((i * 37) % 11) / 10
            func q(_ t: HKQuantityTypeIdentifier, _ u: HKUnit, _ v: Double, _ h: Double) { let a = day.addingTimeInterval(h * 3600); if a < .now { L.append(HKQuantitySample(type: Q(t), quantity: HKQuantity(unit: u, doubleValue: v), start: a, end: min(.now, a.addingTimeInterval(60)))) } }
            q(.stepCount, .count(), 4000 + d * 2000, 1); q(.stepCount, .count(), 3500, 2); q(.restingHeartRate, bpm, 50 + d * 3, 0.5); q(.heartRateVariabilitySDNN, .secondUnit(with: .milli), 60 + d * 8, 0.4); if i % 7 == 0 { q(.bodyMass, .gramUnit(with: .kilo), 88 + d, 1) }
            var t = day.addingTimeInterval(-3600 * (1.2 - d / 2)) // etwa 23 Uhr
            for (v, h) in [(HKCategoryValueSleepAnalysis.asleepCore, 1.5), (.asleepDeep, 1.2), (.asleepREM, 0.6), (.awake, 0.2), (.asleepCore, 2.2), (.asleepREM, 1.0)] { let e = t.addingTimeInterval(h * 3600); if e < .now { L.append(HKCategorySample(type: HKCategoryType(.sleepAnalysis), value: v.rawValue, start: t, end: e)) }; t = e }
        }
        try? await s.save(L)
        let a = cal.date(byAdding: .day, value: -4, to: cal.startOfDay(for: .now))!.addingTimeInterval(17 * 3600), c = HKWorkoutConfiguration(); c.activityType = .running; c.locationType = .indoor
        let b = HKWorkoutBuilder(healthStore: s, configuration: c, device: nil); try? await b.beginCollection(at: a)
        var S: [HKSample] = []; for i in 0..<300 { let x = a.addingTimeInterval(Double(i) * 6), y = x.addingTimeInterval(6); S.append(HKQuantitySample(type: Q(.heartRate), quantity: HKQuantity(unit: bpm, doubleValue: 138 + 10 * sin(Double(i) / 25)), start: x, end: x)); S.append(HKQuantitySample(type: Q(.distanceWalkingRunning), quantity: HKQuantity(unit: .meter(), doubleValue: 15), start: x, end: y)) }
        try? await b.addSamples(S); try? await b.endCollection(at: a.addingTimeInterval(1800)); _ = try? await b.finishWorkout(); print("Testdaten angelegt")
    }
}
#endif
