import SwiftUI

/// About page (port of Android ui/screens/AboutScreen.kt 1.4.0): identity, Help, description, links and the
/// disclaimer. iOS differences: Help with the demo, the step-by-step tips and the queue search (the tips and
/// the demo start only from here; App Review guideline 5.6); no block after the links (owner, 2026-12-01:
/// Android and the web have one, the iPhone app does not); no mini-game entry (owner decision D3); a privacy
/// policy link (App Review item R6); every link opens in Safari, never inside the app (R3).
struct AboutScreen: View {
    let lang: String
    /// A double tap on the About dock button scrolls back to the top.
    var scrollTop = AppModel.PageJump(page: -1, seq: 0)
    var onTour: () -> Void = {}
    var onDemo: () -> Void = {}
    var onQueueHelp: () -> Void = {}

    private var version: String {
        let raw = (Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "").ktTrim()
        return "v" + (raw.range(of: #"^[0-9]+\.[0-9]+"#, options: .regularExpression) != nil ? raw : "1.4.0")
    }

    var body: some View {
        ScrollView {
          ScrollViewReader { proxy in
            VStack(spacing: 16) {
                identity
                help
                description
                block(title: AppStrings.aboutLinksTitle(lang)) {
                    LinkRow(title: AppStrings.devProfile(lang), detail: "github.com/IgorZaharov", url: "https://github.com/IgorZaharov", lang: lang) {
                        tile(Color.white) { Image(systemName: "chevron.left.forwardslash.chevron.right").foregroundStyle(Color.black) }
                    }
                    LinkRow(title: AppStrings.desktopApp(lang), detail: "github.com/IgorZaharov/PoltavaBlackoutPreWarning",
                            url: AppStrings.IOS_REPO_URL, lang: lang) {
                        tile(Color(argb: 0x26FFFFFF)) { Image(systemName: "desktopcomputer").foregroundStyle(Color.white) }
                    }
                    LinkRow(title: AppStrings.repoIssues(lang), detail: "github.com/IgorZaharov/.../issues",
                            url: AppStrings.IOS_ISSUES_URL, lang: lang) {
                        tile(ZtColors.accent) { Image(systemName: "ladybug.fill").foregroundStyle(Color.white) }
                    }
                    LinkRow(title: AppStrings.privacyPolicyIos(lang), detail: "github.com/IgorZaharov/.../PRIVACY_POLICY_IOS.md",
                            url: AppStrings.PRIVACY_POLICY_URL_IOS, lang: lang) {
                        tile(Color(argb: 0x26FFFFFF)) { Image(systemName: "hand.raised.fill").foregroundStyle(Color.white) }
                    }
                }
                disclaimer
                Spacer(minLength: 96)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            .launchScroll(proxy, active: true)
            .scrollsToTop(proxy, page: 2, request: scrollTop)
          }
        }
    }

    /// Help: the step-by-step tips, the demo of the main screen and the queue search, each on demand.
    private var help: some View {
        block(title: AppStrings.helpTitleIos(lang)) {
            HelpRow(title: AppStrings.helpDemoIos(lang), detail: AppStrings.helpDemoDetailIos(lang), symbol: "play.rectangle.fill",
                    fill: ZtChipTone.amber.fill, symbolColor: ZtChipTone.amber.text, action: onDemo)
            HelpRow(title: AppStrings.helpTourIos(lang), detail: AppStrings.helpTourDetailIos(lang), symbol: "hand.point.up.left.fill",
                    fill: ZtColors.accent, action: onTour)
            HelpRow(title: AppStrings.queueHelpTitle(lang), detail: AppStrings.helpQueueDetailIos(lang), symbol: "magnifyingglass",
                    fill: Color(argb: 0x26FFFFFF), action: onQueueHelp)
        }
        .id("about-help")
    }

    private var identity: some View {
        VStack(spacing: 0) {
            // the app logo (owner, 2026-11-16; scripts/build_app_icons.py makes it from public/logo.png)
            Image("AppLogo")
                .resizable()
                .scaledToFit()
                .frame(width: 72, height: 72)
                .accessibilityHidden(true)
            Spacer().frame(height: 12)
            Text(verbatim: AppStrings.aboutTitle(lang)).ztText(ZtType.heading.weight(.bold)).foregroundStyle(Color.white)
                .accessibilityAddTraits(.isHeader)
            Spacer().frame(height: 4)
            Text(verbatim: AppStrings.aboutSubtitle(lang)).ztText(ZtType.caption).foregroundStyle(ZtColors.textSecondary)
                .multilineTextAlignment(.center)
                .padding(.horizontal, 12)
            Spacer().frame(height: 10)
            HStack(spacing: 8) {
                Text(verbatim: version).ztText(ZtType.captionMono.weight(.regular)).foregroundStyle(Color.white)
                    .padding(.horizontal, 10).padding(.vertical, 4)
                    .background { RoundedRectangle(cornerRadius: 12).fill(Color(argb: 0x1AFFFFFF)) }
                Text(verbatim: "SwiftUI").ztText(ZtType.caption.weight(.bold)).foregroundStyle(ZtColors.accent)
                    .padding(.horizontal, 10).padding(.vertical, 4)
                    .background { RoundedRectangle(cornerRadius: 12).fill(Color(argb: 0x33FF5E3A)) }
            }
        }
        .frame(maxWidth: .infinity)
        .padding(20)
        .ztGlassSurface()
    }

    private var description: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(verbatim: AppStrings.aboutDescTitle(lang)).ztText(ZtType.overline).foregroundStyle(ZtColors.textSecondary)
            Text(verbatim: AppStrings.aboutDescText(lang)).ztText(ZtType.caption).foregroundStyle(Color(argb: 0xFFE2E8F0))
            Text(verbatim: AppStrings.aboutDesktopNoticeIos(lang)).ztText(ZtType.caption).foregroundStyle(ZtColors.textSecondary)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(12)
                .background { RoundedRectangle(cornerRadius: ZtRadius.row).fill(ZtColors.innerRow) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(18)
        .ztGlassSurface()
    }

    private var disclaimer: some View {
        HStack(spacing: 12) {
            RoundedRectangle(cornerRadius: 10).fill(ZtChipTone.amber.fill).frame(width: 36, height: 36)
                .overlay { Image(systemName: "checkmark.shield.fill").font(.system(size: 16)).foregroundStyle(ZtChipTone.amber.text) }
                .accessibilityHidden(true)
            Text(verbatim: AppStrings.disclaimerText(lang)).ztText(ZtType.caption).foregroundStyle(ZtColors.textSecondary)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(18)
        .ztGlassSurface()
    }

    private func block<C: View>(title: String, @ViewBuilder _ content: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(verbatim: title).ztText(ZtType.overline).foregroundStyle(ZtColors.textSecondary)
            content()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(18)
        .ztGlassSurface()
    }

    private func tile<C: View>(_ fill: Color, @ViewBuilder _ content: () -> C) -> some View {
        RoundedRectangle(cornerRadius: 10).fill(fill).frame(width: 36, height: 36)
            .overlay { content().font(.system(size: 16, weight: .semibold)) }
    }
}

/// One tappable link: icon tile, title, the address in mono, and the external-link mark. Opens Safari.
private struct LinkRow<Icon: View>: View {
    let title: String
    let detail: String
    let url: String
    let lang: String
    @ViewBuilder let icon: () -> Icon

    var body: some View {
        Button { openExternal(url) } label: {
            HStack(spacing: 10) {
                icon()
                VStack(alignment: .leading, spacing: 0) {
                    Text(verbatim: title).ztText(ZtType.label.weight(.bold)).foregroundStyle(Color.white)
                    Text(verbatim: detail).ztText(ZtType.captionMono.weight(.regular)).foregroundStyle(ZtColors.textTertiary).lineLimit(2)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                Image(systemName: "arrow.up.right.square").font(.system(size: 15)).foregroundStyle(ZtColors.textTertiary)
            }
            .padding(12)
            .background { RoundedRectangle(cornerRadius: ZtRadius.row).fill(ZtColors.innerRow) }
            .contentShape(Rectangle())
        }
        .buttonStyle(ZtPressStyle())
        .accessibilityHint(Text(verbatim: AppStrings.externalLinkIos(lang)))
    }
}

/// One Help action: icon tile, title, a line of detail and a chevron. Stays inside the app.
private struct HelpRow: View {
    let title: String
    let detail: String
    let symbol: String
    let fill: Color
    var symbolColor: Color = .white
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 10) {
                RoundedRectangle(cornerRadius: 10).fill(fill).frame(width: 36, height: 36)
                    .overlay { Image(systemName: symbol).font(.system(size: 16, weight: .semibold)).foregroundStyle(symbolColor) }
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 0) {
                    Text(verbatim: title).ztText(ZtType.label.weight(.bold)).foregroundStyle(Color.white)
                    Text(verbatim: detail).ztText(ZtType.caption).foregroundStyle(ZtColors.textTertiary).lineLimit(2)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                Image(systemName: "chevron.right").font(.system(size: 14, weight: .semibold)).foregroundStyle(ZtColors.textTertiary)
                    .accessibilityHidden(true)
            }
            .padding(12)
            .frame(minHeight: ZtMinTouch)
            .background { RoundedRectangle(cornerRadius: ZtRadius.row).fill(ZtColors.innerRow) }
            .contentShape(Rectangle())
        }
        .buttonStyle(ZtPressStyle())
    }
}
