// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "DayPulseWidget",
    platforms: [
        .macOS(.v13)
    ],
    targets: [
        .executableTarget(
            name: "DayPulseWidget",
            path: "Sources/DayPulseWidget"
        )
    ]
)
