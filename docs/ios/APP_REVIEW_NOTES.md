# App Review notes: «Світло в Полтаві» for iPhone

Text for the **App Review Information → Notes** field in App Store Connect (milestone I5 of
`POLTAVA_IOS_PLAN.md`). Paste the English block below without changes. The field takes about 4000
characters, and the block is shorter. The Ukrainian summary is for the owner and is not pasted.

Rewritten on 2026-12-01 after the guideline 5.6 rejection of build 1.0.0 (37). The reply to that rejection
is in `APP_REVIEW_REPLY_5.6.md`.

## What changed for review

App Review rejected build 37 under guideline 5.6: "features that appear to have been intentionally hidden
during the review process". The power company's website does not answer outside Ukraine, so the reviewer
saw an empty app. The screenshots and the recording showed a full schedule. Since the first build after 37 (branch
`feat/ios-review-5.6`):

- The first launch shows a demo of the main screen in every country. It is labelled «ДЕМО» and uses
  made-up data. Help on the About page opens it again at any time.
- The step-by-step tips start only from Help. They no longer start by themselves, and they end at the alert
  switches.
- The app has no donation or charity links.
- The App Store build reads no launch arguments. The CI screenshot switches exist in Debug builds only.
- The App Store screenshots are plain captures of the app, without captions or frames.

Owner decision 3 (2026-11-19, "no demo in the app") is replaced by the owner's request of 2026-12-01.

## Before each submission

1. Make sure that the build you select is later than 37 and comes from `feat/ios-review-5.6` or a later commit.
2. Make sure that the screenshots come from the CI artifacts `ios-appstore-6.9` and `ios-appstore-6.5`
   of the same commit. Upload them as they are.
3. Check the facts marked ⟳ in the English block. They can change between versions.
4. If you have a new screen recording from Ukraine, attach it and replace ⟳RECORDING_LINK. If you
   have none, delete the sentence that contains ⟳RECORDING_LINK. The demo makes the recording optional.

## The screen recording (optional, owner)

The recording shows the live data that the reviewer cannot load. Make it on the iPhone in Ukraine
(Control Center → Screen Recording), on a day with outages, portrait, 1 to 3 minutes, no sound.

1. Show the main page with a real address: status, countdown, timeline, the list of today's outages.
2. Show Settings → «Мої адреси» → «?»: choose a settlement, a street and a house.
3. In the same search, scroll to «Пошук за підприємством» and choose a company.
4. Show Settings → «Тест сповіщення» and the notification that arrives.
5. Show the home screen with the widgets, and tap the refresh button of one widget.

Never show your own house number. Use a public building, for example вул. Соборності, 36.

## English (paste into App Store Connect)

```
WHAT THE APP DOES
"Світло в Полтаві" ("Power in Poltava") shows the public rolling-blackout schedule of the Poltava region of Ukraine (groups "1.1" to "6.2", by half-hour) and warns the user before an outage starts: countdown, 24-hour timeline, widgets, local notifications.

NOTHING IS HIDDEN
- On the first launch, in any country, the main page shows a DEMO. It is labelled "ДЕМО"/"DEMO" in the header and in a card at the top, and it uses made-up data: queue 3.1, an emergency outage at a made-up address, the countdown, today's and tomorrow's timeline, and "Repairs and damage nearby". The demo sends no notifications.
- You can open the demo again at any time: About (third button of the bottom bar) > Help > "Show the demo".
- The app has no hidden menus, no remote feature switches, no server of its own, and no code that checks the user's country, region or IP address. The App Store build ignores launch arguments.
- The screenshots are plain captures of this build.

WHY LIVE DATA MAY NOT LOAD DURING REVIEW
The power company's website (www.poe.pl.ua) refuses connections from outside Ukraine. ⟳ Our check from a US server times out on every build. After you choose a queue outside Ukraine, the app will most likely show "Сайт POE недоступний, інтернет є" ("POE site unreachable, your internet works"). In Ukraine the same build shows the real schedule, as in the demo. ⟳ A screen recording made in Ukraine is attached and also at: RECORDING_LINK

WHAT THIS APP ADDS
1. Emergency outages for one house. Schedule apps show only the queue table. This app also asks the power company about the saved house, shows an emergency outage with its start and estimated restore time, and notifies about it.
2. Search by workplace. The power company's schedule names hundreds of companies and institutions. The user finds the queue of a workplace by its name.
3. Repairs and damage on the user's street today.

HOW TO TEST (no account needed)
1. Open the app. The main page shows the demo. Tap "Завтра"/"Tomorrow", and tap a row of "Repairs and damage nearby" to see its streets and houses.
2. Tap "Виберіть чергу"/"Select queue". The address search opens.
3. Choose a settlement, a street and a house. Or scroll to "Search by workplace", type «завод» and choose a company. Tap the button to add the queue.
4. The main page shows the data for that address. Outside Ukraine it shows the "site unreachable" state.
5. Settings > "Тест сповіщення"/"Test notification" sends a notification at once. It works without the website.
6. Add "Світло в Полтаві" from the widget gallery (small, medium, large, "Графік"). Long-press a widget > "Edit Widget" to choose its address. The bell and the arrow on a widget work without opening the app.
7. About > Help also starts "Step-by-step tips" and the queue search.

DATA FILES
The address directory and the queue catalogue are inside the app. The app can download newer copies of these two public JSON files from the project's GitHub repository. They hold only names and queue numbers and cannot change screens or features.

NOT AN OFFICIAL APP
Free, open-source, not affiliated with JSC "Poltavaoblenergo", no company logo. The disclaimer is on the main page and in About. Source: https://github.com/IgorZaharov/PoltavaBlackoutPreWarning

BACKGROUND AND PRIVACY
Warnings are local notifications. Background App Refresh only fetches updates. No push server, account, analytics, ads or tracking. Addresses stay on the device; for a house status the app sends its settlement and street ids and house number directly to the power company's website. ⟳ Privacy policy: https://github.com/IgorZaharov/PoltavaBlackoutPreWarning/blob/main/PRIVACY_POLICY_IOS.md
No payments, no in-app purchases.

CONTACT
https://github.com/IgorZaharov/PoltavaBlackoutPreWarning/issues
```

## Українською (для власника, не вставляти)

- **Що робить:** показує публічний графік погодинних відключень Полтавщини й попереджає до початку відключення: таймер, шкала доби, віджети, локальні сповіщення.
- **Нічого не приховано:** перший запуск у будь-якій країні показує демо з вигаданими даними й позначкою «ДЕМО». Демо знову відкривається в «Про застосунок» → «Довідка». Немає прихованих меню, віддалених перемикачів чи перевірки країни. Збірка для App Store ігнорує аргументи запуску.
- **Чому живих даних може не бути:** сайт `www.poe.pl.ua` не відповідає на запити з-за кордону. Рецензент, найімовірніше, побачить «Сайт POE недоступний, інтернет є». Запис екрана з України бажаний, але не обов'язковий.
- **Чим кращий за інші:** аварійні відключення для конкретного будинку зі сповіщеннями, пошук черги за назвою підприємства, ремонти й пошкодження на вашій вулиці.
- **Файли даних:** довідник адрес і каталог черг є в застосунку, оновлення завантажуються з GitHub. Вони містять лише назви й номери черг.

## If Review asks questions or rejects

| Reason | Answer or change |
|---|---|
| 5.6 again | Point to the demo (first launch, and About > Help > «Показати демо») and to "NOTHING IS HIDDEN". Ask which feature the reviewer could not reach. Offer a call. If Review still refuses, appeal to the App Review Board (`APP_REVIEW_REPLY_5.6.md`, last section). |
| 2.1 (app looks empty, "could not load data") | Expected outside Ukraine after a queue is chosen. Point to the demo and to "WHY LIVE DATA MAY NOT LOAD". A relay server in Ukraine is not planned (cost, and the house number would pass through it). |
| 2.3.3 (screenshots) | The screenshots are plain captures of the demo and the search screens of this build. Make sure that the build and the screenshots come from the same commit. |
| 5.2.1 / 5.2.2 (the utility's name or content) | Point to the disclaimer and to the public data source. The app copies no text or logo from the site. If Review asks for permission from the company, ask the owner first. There is no such letter today. |
| 5.1.1 (privacy) | The policy names the website and that the house number goes to it (section 4). "Data Not Collected" stands: the developer receives nothing. |
| 4.2 (minimum functionality) | Name the native features: widgets with their own address, interactive widget buttons, local notifications at the exact minute, emergency outages per house, workplace search, background refresh. |
