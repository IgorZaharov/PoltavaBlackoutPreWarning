import Foundation

/// Launch arguments of the CI screenshot scripts (ios/scripts/gallery_screenshots.sh and
/// appstore_screenshots.sh), for example `-ZTPage 1` or `-ZTScroll main-status`.
///
/// Only Debug builds read them. CI takes its screenshots from a Debug build; the Release build that goes to
/// the App Store compiles every switch out, so no launch argument can change what a person or App Review
/// sees (guideline 5.6).
enum LaunchArgs {
    static func string(_ key: String) -> String? {
        #if DEBUG
        return UserDefaults.standard.string(forKey: key)
        #else
        return nil
        #endif
    }

    /// `1`, `YES` or `true`.
    static func flag(_ key: String) -> Bool {
        guard let raw = string(key)?.lowercased() else { return false }
        return raw == "1" || raw == "yes" || raw == "true"
    }
}
