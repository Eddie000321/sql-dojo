// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "SQLDojo",
    platforms: [.macOS(.v13)],
    products: [.executable(name: "SQLDojo", targets: ["SQLDojo"])],
    targets: [
        .executableTarget(
            name: "SQLDojo",
            linkerSettings: [.linkedFramework("AppKit"), .linkedFramework("WebKit")]
        )
    ]
)
