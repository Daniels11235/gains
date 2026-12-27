// Widgets für Home- und Sperrbildschirm. Alle zeigen denselben Stand, den die App zuletzt geliefert hat.
import SwiftUI
import WidgetKit

struct Entry: TimelineEntry { let date: Date; let snap: Snapshot?; var day: Snapshot.Day? { snap?.on(date) } }
struct Provider: TimelineProvider {
    func placeholder(in c: Context) -> Entry { Entry(date: .now, snap: .sample) }
    func getSnapshot(in c: Context, completion: @escaping (Entry) -> Void) { completion(Entry(date: .now, snap: Snapshot.current ?? (c.isPreview ? .sample : nil))) }
    // Ein Eintrag je Tag: Um Mitternacht springt das Widget von selbst auf den nächsten
    func getTimeline(in c: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        let cal = Calendar.current, s = Snapshot.current, today = cal.startOfDay(for: .now)
        let days = (1..<7).compactMap { cal.date(byAdding: .day, value: $0, to: today) }.map { Entry(date: $0, snap: s) }
        completion(Timeline(entries: [Entry(date: .now, snap: s)] + days, policy: .atEnd))
    }
}
private func link(_ to: String) -> URL? { URL(string: "\(Shared.scheme)://\(to)") }
private struct Ground: ViewModifier { let snap: Snapshot?; func body(content: Content) -> some View { content.containerBackground(for: .widget) { snap?.ground ?? Color("WidgetBackground") } } }
private struct Hint: View { var body: some View { VStack(alignment: .leading, spacing: 4) { Text("Zenit").font(.headline); Text(L("Öffne die App einmal, dann füllt sich das Widget.", "Open the app once and the widget fills up.")).font(.caption).foregroundStyle(.secondary) }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading) } }

struct Spark: View {
    let v: [Double], ink: Color
    var body: some View {
        GeometryReader { g in
            let lo = v.min() ?? 0, hi = v.max() ?? 1, h = max(hi - lo, 0.001)
            let p = v.enumerated().map { i, y in CGPoint(x: (g.size.width - 5) * CGFloat(i) / CGFloat(max(1, v.count - 1)), y: 3 + (g.size.height - 6) * CGFloat(1 - (y - lo) / h)) }
            Path { q in for (i, a) in p.enumerated() { if i == 0 { q.move(to: a) } else { q.addLine(to: a) } } }.stroke(ink, style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
            if let l = p.last { Circle().fill(ink).frame(width: 7, height: 7).position(l) }
        }
    }
}
// Bewusst ohne Grün und Rot: Mehr Form ist nicht immer besser
private struct Delta: View {
    let d: Double
    var body: some View { if abs(d) >= 0.5 { Text("\(d > 0 ? "+" : "−")\(de(abs(d), 0))").font(.system(size: 13, weight: .semibold)).foregroundStyle(.secondary) } }
}
private struct UnitRow: View {
    let u: Snapshot.Unit, ink: Color
    var body: some View {
        HStack(spacing: 10) {
            Image(systemName: u.done ? "checkmark" : symbol(u.icon)).font(.system(size: 13, weight: .semibold)).frame(width: 30, height: 30).foregroundStyle(u.done ? AnyShapeStyle(Color("WidgetBackground")) : AnyShapeStyle(.primary)).background(u.done ? AnyShapeStyle(ink) : AnyShapeStyle(.quaternary), in: .circle)
            VStack(alignment: .leading, spacing: 0) { Text(u.t).font(.system(size: 15, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.75); Text(u.done ? L("Erledigt", "Done") : u.s).font(.system(size: 12.5)).foregroundStyle(.secondary).lineLimit(1) }
        }
    }
}

// ---------- Form ----------
struct FormWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "form", provider: Provider()) { e in FormView(e: e).modifier(Ground(snap: e.snap)).widgetURL(link("form")) }
            .configurationDisplayName("Deine Form").description("Dein Stand und der Verlauf der letzten Wochen.").supportedFamilies([.systemSmall, .systemMedium])
    }
}
private struct FormView: View {
    let e: Entry
    var body: some View {
        if let s = e.snap {
            VStack(alignment: .leading, spacing: 0) {
                Text("Form").font(.system(size: 13)).foregroundStyle(.secondary)
                HStack(alignment: .firstTextBaseline, spacing: 8) { Text(s.form.map { de($0, 0) } ?? "–").font(.system(size: 34, weight: .bold)).tracking(-1).minimumScaleFactor(0.7).lineLimit(1); if let d = s.delta { Delta(d: d) } }
                Spacer(minLength: 6)
                if s.line.count > 1 { Spark(v: s.line, ink: s.ink).widgetAccentable() } else { Text(L("Wächst mit jedem Training", "Grows with every workout")).font(.caption).foregroundStyle(.secondary) }
            }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        } else { Hint() }
    }
}

// ---------- Heute ----------
struct TodayWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "today", provider: Provider()) { e in TodayView(e: e).modifier(Ground(snap: e.snap)).widgetURL(link("today")) }
            .configurationDisplayName("Heute").description("Dein Training, dein Essen und deine Woche.").supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}
private struct TodayView: View {
    @Environment(\.widgetFamily) private var f
    let e: Entry
    var body: some View {
        if let s = e.snap, let d = e.day {
            let ink = s.ink
            switch f {
            case .systemSmall:
                VStack(alignment: .leading, spacing: 8) { Text(L("Heute", "Today")).font(.system(size: 13)).foregroundStyle(.secondary); units(d, ink, 2); Spacer(minLength: 0) }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            case .systemLarge:
                VStack(alignment: .leading, spacing: 14) {
                    Text(L("Heute", "Today")).font(.system(size: 13)).foregroundStyle(.secondary)
                    units(d, ink, 3)
                    if s.food { food(d, ink) }
                    Spacer(minLength: 0)
                    if s.line.count > 1 { HStack(spacing: 14) { Text("Form").font(.system(size: 13)).foregroundStyle(.secondary); Spark(v: s.line, ink: ink).frame(height: 30); Text(s.form.map { de($0, 0) } ?? "–").font(.system(size: 17, weight: .bold)) } }
                    WeekDots(w: s.week, ink: ink)
                }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            default:
                HStack(spacing: 18) {
                    VStack(alignment: .leading, spacing: 8) { Text(L("Heute", "Today")).font(.system(size: 13)).foregroundStyle(.secondary); units(d, ink, 2); Spacer(minLength: 0) }.frame(maxWidth: .infinity, alignment: .leading)
                    VStack(alignment: .leading, spacing: 10) { if s.food { food(d, ink) } else { Spark(v: s.line, ink: ink) }; Spacer(minLength: 0); WeekDots(w: s.week, ink: ink) }.frame(width: 128)
                }
            }
        } else { Hint() }
    }
    @ViewBuilder private func units(_ d: Snapshot.Day, _ ink: Color, _ n: Int) -> some View {
        if d.units.isEmpty { UnitRow(u: .init(icon: "rest", t: L("Ruhetag", "Rest day"), s: L("Erhol dich gut", "Recover well"), done: false), ink: ink) }
        ForEach(d.units.prefix(n), id: \.self) { UnitRow(u: $0, ink: ink) }
        if d.units.count < 2, let t = e.snap?.next(after: e.date) { Text(t).font(.system(size: 12.5)).foregroundStyle(.secondary).lineLimit(2) }
    }
    private func food(_ d: Snapshot.Day, _ ink: Color) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(alignment: .firstTextBaseline, spacing: 4) { Text(de(Double(abs(d.kcal)), 0)).font(.system(size: 20, weight: .bold)); Text(d.kcal >= 0 ? L("kcal übrig", "kcal left") : L("kcal drüber", "kcal over")).font(.system(size: 12)).foregroundStyle(.secondary) }
            ProgressView(value: min(1, max(0, 1 - Double(d.kcal) / Double(max(1, d.kcalGoal))))).tint(d.kcal < 0 ? .red : ink)
            Text(d.p > 0 ? L("Noch \(d.p) g Protein", "\(d.p) g protein to go") : L("Protein geschafft", "Protein done")).font(.system(size: 12)).foregroundStyle(.secondary)
        }
    }
}
private struct WeekDots: View {
    let w: Snapshot.Week, ink: Color
    var body: some View {
        HStack(spacing: 0) { ForEach(Array(zip(Shared.english ? ["M", "T", "W", "T", "F", "S", "S"] : ["M", "D", "M", "D", "F", "S", "S"], w.days).enumerated()), id: \.offset) { _, x in
            VStack(spacing: 3) { Circle().fill(x.1 ? AnyShapeStyle(ink) : AnyShapeStyle(.quaternary)).frame(width: 10, height: 10); Text(x.0).font(.system(size: 9.5)).foregroundStyle(.secondary) }.frame(maxWidth: .infinity)
        } }
    }
}

// ---------- Essen ----------
struct FoodWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "food", provider: Provider()) { e in FoodView(e: e).modifier(Ground(snap: e.snap)).widgetURL(link("eat")) }
            .configurationDisplayName("Essen").description("Was heute noch drin ist. Antippen zum Eintragen.").supportedFamilies([.systemSmall])
    }
}
private struct FoodView: View {
    let e: Entry
    var body: some View {
        if let s = e.snap, let d = e.day {
            let ink = s.ink
            VStack(alignment: .leading, spacing: 0) {
                Text(d.kcal >= 0 ? L("Noch übrig", "Left") : L("Drüber", "Over")).font(.system(size: 13)).foregroundStyle(.secondary)
                Text(de(Double(abs(d.kcal)), 0)).font(.system(size: 34, weight: .bold)).tracking(-1).minimumScaleFactor(0.7).lineLimit(1)
                Text("kcal").font(.system(size: 13)).foregroundStyle(.secondary)
                Spacer(minLength: 4)
                ProgressView(value: min(1, max(0, 1 - Double(d.kcal) / Double(max(1, d.kcalGoal))))).tint(d.kcal < 0 ? .red : ink)
                Text(d.p > 0 ? L("Noch \(d.p) g Protein", "\(d.p) g protein to go") : L("Protein geschafft", "Protein done")).font(.system(size: 13, weight: .medium)).lineLimit(1).minimumScaleFactor(0.8).padding(.top, 6)
            }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        } else { Hint() }
    }
}

// ---------- Sperrbildschirm ----------
struct LockWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "lock", provider: Provider()) { e in LockView(e: e).containerBackground(.clear, for: .widget).widgetURL(link("today")) }
            .configurationDisplayName("Heute").description("Kalorien, nächstes Training oder deine Form.").supportedFamilies([.accessoryCircular, .accessoryRectangular, .accessoryInline])
    }
}
private struct LockView: View {
    @Environment(\.widgetFamily) private var f
    let e: Entry
    var body: some View {
        let d = e.day, u = d?.units.first { !$0.done } ?? d?.units.first
        switch f {
        case .accessoryCircular:
            if let d, e.snap?.food == true { Gauge(value: min(1, max(0, 1 - Double(d.kcal) / Double(max(1, d.kcalGoal))))) { Image(systemName: "fork.knife") } currentValueLabel: { Text(de(Double(abs(d.kcal)), 0)).minimumScaleFactor(0.5) }.gaugeStyle(.accessoryCircular) }
            else { Gauge(value: Double(min(e.snap?.week.done ?? 0, e.snap?.week.goal ?? 1)), in: 0...Double(max(1, e.snap?.week.goal ?? 1))) { Image(systemName: "bolt.fill") } currentValueLabel: { Text("\(e.snap?.week.done ?? 0)") }.gaugeStyle(.accessoryCircular) }
        case .accessoryInline: Label(u.map { $0.done ? L("\($0.t) geschafft", "\($0.t) done") : $0.t } ?? L("Ruhetag", "Rest day"), systemImage: u.map { symbol($0.icon) } ?? "moon.fill")
        default:
            VStack(alignment: .leading, spacing: 1) {
                Label(u.map { $0.t } ?? L("Ruhetag", "Rest day"), systemImage: u.map { $0.done ? "checkmark.circle.fill" : symbol($0.icon) } ?? "moon.fill").font(.headline).widgetAccentable().lineLimit(1)
                Text(u.map { $0.done ? L("Erledigt", "Done") : $0.s } ?? L("Erhol dich gut", "Recover well")).lineLimit(1)
                if let s = e.snap { Text(L("Woche \(s.week.done) von \(s.week.goal)", "Week \(s.week.done) of \(s.week.goal)")).foregroundStyle(.secondary) }
            }.frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}
