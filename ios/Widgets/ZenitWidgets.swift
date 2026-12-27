import SwiftUI
import WidgetKit

@main
struct ZenitWidgets: WidgetBundle {
    var body: some Widget {
        WorkoutLive()
        GuideLive()
        TodayWidget()
        FormWidget()
        FoodWidget()
        LockWidget()
        if #available(iOS 18.0, *) { StartControl(); FoodControl() }
    }
}
