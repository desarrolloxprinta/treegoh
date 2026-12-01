//
//  TreegohWidget.swift
//  Treegoh Botanical Sanctuary — Native iOS WidgetKit
//
//  Created for Treegoh iOS Home & Lock Screen.
//  Compatible with iOS 16.0+, WidgetKit and SwiftUI.
//

import WidgetKit
import SwiftUI

// MARK: - Data Models

struct SanctuaryWidgetData: Codable {
    let sanctuaryName: String?
    let streakDays: Int?
    let streakTitle: String?
    let duoMessageTitle: String?
    let duoMessageBody: String?
    let urgency: String? // "optimo", "atencion", "urgente"
    let pendingWateringsCount: Int?
    let pendingOtherCount: Int?
    let nextWateringPlantName: String?
    let nextWateringSpaceName: String?
    let nextWateringDays: Int?
    let lastUpdatedIso: String?
    let totalPlantsCount: Int?
    let temperatureCelsius: Double?
    let weatherCondition: String?
}

struct SanctuaryEntry: TimelineEntry {
    let date: Date
    let data: SanctuaryWidgetData
}

// MARK: - Timeline Provider

struct Provider: TimelineProvider {
    let appGroupId = "group.com.treegoh.app"
    let storageKey = "sanctuary_widget_data"

    func placeholder(in context: Context) -> SanctuaryEntry {
        SanctuaryEntry(date: Date(), data: previewData)
    }

    func getSnapshot(in context: Context, completion: @escaping (SanctuaryEntry) -> Void) {
        let entry = SanctuaryEntry(date: Date(), data: loadData() ?? previewData)
        completion(entry)
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<SanctuaryEntry>) -> Void) {
        let currentData = loadData() ?? previewData
        let currentDate = Date()
        let nextUpdate = Calendar.current.date(byAdding: .minute, value: 30, to: currentDate) ?? currentDate.addingTimeInterval(1800)

        let entry = SanctuaryEntry(date: currentDate, data: currentData)
        let timeline = Timeline(entries: [entry], policy: .after(nextUpdate))
        completion(timeline)
    }

    private func loadData() -> SanctuaryWidgetData? {
        guard let sharedDefaults = UserDefaults(suiteName: appGroupId) else { return nil }
        guard let jsonString = sharedDefaults.string(forKey: storageKey),
              let jsonData = jsonString.data(using: .utf8) else {
            return nil
        }
        return try? JSONDecoder().decode(SanctuaryWidgetData.self, from: jsonData)
    }

    private var previewData: SanctuaryWidgetData {
        SanctuaryWidgetData(
            sanctuaryName: "Santuario Botánico",
            streakDays: 14,
            streakTitle: "Custodio del Microclima",
            duoMessageTitle: "Santuario en equilibrio",
            duoMessageBody: "Tus Monsteras respiran en paz. Sustrato con humedad óptima.",
            urgency: "optimo",
            pendingWateringsCount: 0,
            pendingOtherCount: 0,
            nextWateringPlantName: "Monstera Deliciosa",
            nextWateringSpaceName: "Salón Principal",
            nextWateringDays: 3,
            lastUpdatedIso: ISO8601DateFormatter().string(from: Date()),
            totalPlantsCount: 8,
            temperatureCelsius: 22.5,
            weatherCondition: "despejado"
        )
    }
}

// MARK: - Color Palette

extension Color {
    static let treegohBackground = Color(red: 10/255, green: 20/255, blue: 14/255)
    static let treegohCardBg = Color(red: 18/255, green: 32/255, blue: 24/255)
    static let treegohSage = Color(red: 230/255, green: 232/255, blue: 196/255)
    static let treegohEmerald = Color(red: 134/255, green: 239/255, blue: 172/255)
    static let treegohAmber = Color(red: 251/255, green: 191/255, blue: 36/255)
    static let treegohCoral = Color(red: 248/255, green: 113/255, blue: 113/255)
    static let treegohMuted = Color(white: 0.7)
}

// MARK: - Views

struct TreegohSmallWidgetView: View {
    let data: SanctuaryWidgetData

    var urgencyColor: Color {
        if data.urgency == "urgente" { return .treegohCoral }
        if data.urgency == "atencion" { return .treegohAmber }
        return .treegohEmerald
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            // Header: Brand & Streak
            HStack {
                Text("TREEGOH")
                    .font(.system(size: 9, weight: .semibold, design: .monospaced))
                    .foregroundColor(.treegohSage.opacity(0.8))
                    .tracking(1.2)
                Spacer()
                HStack(spacing: 3) {
                    Circle()
                        .fill(urgencyColor)
                        .frame(width: 5, height: 5)
                    Text("\(data.streakDays ?? 1)d")
                        .font(.system(size: 11, weight: .medium, design: .rounded))
                        .foregroundColor(.treegohSage)
                }
            }

            Spacer()

            // Center: Next Watering Plant
            Text("PRÓXIMO RIEGO")
                .font(.system(size: 8, weight: .medium))
                .foregroundColor(.treegohMuted)
                .tracking(0.8)

            Text(data.nextWateringPlantName ?? "Santuario")
                .font(.system(size: 14, weight: .semibold))
                .foregroundColor(.white)
                .lineLimit(1)

            // Days counter pill
            HStack(spacing: 4) {
                if let days = data.nextWateringDays {
                    Text(days == 0 ? "Hoy" : (days == 1 ? "Mañana" : "En \(days) días"))
                        .font(.system(size: 11, weight: .medium))
                        .foregroundColor(urgencyColor)
                }
                Spacer()
                Text(data.nextWateringSpaceName ?? "Interior")
                    .font(.system(size: 10, weight: .regular))
                    .foregroundColor(.treegohMuted)
                    .lineLimit(1)
            }
        }
        .padding(14)
        .background(Color.treegohBackground)
    }
}

struct TreegohMediumWidgetView: View {
    let data: SanctuaryWidgetData

    var urgencyColor: Color {
        if data.urgency == "urgente" { return .treegohCoral }
        if data.urgency == "atencion" { return .treegohAmber }
        return .treegohEmerald
    }

    var body: some View {
        HStack(spacing: 14) {
            // Left Column: Sanctuary Health & Duolingo microcopy
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 6) {
                    Circle()
                        .fill(urgencyColor)
                        .frame(width: 7, height: 7)
                    Text("RACHA: \(data.streakDays ?? 1) DÍAS")
                        .font(.system(size: 9, weight: .semibold, design: .monospaced))
                        .foregroundColor(.treegohSage)
                        .tracking(1.0)
                }

                Text(data.duoMessageTitle ?? "Santuario en calma")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundColor(.white)

                Text(data.duoMessageBody ?? "Plantas hidratadas y en equilibrio.")
                    .font(.system(size: 10, weight: .regular))
                    .foregroundColor(.treegohMuted)
                    .lineLimit(3)

                Spacer()

                HStack(spacing: 8) {
                    Text("\(data.totalPlantsCount ?? 0) plantas")
                        .font(.system(size: 9, weight: .medium))
                        .foregroundColor(.treegohSage.opacity(0.8))

                    if let temp = data.temperatureCelsius {
                        Text("· \(String(format: "%.0f", temp))°C")
                            .font(.system(size: 9, weight: .medium))
                            .foregroundColor(.treegohMuted)
                    }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)

            Divider()
                .background(Color.white.opacity(0.12))

            // Right Column: Next task card
            VStack(alignment: .leading, spacing: 8) {
                Text("PRÓXIMA HIDRATACIÓN")
                    .font(.system(size: 8, weight: .semibold))
                    .foregroundColor(.treegohMuted)
                    .tracking(0.8)

                Text(data.nextWateringPlantName ?? "Santuario")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundColor(.white)
                    .lineLimit(1)

                Text(data.nextWateringSpaceName ?? "Interior")
                    .font(.system(size: 10, weight: .regular))
                    .foregroundColor(.treegohMuted)

                Spacer()

                HStack {
                    if let days = data.nextWateringDays {
                        Text(days == 0 ? "Urgente hoy" : (days == 1 ? "Mañana" : "En \(days) días"))
                            .font(.system(size: 11, weight: .semibold))
                            .foregroundColor(urgencyColor)
                    }
                    Spacer()
                }
                .padding(.horizontal, 8)
                .padding(.vertical, 4)
                .background(urgencyColor.opacity(0.15))
                .cornerRadius(6)
            }
            .frame(width: 120, alignment: .leading)
        }
        .padding(14)
        .background(Color.treegohBackground)
    }
}

// MARK: - Widget Entry View

struct TreegohWidgetEntryView: View {
    var entry: Provider.Entry
    @Environment(\.widgetFamily) var family

    var body: some View {
        switch family {
        case .systemSmall:
            TreegohSmallWidgetView(data: entry.data)
        case .systemMedium:
            TreegohMediumWidgetView(data: entry.data)
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 2) {
                Text("Treegoh · Racha \(entry.data.streakDays ?? 1)d")
                    .font(.system(size: 11, weight: .bold))
                Text("\(entry.data.nextWateringPlantName ?? "Planta"): \(entry.data.nextWateringDays == 0 ? "Hoy" : "\(entry.data.nextWateringDays ?? 0)d")")
                    .font(.system(size: 10))
            }
        case .accessoryCircular:
            Gauge(value: Double(max(0, 7 - (entry.data.nextWateringDays ?? 0))), in: 0...7) {
                Text("Días")
            } currentValueLabel: {
                Text("\(entry.data.nextWateringDays ?? 0)d")
                    .font(.system(size: 10, weight: .bold))
            }
            .gaugeStyle(.accessoryCircular)
        default:
            TreegohSmallWidgetView(data: entry.data)
        }
    }
}

// MARK: - Widget Configuration

@main
struct TreegohWidget: Widget {
    let kind: String = "TreegohSanctuaryWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: Provider()) { entry in
            TreegohWidgetEntryView(entry: entry)
        }
        .configurationDisplayName("Santuario Treegoh")
        .description("Visualiza la racha de tu santuario y el próximo riego directamente en tu pantalla de inicio.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryCircular])
    }
}

