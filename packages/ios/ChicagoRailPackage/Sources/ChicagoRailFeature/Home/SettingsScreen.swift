import ChicagoRailKit
import SwiftUI

/// How the app looks, and what it is
struct SettingsScreen: View {
    @AppStorage(Appearance.key) private var appearance = Appearance.system
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 28) {
                    VStack(alignment: .leading, spacing: 10) {
                        Text("Appearance").font(.headline)
                        Picker("Appearance", selection: $appearance) {
                            ForEach(Appearance.allCases, id: \.self) { Text($0.name).tag($0) }
                        }
                        .pickerStyle(.segmented)
                    }
                    about
                    VStack(spacing: 10) {
                        link("Chicago Rail on the web", "https://chicagorail.app")
                        link("For developers", "https://api.chicagorail.app/docs")
                    }
                }
                .gutter()
                .padding(.vertical, 16)
            }
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { Button("Done") { dismiss() } }
        }
        .tint(Palette.ink)
    }

    private var about: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 12) {
                Mark().frame(width: 36, height: 36)
                VStack(alignment: .leading, spacing: 1) {
                    Text("Chicago Rail").font(.headline)
                    if let version { Text("Version \(version)").font(.footnote).foregroundStyle(Palette.quiet) }
                }
            }
            .accessibilityElement(children: .combine)
            Text("Not affiliated with Metra or CTA.").font(.subheadline.weight(.semibold))
            Text("""
                Timetables, live trains and alerts are data from Metra and the Chicago Transit Authority. Live times are \
                estimates. All times are Chicago time.
                """)
                .font(.subheadline)
                .foregroundStyle(Palette.quiet)
            Text("Your location is only used to find stations near you.")
                .font(.subheadline)
                .foregroundStyle(Palette.quiet)
        }
        .card()
    }

    private var version: String? { Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String }

    private func link(_ title: String, _ address: String) -> some View {
        Link(destination: URL(string: address)!) {
            HStack {
                Text(title).fontWeight(.medium)
                Spacer()
                Image(systemName: "arrow.up.right").imageScale(.small).foregroundStyle(Palette.quiet)
            }
            .font(.subheadline)
            .card()
        }
        .buttonStyle(.pressable)
    }
}
