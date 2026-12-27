// Apples Sprachmodell auf dem Gerät (ab iOS 26, iPhone 15 Pro oder neuer mit Apple Intelligence).
// Kein Server, kein Konto, kein Schlüssel: Trainingsdaten und Fragen verlassen das iPhone nicht.
import Foundation
#if canImport(FoundationModels)
import FoundationModels
#endif

@MainActor enum OnDeviceAI {
    /// ready: kann antworten · off: Apple Intelligence ist aus · loading: Modell wird geladen · no: Gerät kann es nicht
    static var state: String {
        #if canImport(FoundationModels)
        if #available(iOS 26.0, *) {
            switch SystemLanguageModel.default.availability {
            case .available: return "ready"
            case .unavailable(.appleIntelligenceNotEnabled): return "off"
            case .unavailable(.modelNotReady): return "loading"
            default: return "no"
            }
        }
        #endif
        return "no"
    }
    static func ask(_ system: String, _ prompt: String, on part: @escaping (String) -> Void) async throws -> String {
        #if canImport(FoundationModels)
        if #available(iOS 26.0, *) {
            let session = LanguageModelSession(instructions: system)
            var full = ""
            for try await p in session.streamResponse(to: prompt, options: GenerationOptions(temperature: 0.2, maximumResponseTokens: 450)) { full = p.content; part(full) }
            return full
        }
        #endif
        throw CocoaError(.featureUnsupported)
    }
    static func message(_ e: Error) -> String {
        #if canImport(FoundationModels)
        if #available(iOS 26.0, *), let g = e as? LanguageModelSession.GenerationError {
            switch g {
            case .exceededContextWindowSize: return L("Deine Daten sind zu lang für die KI auf dem iPhone. Nimm unten die Variante für ChatGPT, Claude oder Gemini.", "Your data is too long for the AI on your iPhone. Use the option for ChatGPT, Claude or Gemini below.")
            case .guardrailViolation: return L("Darauf darf die KI auf dem iPhone nicht antworten. Formulier die Frage etwas anders.", "The AI on your iPhone isn't allowed to answer that. Try wording the question differently.")
            case .unsupportedLanguageOrLocale: return L("Die KI auf diesem iPhone spricht noch kein Deutsch. Stell Apple Intelligence auf Deutsch um.", "The AI on this iPhone doesn't support this language yet. Change the Apple Intelligence language in Settings.")
            case .rateLimited: return L("Kurz zu viele Fragen. Warte einen Moment.", "Too many questions at once. Wait a moment.")
            default: break
            }
        }
        #endif
        return L("Das hat nicht geklappt. Versuch es noch einmal.", "That didn't work. Try again.")
    }
}
