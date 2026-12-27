// Laufendes Training auf dem Sperrbildschirm und in der Dynamic Island
import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

private typealias Ctx = ActivityViewContext<WorkoutAttributes>
private extension ActivityViewContext<WorkoutAttributes> {
    var ink: Color { Color(hex: attributes.accent) }
    var resting: Bool { if let e = state.restEnd { return e > .now && !isStale }; return false }
    var restJustEnded: Bool { state.restEnd != nil && !resting }
    var finished: Bool { state.next == nil && state.total > 0 }
    var restRange: ClosedRange<Date>? { guard resting, let e = state.restEnd else { return nil }; return min(state.restStart ?? .now, e)...e }
}

struct WorkoutLive: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: WorkoutAttributes.self) { c in
            LockScreenView(c: c).activityBackgroundTint(.black.opacity(0.82)).activitySystemActionForegroundColor(.white)
        } dynamicIsland: { c in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading, priority: 1) { SetText(c: c).padding(.leading, 6) }
                DynamicIslandExpandedRegion(.trailing) { BigTimer(c: c, size: 30).frame(maxHeight: .infinity).padding(.trailing, 6) }
                DynamicIslandExpandedRegion(.bottom) { VStack(spacing: 10) { RestBar(c: c); Buttons(c: c) }.padding(.horizontal, 6).padding(.top, 4) }
            } compactLeading: {
                Image(systemName: c.finished ? "checkmark" : c.restJustEnded ? "bolt.fill" : "dumbbell.fill").font(.system(size: 13, weight: .semibold)).foregroundStyle(c.ink)
            } compactTrailing: {
                Group {
                    if let r = c.restRange { Text(timerInterval: r, countsDown: true).frame(width: 42) }
                    else if c.restJustEnded { Text(L("Los", "Go")).foregroundStyle(c.ink) }
                    else { Text("\(c.state.done)/\(c.state.total)") }
                }.font(.system(size: 14, weight: .semibold)).monospacedDigit()
            } minimal: {
                if let r = c.restRange { ProgressView(timerInterval: r, countsDown: true) { EmptyView() } currentValueLabel: { Image(systemName: "dumbbell.fill").font(.system(size: 8)) }.progressViewStyle(.circular).tint(c.ink) }
                else { Image(systemName: c.restJustEnded ? "bolt.fill" : "dumbbell.fill").font(.system(size: 12, weight: .semibold)).foregroundStyle(c.ink) }
            }
            .keylineTint(c.ink)
            .widgetURL(URL(string: "\(Shared.scheme)://workout"))
        }
    }
}

private struct SetText: View {
    let c: Ctx
    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(c.finished ? L("Alles geschafft", "All done") : c.state.next?.ex ?? c.attributes.name).font(.system(size: 17, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.75)
            Text(c.finished ? L("Beende dein Training in der App", "End your workout in the app") : c.state.next.map { "\($0.load) · \($0.what)" } ?? L("\(c.state.done) von \(c.state.total) Sätzen", "\(c.state.done) of \(c.state.total) sets")).font(.system(size: 14)).foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.75)
        }
    }
}
private struct BigTimer: View {
    let c: Ctx, size: CGFloat
    var body: some View {
        Group {
            if let r = c.restRange { Text(timerInterval: r, countsDown: true) }
            else if c.restJustEnded { Text(L("Los", "Go")).foregroundStyle(c.ink) }
            else { Text(c.attributes.start, style: .timer) }
        }
        .font(.system(size: size, weight: .bold)).monospacedDigit().multilineTextAlignment(.trailing).lineLimit(1).minimumScaleFactor(0.6).frame(maxWidth: 110, alignment: .trailing)
    }
}
private struct RestBar: View {
    let c: Ctx
    var body: some View {
        if let r = c.restRange { ProgressView(timerInterval: r, countsDown: true) { EmptyView() } currentValueLabel: { EmptyView() }.progressViewStyle(.linear).tint(c.ink) }
        else { ProgressView(value: Double(c.state.done), total: Double(max(1, c.state.total))).tint(c.ink) }
    }
}
private struct Buttons: View {
    let c: Ctx
    var body: some View {
        HStack(spacing: 8) {
            if c.resting {
                pill("+15 s", AddRestIntent()); pill(L("Weiter", "Skip rest"), SkipRestIntent(), main: true)
            } else if !c.finished {
                pill(L("Satz fertig", "Set done"), FinishSetIntent(), main: true, icon: "checkmark")
            }
        }
    }
    private func pill(_ t: String, _ i: some AppIntent, main: Bool = false, icon: String? = nil) -> some View {
        Button(intent: i) {
            HStack(spacing: 6) { if let icon { Image(systemName: icon).font(.system(size: 13, weight: .bold)) }; Text(t).font(.system(size: 15, weight: .semibold)) }
                .frame(maxWidth: .infinity, minHeight: 38)
                .background(main ? c.ink : .white.opacity(0.14), in: .capsule).foregroundStyle(main ? .black : .white)
        }.buttonStyle(.plain)
    }
}
private struct LockScreenView: View {
    let c: Ctx
    var body: some View {
        VStack(spacing: 12) {
            HStack(alignment: .center) { SetText(c: c); Spacer(minLength: 12); BigTimer(c: c, size: 34) }
            RestBar(c: c)
            Buttons(c: c)
        }
        .padding(16).foregroundStyle(.white).environment(\.colorScheme, .dark).widgetURL(URL(string: "\(Shared.scheme)://workout"))
    }
}
