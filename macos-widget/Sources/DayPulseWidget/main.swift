import AppKit
import SwiftUI

let DAEMON_BASE = "http://127.0.0.1:43210"

struct TodaySummary: Decodable {
    struct Metrics: Decodable {
        let jobApplications: Int?
        let sqlProblems: Int?
        let dsaProblems: Int?
    }
    struct CurrentActivity: Decodable {
        let app: String?
        let title: String?
        let domain: String?
        let category: String?
    }
    let date: String?
    let primaryTopic: String?
    let metrics: Metrics?
    let focusMinutes: Int?
    let distractionMinutes: Int?
    let currentActivity: CurrentActivity?
}

@MainActor
final class WidgetViewModel: ObservableObject {
    @Published var isOnline = false
    @Published var focusMinutes = 0
    @Published var distractionMinutes = 0
    @Published var jobApps = 0
    @Published var sqlProblems = 0
    @Published var dsaProblems = 0
    @Published var currentLabel = "Connecting to DayPulse daemon..."
    @Published var selectedMood = "focused"
    @Published var noteText = ""
    @Published var quickTodoText = ""
    @Published var mode: Int = 0 // 0 = Check-In, 1 = Quick To-Do / Idea
    @Published var todoList = "today"
    @Published var statusMessage = ""
    @Published var alwaysOnTop = true

    private var timer: Timer?

    let moods: [(id: String, label: String, emoji: String)] = [
        ("focused", "Focused", "🎯"),
        ("good", "Good", "✨"),
        ("heavy-headed", "Heavy", "🌫️"),
        ("sleepy", "Sleepy", "😴"),
        ("overwhelmed", "Overwhelmed", "🌊"),
        ("resistance", "Resistance", "🧱"),
        ("urge-to-scroll", "Scroll Urge", "📱"),
        ("distracted", "Distracted", "🌀")
    ]

    init() {
        refresh()
        timer = Timer.scheduledTimer(withTimeInterval: 8.0, repeats: true) { [weak self] _ in
            Task { @MainActor in
                self?.refresh()
            }
        }
    }

    func refresh() {
        guard let url = URL(string: "\(DAEMON_BASE)/api/summary/today") else { return }
        URLSession.shared.dataTask(with: url) { [weak self] data, response, _ in
            guard let self = self else { return }
            if let data = data,
               let http = response as? HTTPURLResponse,
               http.statusCode == 200,
               let summary = try? JSONDecoder().decode(TodaySummary.self, from: data) {
                DispatchQueue.main.async {
                    self.isOnline = true
                    self.focusMinutes = summary.focusMinutes ?? 0
                    self.distractionMinutes = summary.distractionMinutes ?? 0
                    self.jobApps = summary.metrics?.jobApplications ?? 0
                    self.sqlProblems = summary.metrics?.sqlProblems ?? 0
                    self.dsaProblems = summary.metrics?.dsaProblems ?? 0
                    if let act = summary.currentActivity {
                        let target = (act.domain?.isEmpty == false) ? act.domain! : (act.app ?? "Active")
                        self.currentLabel = "\(target) · \((act.category ?? "other").replacingOccurrences(of: "_", with: " "))"
                    } else {
                        self.currentLabel = "Tracker live"
                    }
                }
            } else {
                DispatchQueue.main.async {
                    self.isOnline = false
                    self.currentLabel = "Start tracker-daemon to sync"
                }
            }
        }.resume()
    }

    func incrementMetric(_ metric: String) {
        guard let url = URL(string: "\(DAEMON_BASE)/api/metrics/increment") else { return }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try? JSONSerialization.data(withJSONObject: ["metric": metric, "delta": 1])
        URLSession.shared.dataTask(with: req) { [weak self] _, _, _ in
            DispatchQueue.main.async {
                self?.refresh()
                self?.flash("Updated \(metric)!")
            }
        }.resume()
    }

    func submitCheckIn() {
        let trimmed = noteText.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, let url = URL(string: "\(DAEMON_BASE)/api/checkins") else { return }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        let payload: [String: Any] = ["mood": selectedMood, "note": trimmed]
        req.httpBody = try? JSONSerialization.data(withJSONObject: payload)
        URLSession.shared.dataTask(with: req) { [weak self] _, resp, _ in
            DispatchQueue.main.async {
                if let http = resp as? HTTPURLResponse, http.statusCode < 300 {
                    self?.noteText = ""
                    self?.flash("Check-in logged!")
                    self?.refresh()
                } else {
                    self?.flash("Daemon offline")
                }
            }
        }.resume()
    }

    func submitTodo() {
        let trimmed = quickTodoText.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, let url = URL(string: "\(DAEMON_BASE)/api/todos") else { return }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        let payload: [String: Any] = ["title": trimmed, "list": todoList, "priority": "medium"]
        req.httpBody = try? JSONSerialization.data(withJSONObject: payload)
        URLSession.shared.dataTask(with: req) { [weak self] _, resp, _ in
            DispatchQueue.main.async {
                if let http = resp as? HTTPURLResponse, http.statusCode < 300 {
                    self?.quickTodoText = ""
                    self?.flash("Added to \(self?.todoList ?? "list")!")
                } else {
                    self?.flash("Daemon offline")
                }
            }
        }.resume()
    }

    func openDashboard() {
        if let url = URL(string: DAEMON_BASE) {
            NSWorkspace.shared.open(url)
        }
    }

    private func flash(_ msg: String) {
        statusMessage = msg
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.2) { [weak self] in
            if self?.statusMessage == msg {
                self?.statusMessage = ""
            }
        }
    }
}

struct WidgetContentView: View {
    @ObservedObject var vm: WidgetViewModel
    let onTogglePin: (Bool) -> Void
    let onHide: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            // Header
            HStack {
                Circle()
                    .fill(vm.isOnline ? Color.green : Color.gray)
                    .frame(width: 8, height: 8)
                Text("DayPulse")
                    .font(.system(size: 13, weight: .bold))
                    .foregroundColor(.white)
                Spacer()
                Button(action: {
                    vm.alwaysOnTop.toggle()
                    onTogglePin(vm.alwaysOnTop)
                }) {
                    Image(systemName: vm.alwaysOnTop ? "pin.fill" : "pin.slash")
                        .font(.system(size: 11))
                        .foregroundColor(vm.alwaysOnTop ? .indigo : .gray)
                }
                .buttonStyle(.plain)
                .help(vm.alwaysOnTop ? "Pinned above windows" : "Desktop level")

                Button(action: vm.openDashboard) {
                    Image(systemName: "arrow.up.right.square")
                        .font(.system(size: 12))
                        .foregroundColor(.gray)
                }
                .buttonStyle(.plain)
                .help("Open Full Dashboard")

                Button(action: onHide) {
                    Image(systemName: "minus.circle")
                        .font(.system(size: 12))
                        .foregroundColor(.gray)
                }
                .buttonStyle(.plain)
                .help("Minimize to Menu Bar")
            }

            // Live Activity Line
            Text(vm.currentLabel)
                .font(.system(size: 11))
                .foregroundColor(.gray)
                .lineLimit(1)

            // Stats Strip + Quick +1 Buttons
            HStack(spacing: 6) {
                statPill(title: "Focus", value: "\(vm.focusMinutes)m", color: .green)
                statPill(title: "Distract", value: "\(vm.distractionMinutes)m", color: .pink)
                quickCounter(title: "Jobs", value: vm.jobApps) { vm.incrementMetric("jobApplications") }
                quickCounter(title: "SQL", value: vm.sqlProblems) { vm.incrementMetric("sqlProblems") }
                quickCounter(title: "DSA", value: vm.dsaProblems) { vm.incrementMetric("dsaProblems") }
            }

            // Mode Switcher
            Picker("", selection: $vm.mode) {
                Text("Check-In").tag(0)
                Text("To-Do / Idea").tag(1)
            }
            .pickerStyle(.segmented)

            if vm.mode == 0 {
                // Mood Grid
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 72), spacing: 5)], spacing: 5) {
                    ForEach(vm.moods, id: \.id) { m in
                        Button(action: { vm.selectedMood = m.id }) {
                            HStack(spacing: 3) {
                                Text(m.emoji).font(.system(size: 10))
                                Text(m.label).font(.system(size: 10, weight: .medium))
                            }
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 4)
                            .background(vm.selectedMood == m.id ? Color.indigo.opacity(0.6) : Color.white.opacity(0.06))
                            .cornerRadius(7)
                            .foregroundColor(.white)
                        }
                        .buttonStyle(.plain)
                    }
                }

                HStack(spacing: 6) {
                    TextField("Log activity or mood note...", text: $vm.noteText)
                        .textFieldStyle(.roundedBorder)
                        .font(.system(size: 12))
                        .onSubmit { vm.submitCheckIn() }
                    Button("Log") { vm.submitCheckIn() }
                        .buttonStyle(.borderedProminent)
                        .tint(.indigo)
                        .controlSize(.small)
                }
            } else {
                Picker("List", selection: $vm.todoList) {
                    Text("Today").tag("today")
                    Text("Eventually").tag("eventually")
                    Text("Ideas").tag("ideas")
                }
                .pickerStyle(.segmented)

                HStack(spacing: 6) {
                    TextField("Add task or idea...", text: $vm.quickTodoText)
                        .textFieldStyle(.roundedBorder)
                        .font(.system(size: 12))
                        .onSubmit { vm.submitTodo() }
                    Button("Add") { vm.submitTodo() }
                        .buttonStyle(.borderedProminent)
                        .tint(.indigo)
                        .controlSize(.small)
                }
            }

            if !vm.statusMessage.isEmpty {
                Text(vm.statusMessage)
                    .font(.system(size: 10, weight: .medium))
                    .foregroundColor(.green)
            }
        }
        .padding(14)
        .frame(width: 330)
        .background(Color(red: 0.08, green: 0.09, blue: 0.14).opacity(0.92))
        .cornerRadius(16)
        .overlay(
            RoundedRectangle(cornerRadius: 16)
                .stroke(Color.white.opacity(0.12), lineWidth: 1)
        )
    }

    private func statPill(title: String, value: String, color: Color) -> some View {
        VStack(spacing: 1) {
            Text(value).font(.system(size: 12, weight: .bold)).foregroundColor(color)
            Text(title).font(.system(size: 9)).foregroundColor(.gray)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 5)
        .background(Color.white.opacity(0.05))
        .cornerRadius(8)
    }

    private func quickCounter(title: String, value: Int, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            VStack(spacing: 1) {
                Text("\(value)").font(.system(size: 12, weight: .bold)).foregroundColor(.white)
                Text("+ \(title)").font(.system(size: 9)).foregroundColor(.indigo)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 5)
            .background(Color.indigo.opacity(0.14))
            .cornerRadius(8)
        }
        .buttonStyle(.plain)
        .help("Click to +1 \(title)")
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate {
    private var statusItem: NSStatusItem!
    private var panel: NSPanel!
    private var viewModel: WidgetViewModel!

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory)
        viewModel = WidgetViewModel()

        // Menu Bar Item
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        if let button = statusItem.button {
            button.title = "◉ DayPulse"
            button.action = #selector(togglePanel)
            button.target = self
        }

        // Floating Desktop Widget Panel
        let contentView = WidgetContentView(
            vm: viewModel,
            onTogglePin: { [weak self] pinned in
                self?.panel.level = pinned ? .floating : .normal
            },
            onHide: { [weak self] in
                self?.panel.orderOut(nil)
            }
        )

        panel = NSPanel(
            contentRect: NSRect(x: 0, y: 0, width: 330, height: 320),
            styleMask: [.nonactivatingPanel, .borderless],
            backing: .buffered,
            defer: false
        )
        panel.isFloatingPanel = true
        panel.level = .floating
        panel.backgroundColor = .clear
        panel.isOpaque = false
        panel.hasShadow = true
        panel.isMovableByWindowBackground = true
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        panel.contentView = NSHostingView(rootView: contentView)

        if let screen = NSScreen.main {
            let frame = screen.visibleFrame
            let origin = NSPoint(x: frame.maxX - 350, y: frame.maxY - 360)
            panel.setFrameOrigin(origin)
        }
        panel.makeKeyAndOrderFront(nil)
    }

    @objc func togglePanel() {
        if panel.isVisible {
            panel.orderOut(nil)
        } else {
            panel.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
        }
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.run()
