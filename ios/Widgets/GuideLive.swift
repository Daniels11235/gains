// Geführte Intervalle in Dynamic Island und auf dem Sperrbildschirm
import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

private typealias Ctx = ActivityViewContext<GuideAttributes>
private extension ActivityViewContext<GuideAttributes> { var ink: Color { Color(hex: attributes.accent) } }

struct GuideLive: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: GuideAttributes.self) { c in
            VStack(spacing: 12) { HStack(alignment: .center) { Titles(c: c); Spacer(minLength: 12); Clock(c: c, size: 36) }; Bar(c: c); Keys(c: c) }
                .padding(16).foregroundStyle(.white).environment(\.colorScheme, .dark).widgetURL(URL(string: "\(Shared.scheme)://run/guide")).activityBackgroundTint(.black.opacity(0.82)).activitySystemActionForegroundColor(.white)
        } dynamicIsland: { c in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading, priority: 1) { Titles(c: c).padding(.leading, 6) }
                DynamicIslandExpandedRegion(.trailing) { Clock(c: c, size: 30).frame(maxHeight: .infinity).padding(.trailing, 6) }
                DynamicIslandExpandedRegion(.bottom) { VStack(spacing: 10) { Bar(c: c); Keys(c: c) }.padding(.horizontal, 6).padding(.top, 4) }
            } compactLeading: { Image(systemName: c.state.hard ? "bolt.fill" : "figure.run").font(.system(size: 13, weight: .semibold)).foregroundStyle(c.ink) }
            compactTrailing: { Clock(c: c, size: 14).frame(width: 44).foregroundStyle(c.state.hard ? c.ink : .white) }
            minimal: { Image(systemName: c.state.hard ? "bolt.fill" : "figure.run").font(.system(size: 12, weight: .semibold)).foregroundStyle(c.ink) }
            .keylineTint(c.ink).widgetURL(URL(string: "\(Shared.scheme)://run/guide"))
        }
    }
}
private struct Titles: View {
    let c: Ctx
    var body: some View { VStack(alignment: .leading, spacing: 1) { Text(c.state.title).font(.system(size: 18, weight: .semibold)).foregroundStyle(c.state.hard ? c.ink : .white).lineLimit(1); Text(c.state.sub).font(.system(size: 14)).foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.75) } }
}
private struct Clock: View {
    let c: Ctx, size: CGFloat
    var body: some View {
        Group { if c.state.paused { Text(String(format: "%d:%02d", Int(c.state.left.rounded(.up)) / 60, Int(c.state.left.rounded(.up)) % 60)).opacity(0.6) } else { Text(timerInterval: min(c.state.from, c.state.to)...c.state.to, countsDown: true) } }
            .font(.system(size: size, weight: .bold)).monospacedDigit().multilineTextAlignment(.trailing).lineLimit(1).minimumScaleFactor(0.6).frame(maxWidth: size > 20 ? 118 : 44, alignment: .trailing)
    }
}
private struct Bar: View {
    let c: Ctx
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            if c.state.paused { ProgressView(value: 1 - min(1, c.state.left / max(1, c.state.to.timeIntervalSince(c.state.from)))).tint(c.ink) } else { ProgressView(timerInterval: min(c.state.from, c.state.to)...c.state.to, countsDown: false) { EmptyView() } currentValueLabel: { EmptyView() }.tint(c.ink) }
            Text(c.state.paused ? L("Pause", "Paused") : c.state.next).font(.system(size: 13)).foregroundStyle(.secondary)
        }
    }
}
private struct Keys: View {
    let c: Ctx
    var body: some View {
        HStack(spacing: 8) {
            Button(intent: GuideSkipIntent()) { label(L("Überspringen", "Skip"), false) }.buttonStyle(.plain)
            Button(intent: GuideToggleIntent()) { label(c.state.paused ? L("Weiter", "Resume") : L("Pause", "Pause"), true) }.buttonStyle(.plain)
        }
    }
    private func label(_ t: String, _ main: Bool) -> some View { Text(t).font(.system(size: 15, weight: .semibold)).frame(maxWidth: .infinity, minHeight: 38).background(main ? c.ink : .white.opacity(0.14), in: .capsule).foregroundStyle(main ? .black : .white) }
}
