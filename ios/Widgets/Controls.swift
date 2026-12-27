// Knöpfe fürs Kontrollzentrum, den Sperrbildschirm und die Aktionstaste (ab iOS 18)
import AppIntents
import SwiftUI
import WidgetKit

@available(iOS 18.0, *)
struct StartControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "start") { ControlWidgetButton(action: StartWorkoutIntent()) { Label("Training starten", systemImage: "dumbbell.fill") } }
            .displayName("Training starten").description("Startet dein nächstes Krafttraining.")
    }
}
@available(iOS 18.0, *)
struct FoodControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "eat") { ControlWidgetButton(action: LogFoodIntent()) { Label("Essen eintragen", systemImage: "fork.knife") } }
            .displayName("Essen eintragen").description("Öffnet direkt die Suche.")
    }
}
