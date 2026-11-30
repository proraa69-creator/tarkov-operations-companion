/**
 * Server account for the phone app (Capacitor) and the browser preview — the same contract as the desktop
 * gateway in electron/serviceGateway.ts, but over `fetch` from the renderer, because there is no main process.
 *
 * - The server is https://raidos.app (VITE_TARKOV_API_URL at build time); a QR sign-in from the desktop app brings its
 *   own server (mobile/DeepLinkLogin.tsx). Settings has no «Адрес сервера» since 13.10.2026. A phone cannot reach
 *   127.0.0.1 of the PC: a development server is the PC's LAN address, e.g. http://192.168.1.20:8787. Plain HTTP is
 *   accepted only for localhost and private LAN addresses; anything public must be HTTPS.
 * - The session token is kept in the app's private WebView storage (never logged, never put in a URL).
 * - Only the whitelisted paths below can be requested.
 */
import type { EntitlementView, PendingSecondFactor, ServerAccountStatus, ServerLoginResult, ServerRegistrationResult } from '../electron.d'
import { webAcceptIssued, webClearEntitlement, webDeviceId, webDeviceName, webEntitlementDue, webEntitlementFor, webForgetKey, webPinKey, webRefuseEntitlement } from './webEntitlement'
import { restartingStatus, retriesWhileRestarting, retryWhileRestarting } from '../shared/sendRetry'
import { isPaidContentPath } from '../shared/paidContent'

/** The owner's permanent address (site + API under /v1), unless the build sets VITE_TARKOV_API_URL. */
export const DEFAULT_API_URL = (import.meta.env.VITE_TARKOV_API_URL as string | undefined)?.trim() || 'https://raidos.app'
export const API_URL_STORAGE_KEY = 'tarkov-mobile-api-url-v1'
const SESSION_STORAGE_KEY = 'tarkov-mobile-session-v1'
const TOKEN = /^[A-Za-z0-9_-]{20,200}$/
const MODE = '(?:pvp|pve|seasonal)'

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE'
const ROUTES: Array<{ methods: Method[]; path: RegExp }> = [
  { methods: ['GET'], path: /^\/health$/ },
  { methods: ['GET'], path: new RegExp(`^/v1/catalog/${MODE}(?:\\?lang=(?:ru|en))?$`) },
  // Paid game data through the server only (server/src/routes/data.ts, docs/subscription-protection.md).
  { methods: ['POST'], path: /^\/v1\/data\/graphql$/ },
  { methods: ['GET'], path: /^\/v1\/data\/json\/(?:regular|pve|pvp-season)\/[a-z]{2,20}(?:_[a-z]{2})?$/ },
  { methods: ['GET'], path: /^\/v1\/data\/prices\/(?:pvp|pve|seasonal)$/ },
  // The statistics of «Торговля» (src/data/tradingApi.ts; electron/serviceGateway.ts had it, the phone did not — a player's
  // phone showed «Не удалось получить статистику» in every mode, 11.11.2026).
  { methods: ['GET'], path: /^\/v1\/data\/trading\/(?:pvp|pve|seasonal)$/ },
  { methods: ['GET'], path: /^\/v1\/data\/price-history\/(?:pvp|pve|seasonal)\/[a-z0-9]{16,48}(?:\?days=\d+)?$/ },
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/devices$/ },
  // «Сборки игроков» (server/src/routes/buildCatalog.ts): published weapon builds and their likes, signed-in accounts only.
  { methods: ['GET'], path: /^\/v1\/builds\?mode=(?:pvp|pve|seasonal)(?:&weapon=[a-f0-9]{24})?(?:&sort=(?:top|new))?(?:&offset=\d{1,6})?$/ },
  { methods: ['POST'], path: /^\/v1\/builds$/ },
  { methods: ['POST'], path: /^\/v1\/builds\/[a-f0-9]{24}\/(?:like|remove)$/ },
  // «Удалить аккаунт» in the iPhone app (src/account/IosAccount.tsx): the current password confirms it.
  { methods: ['POST'], path: /^\/v1\/accounts\/me\/delete(?:\/cancel)?$/ },
  // Plans and prices for the paywall (public, server/src/routes/payments.ts).
  { methods: ['GET'], path: /^\/v1\/payments\/plans$/ },
  { methods: ['POST'], path: /^\/v1\/players\/resolve$/ },
  { methods: ['GET'], path: new RegExp(`^/v1/players/${MODE}/\\d{1,12}$`) },
  { methods: ['GET'], path: new RegExp(`^/v1/me/progress/${MODE}$`) },
  // «Престиж +» / a nickname change on the phone: the whole mode starts again (src/state/modeReset.ts).
  { methods: ['POST'], path: new RegExp(`^/v1/me/progress/${MODE}/reset$`) },
  // Story chapters and «Ручная отметка» of the mode (server/src/routes/me.ts; src/sync/serverSync.ts syncStory / syncManualMarks).
  { methods: ['GET', 'POST'], path: new RegExp(`^/v1/me/(?:story/${MODE}|progress/${MODE}/manual|deferred-quests/${MODE})$`) },
  { methods: ['GET', 'PUT'], path: new RegExp(`^/v1/me/collector/${MODE}$`) },
  { methods: ['GET', 'PUT'], path: new RegExp(`^/v1/me/hideout/${MODE}$`) },
  // Pieces put aside for the quests and the last stash scan (server/src/routes/me.ts /items).
  { methods: ['GET', 'PUT'], path: new RegExp(`^/v1/me/items/${MODE}/(?:quests|stash)$`) },
  { methods: ['GET', 'PUT'], path: new RegExp(`^/v1/me/quest-mirror/${MODE}$`) },
  { methods: ['GET'], path: /^\/v1\/me\/game-mode$/ },
  { methods: ['GET'], path: /^\/v1\/me\/levels$/ },
  { methods: ['GET'], path: new RegExp(`^/v1/me/position/${MODE}$`) },
  // «Моментально в телефоне» (server/src/routes/live.ts): the PC's position and recognised item, pushed through a wait.
  { methods: ['GET'], path: new RegExp(`^/v1/live/${MODE}(?:\\?since=\\d{1,16})?$`) },
  // «Пресеты экрана» (src/screen/MobileScreenPresets.tsx): the PC's presets and the phone's commands to it.
  { methods: ['GET'], path: /^\/v1\/live\/screen(?:\?since=\d{1,16})?$/ },
  { methods: ['POST'], path: /^\/v1\/live\/screen\/command$/ },
  // Objective progress and its history (server/src/routes/me.ts).
  { methods: ['GET'], path: new RegExp(`^/v1/me/objectives/${MODE}$`) },
  { methods: ['POST'], path: new RegExp(`^/v1/me/objectives/${MODE}/(?:sync|events/[A-Za-z0-9_-]{6,80}/undo)$`) },
  { methods: ['GET', 'PUT'], path: /^\/v1\/me\/settings$/ },
  { methods: ['GET'], path: /^\/v1\/me\/summary$/ },
  // Bosses placed on the maps by the owner (server/src/routes/mapBosses.ts).
  { methods: ['GET'], path: /^\/v1\/map-bosses$/ },
  // Quest map points corrected by the owner (server/src/routes/questPoints.ts).
  { methods: ['GET'], path: /^\/v1\/quest-points$/ },
  // The photos of the owner's points (base64 JSON, signed-in accounts only).
  { methods: ['GET'], path: /^\/v1\/me\/quest-point-photos\/[a-f0-9]{24}$/ },
  { methods: ['GET'], path: /^\/v1\/quest-texts$/ },
  // «Ивент-квесты» the owner keeps (server/src/routes/eventQuests.ts).
  { methods: ['GET'], path: /^\/v1\/event-quests$/ },
  // Quest requirements curated by the owner (server/src/routes/questRequirements.ts).
  { methods: ['GET'], path: /^\/v1\/quest-requirements$/ },
  // «Правки карты сразу у всех» (server/src/routes/mapUpdates.ts).
  { methods: ['GET'], path: /^\/v1\/map-updates(?:\?since=\d{1,16})?$/ },
  // The owner's notice over every app (server/src/routes/announcement.ts), waited for like the map updates.
  { methods: ['GET'], path: /^\/v1\/announcement(?:\?since=\d{1,16})?$/ },
  // «Блоки» of the owner's admin panel (server/src/routes/overviewDefaults.ts), also carried by the notice above.
  { methods: ['GET'], path: /^\/v1\/overview-defaults$/ },
  // «Обновление»: the owner's text of a release (server/src/routes/playerNews.ts).
  { methods: ['GET'], path: /^\/v1\/player-news$/ },
  { methods: ['GET', 'PUT'], path: /^\/v1\/accounts\/me\/admin\/player-news$/ },
  { methods: ['POST'], path: /^\/v1\/accounts\/me\/admin\/player-news\/reset$/ },
  // «BZB — автозачисление оплат» of the admin app's «Платежи» (server/src/routes/ownerAdmin.ts).
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/admin\/bezebee\/(?:status|events\?limit=\d{1,3})$/ },
  { methods: ['PUT'], path: /^\/v1\/accounts\/me\/admin\/bezebee\/credentials$/ },
  { methods: ['POST'], path: /^\/v1\/accounts\/me\/admin\/bezebee\/(?:mail\/check|payments|events\/\d{1,12}\/(?:attach|dismiss))$/ },
  // «Промокоды» (server/src/services/promoCodes.ts).
  { methods: ['GET'], path: /^\/v1\/promo-codes$/ },
  // Friend requests, squad invitations and squad mates' progress at once (server/src/services/socialSignals.ts).
  { methods: ['GET'], path: /^\/v1\/me\/social-events(?:\?since=\d{1,16}(?:&state=\d{1,16})?)?$/ },
  // The player's own lists on every device of the account (src/sync/playerState.ts, server/src/services/playerStateStore.ts).
  { methods: ['GET', 'POST'], path: /^\/v1\/me\/state(?:\?since=\d{1,16})?$/ },
  // «Онлайн сейчас» (src/sync/presence.ts): the phone app's heartbeat, with its device id (server/src/routes/presence.ts).
  { methods: ['POST'], path: /^\/v1\/me\/presence$/ },
  // «Кочевники» (server/src/routes/goons.ts): everybody reads; a signed-in account reports under his Tarkov nickname.
  { methods: ['GET'], path: new RegExp(`^/v1/goons/${MODE}$`) },
  { methods: ['POST'], path: new RegExp(`^/v1/goons/${MODE}/sightings$`) },
  { methods: ['GET'], path: /^\/v1\/accounts\/me$/ },
  // Owner mobile dashboard (server/src/routes/ownerAdmin.ts). The server returns 404 for non-owners.
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/admin\/overview$/ },
  // The PC app's admin sections in the admin app (owner, 01.12.2026: «добавь сюда функции из админ приложения с самой
  // программой»): «Баннер», «Функции», «Блоки», «Объявления», «Опросы» — the same routes as electron/serviceGateway.ts.
  { methods: ['GET', 'PUT'], path: /^\/v1\/accounts\/me\/admin\/(?:announcement|features|trial-features)$/ },
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/admin\/announcement\/history$/ },
  { methods: ['GET', 'POST'], path: /^\/v1\/accounts\/me\/admin\/notices(?:\?kind=(?:announcement|survey))?$/ },
  { methods: ['POST'], path: /^\/v1\/accounts\/me\/admin\/(?:notices\/images|notices\/\d{1,12}\/withdraw|surveys)$/ },
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/admin\/(?:notices\/\d{1,12}\/images\/\d|surveys\/\d{1,12}\/results)$/ },
  { methods: ['GET', 'PUT'], path: /^\/v1\/accounts\/me\/admin\/overview-defaults$/ },
  { methods: ['POST'], path: /^\/v1\/accounts\/me\/admin\/overview-defaults\/reset$/ },
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/admin\/online$/ },
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/admin\/online-stats\?days=\d{1,2}$/ },
  // «Телефоны» of «Сводка» (owner, 23.11.2026): phones signed in by system and who is in each app now.
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/admin\/phones$/ },
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/admin\/payments(?:\?[A-Za-z0-9_%=&+.-]*)?$/ },
  { methods: ['POST'], path: /^\/v1\/accounts\/me\/admin\/payments\/[a-f0-9]{24}\/(?:amount|refunded)$/ },
  // «Сводка» as on the site: the calendar, a day, the series, «Новые за …» (the owner's days, YYYY-MM-DD).
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/admin\/calendar\?month=\d{4}-\d{2}$/ },
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/admin\/day\?date=\d{4}-\d{2}-\d{2}$/ },
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/admin\/series\?period=(?:day|month|year)$/ },
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/admin\/stats\?from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}$/ },
  // «Стримеры» (routes/accounts.ts, ownerAdmin.ts, payouts.ts) and «Пригласи друга» (routes/invites.ts).
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/admin\/(?:streamers|streamer-settings|payouts|payouts\/attention)$/ },
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/admin\/streamer-stats\?code=[A-Za-z0-9_-]{3,24}&period=(?:day|month|year)$/ },
  { methods: ['POST'], path: /^\/v1\/accounts\/me\/admin\/(?:streamer-invites|payouts\/decide)$/ },
  { methods: ['PUT'], path: /^\/v1\/accounts\/me\/admin\/streamers\/[A-Za-z0-9_-]{3,24}\/(?:percent|link)$/ },
  { methods: ['POST'], path: /^\/v1\/accounts\/me\/admin\/streamers\/[A-Za-z0-9_-]{3,24}\/revoke$/ },
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/admin\/referrals(?:\?[A-Za-z0-9_%=&+.-]*)?$/ },
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/admin\/referrals\/[a-f0-9]{24}$/ },
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/admin\/update-history$/ },
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/admin\/users(?:\?[A-Za-z0-9_%=&+.-]*)?$/ },
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/admin\/users\/[a-f0-9]{24}$/ },
  // «Посмотреть профиль» from «Чаты» (owner, 24.11.2026; server/src/routes/ownerAdmin.ts).
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/admin\/users\/[a-f0-9]{24}\/profile$/ },
  { methods: ['POST'], path: /^\/v1\/accounts\/me\/admin\/users\/[a-f0-9]{24}\/grant$/ },
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/admin\/bug-reports(?:\?[A-Za-z0-9_%=&+.-]*)?$/ },
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/admin\/bug-reports\/table\?view=(?:active|working|closed)&limit=\d{1,3}$/ },
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/admin\/requests\/events(?:\?since=\d{1,16})?$/ },
  { methods: ['POST'], path: /^\/v1\/accounts\/me\/admin\/bug-reports\/\d{1,12}\/(?:work|plan|point)$/ },
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/admin\/bug-reports\/\d{1,12}$/ },
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/admin\/bug-reports\/\d{1,12}\/files\/\d{1,3}\/data$/ },
  { methods: ['POST'], path: /^\/v1\/accounts\/me\/admin\/bug-reports\/\d{1,12}\/status$/ },
  { methods: ['POST'], path: /^\/v1\/accounts\/me\/admin\/bug-reports\/\d{1,12}\/reward$/ },
  // «Отчёты» → «Аккаунты Таркова» (server/src/routes/eftCases.ts): the cases, their statuses and the owner's decision on a
  // dispute over a game account (the phone's tab asked for an address the list did not have).
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/admin\/eft-cases\?view=(?:active|working|closed)&limit=\d{1,3}$/ },
  { methods: ['POST'], path: /^\/v1\/accounts\/me\/admin\/eft-cases\/\d{1,12}\/status$/ },
  { methods: ['POST'], path: /^\/v1\/accounts\/me\/admin\/eft-disputes\/\d{1,12}\/(?:status|decision)$/ },
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/admin\/support\/threads(?:\?[A-Za-z0-9_%=&+.-]*)?$/ },
  { methods: ['GET', 'DELETE'], path: /^\/v1\/accounts\/me\/admin\/support\/threads\/[a-f0-9]{24}$/ },
  { methods: ['POST'], path: /^\/v1\/accounts\/me\/admin\/support\/threads\/[a-f0-9]{24}\/(?:messages|read)$/ },
  // The owner's reaction on a message of a conversation (owner, 07.11.2026).
  { methods: ['POST'], path: /^\/v1\/accounts\/me\/admin\/support\/threads\/[a-f0-9]{24}\/messages\/\d{1,12}\/reactions$/ },
  // «Редактировать»: new words for the owner's own message (owner, 15.11.2026).
  { methods: ['POST'], path: /^\/v1\/accounts\/me\/admin\/support\/threads\/[a-f0-9]{24}\/messages\/\d{1,12}\/edit$/ },
  // «Удалить сообщение»: any one message of a conversation, gone for both sides (owner, 26.11.2026).
  { methods: ['POST'], path: /^\/v1\/accounts\/me\/admin\/support\/threads\/[a-f0-9]{24}\/messages\/\d{1,12}\/delete$/ },
  // «Найти по почте» of «Чаты» (owner, 26.11.2026: «в чате нету функции найти пользователя по логину, ну по почте»): accounts by
  // part of the e-mail (server/src/routes/supportChat.ts, owner only, 20 at most).
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/admin\/support\/search\?q=[A-Za-z0-9%._~!*'()-]{2,800}$/ },
  // «Стикеры» of the iPhone admin (server/src/routes/stickers.ts; owner, 07.11.2026: «И там я буду делать паки стикеров»):
  // the packs, a new one, their order, a rename / «Добавить» / «Убрать», deleting one; a sticker's upload and order; deleting one.
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/admin\/stickers$/ },
  { methods: ['POST'], path: /^\/v1\/accounts\/me\/admin\/stickers\/packs(?:\/order)?$/ },
  { methods: ['PUT', 'DELETE'], path: /^\/v1\/accounts\/me\/admin\/stickers\/packs\/[a-f0-9]{24}$/ },
  { methods: ['POST'], path: /^\/v1\/accounts\/me\/admin\/stickers\/packs\/[a-f0-9]{24}\/(?:stickers|order)$/ },
  { methods: ['DELETE'], path: /^\/v1\/accounts\/me\/admin\/stickers\/[a-f0-9]{24}$/ },
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/admin\/support\/attachments\/[a-f0-9]{24}$/ },
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/admin\/requests\/events(?:\?since=\d{1,16})?$/ },
  { methods: ['PUT'], path: /^\/v1\/accounts\/me\/nicknames$/ },
  // «Объявления по регионам» and «Опросы» (server/src/routes/notices.ts, src/notices/noticeInbox.ts): this account's
  // popups, «Понятно», «Позже», the answers and the photos (base64 JSON).
  { methods: ['GET'], path: /^\/v1\/me\/notices$/ },
  { methods: ['POST'], path: /^\/v1\/me\/notices\/\d{1,12}\/(?:seen|close)$/ },
  { methods: ['GET'], path: /^\/v1\/me\/notices\/\d{1,12}\/images\/\d$/ },
  { methods: ['POST'], path: /^\/v1\/me\/surveys\/\d{1,12}\/(?:later|responses)$/ },
  // «Укажите страну» (src/account/CountryGate.tsx): the country of an account without one, once (server: 409 after).
  { methods: ['POST'], path: /^\/v1\/accounts\/me\/initial-country$/ },
  // «Кабинет стримера» on the phone too.
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/referral-stats\?period=(?:day|month|year)$/ },
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/referral-campaigns$/ },
  { methods: ['GET', 'POST'], path: /^\/v1\/accounts\/me\/payouts$/ },
  { methods: ['PUT'], path: /^\/v1\/accounts\/me\/payout-settings$/ },
  { methods: ['GET'], path: /^\/v1\/accounts\/me\/streamer-notifications$/ },
  { methods: ['POST'], path: /^\/v1\/accounts\/me\/streamer-notifications\/read$/ },
  // Approving a website QR sign-in from the phone (docs/mobile.md).
  { methods: ['POST'], path: /^\/v1\/accounts\/me\/qr-login\/(?:inspect|approve)$/ },
  // Phone number and SMS codes (server/src/routes/phone.ts); sign-in by code is webAccountPhoneSignIn.
  { methods: ['GET'], path: /^\/v1\/accounts\/auth-config$/ },
  { methods: ['POST'], path: /^\/v1\/accounts\/phone\/(?:login|reset)\/start$/ },
  { methods: ['POST'], path: /^\/v1\/accounts\/me\/phone\/(?:start|confirm|remove)$/ },
  // E-mail codes (server/src/routes/email.ts); sign-in by code is webAccountEmailSignIn.
  { methods: ['POST'], path: /^\/v1\/accounts\/email\/(?:login|reset)\/start$/ },
  { methods: ['POST'], path: /^\/v1\/accounts\/me\/email\/(?:start|confirm)$/ },
  // «Отряд» (server/src/routes/squads.ts): the server checks membership on every call.
  { methods: ['GET'], path: new RegExp(`^/v1/squads/mine/${MODE}$`) },
  { methods: ['POST'], path: /^\/v1\/squads(?:\/join)?$/ },
  { methods: ['GET'], path: new RegExp(`^/v1/squads/[a-f0-9]{32}/overview/${MODE}$`) },
  { methods: ['POST'], path: /^\/v1\/squads\/[a-f0-9]{32}\/(?:invites|leave|disband|kick|invite-friend)$/ },
  { methods: ['POST'], path: /^\/v1\/squads\/invitations\/[a-f0-9]{24}\/(?:accept|decline)$/ },
  // «Местоположение тиммейтов» and «Передача зарисовок» (server/src/routes/squadLive.ts): members only, in memory on the server.
  { methods: ['GET'], path: new RegExp(`^/v1/squad-live/[a-f0-9]{32}/${MODE}(?:\\?since=\\d{1,16})?$`) },
  { methods: ['POST'], path: new RegExp(`^/v1/squad-live/[a-f0-9]{32}/${MODE}/position$`) },
  { methods: ['PUT'], path: new RegExp(`^/v1/squad-live/[a-f0-9]{32}/${MODE}/sketch/[A-Za-z0-9_-]{1,40}$`) },
  // Friends (server/src/routes/friends.ts): the server checks the friendship on every call.
  { methods: ['GET'], path: /^\/v1\/friends$/ },
  { methods: ['POST'], path: /^\/v1\/friends\/(?:requests|code)$/ },
  { methods: ['POST'], path: /^\/v1\/friends\/requests\/[a-f0-9]{24}\/(?:accept|decline|cancel)$/ },
  { methods: ['POST'], path: /^\/v1\/friends\/[a-f0-9]{24}\/(?:remove|block|unblock)$/ },
  { methods: ['PUT'], path: /^\/v1\/friends\/[a-f0-9]{24}\/privacy$/ },
  // A friend's level and prestige per mode (the info button in «Друзья»).
  { methods: ['GET'], path: /^\/v1\/friends\/[a-f0-9]{24}\/info$/ },
  { methods: ['POST'], path: new RegExp(`^/v1/friends/progress/${MODE}$`) },
  { methods: ['GET'], path: new RegExp(`^/v1/friends/needs/${MODE}$`) },
  // Registration in the app: «Отправить код ещё раз» and the consent record. /register and /register/confirm return a
  // session: webAccountRegister / webAccountRegisterConfirm keep it, like the sign-in.
  { methods: ['POST'], path: /^\/v1\/accounts\/register\/resend$/ },
  // The owner's code step after the password (owner, 27.11.2026): «Отправить код ещё раз»; the code itself
  // (/login/confirm returns a session) is webAccountLoginConfirm / webAdminAccountLoginConfirm.
  { methods: ['POST'], path: /^\/v1\/accounts\/login\/resend$/ },
  { methods: ['POST'], path: /^\/v1\/accounts\/me\/consents$/ },
  // «Сообщить об ошибке» (server/src/routes/bugReports.ts): signed-in accounts only.
  { methods: ['POST'], path: /^\/v1\/bug-reports$/ },
  // «Чат с поддержкой» (server/src/routes/supportChat.ts): the player's conversation with the owner.
  { methods: ['GET', 'POST'], path: /^\/v1\/me\/support\/messages(?:\?after=\d{1,12})?$/ },
  { methods: ['POST'], path: /^\/v1\/me\/support\/read$/ },
  // The player's reaction on a message of their own conversation (owner, 07.11.2026).
  { methods: ['POST'], path: /^\/v1\/me\/support\/messages\/\d{1,12}\/reactions$/ },
  // A screenshot of the player's own conversation as base64 JSON (owner, 15.10.2026).
  { methods: ['GET'], path: /^\/v1\/me\/support\/attachments\/[a-f0-9]{24}$/ },
  // The owner's published sticker packs for the chat's picker (public; the pictures are <img> addresses, src/support/stickerCatalog.ts).
  { methods: ['GET'], path: /^\/v1\/stickers$/ },
]

interface StoredSession { token: string; email: string; kind: 'user' | 'streamer' }

/** Paid data routes: sent with the session and this device's id (server/src/routes/data.ts); the live relay too (routes/live.ts). */
const GATED = /^\/v1\/(?:data|catalog|players|live)\//
/** The live relay's wait (GET /v1/live/:mode?since=): answered within ~25 s. */
const LIVE_WAIT = /^\/v1\/(?:live\/[a-z]+(?:\/pc)?|squad-live\/[a-f0-9]{32}\/[a-z]+)\?since=/
/** «Онлайн сейчас»: the heartbeat goes with the device id, which tells the phone from the browser (server/src/routes/presence.ts). */
const PRESENCE_PATH = '/v1/me/presence'

function read(key: string) {
  try { return localStorage.getItem(key) } catch { return null }
}
function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch { /* storage unavailable */ }
}

const PRIVATE_HOST = /^(?:localhost|127(?:\.\d{1,3}){3}|10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}|[a-z0-9-]+\.local)$/i

/** A server in the home network (the owner's laptop server), not one somewhere on the internet. */
export function isHomeNetworkServer(raw: string) {
  try { return PRIVATE_HOST.test(new URL(raw).hostname) } catch { return false }
}

/** Normalizes a server address; throws a readable error for unusable ones. */
export function normalizeApiUrl(raw: string) {
  let value = raw.trim().replace(/\/+$/, '')
  if (!value) throw new Error('Введите адрес сервера')
  if (!/^[a-z]+:\/\//i.test(value)) value = `http://${value}`
  let url: URL
  try { url = new URL(value) } catch { throw new Error('Некорректный адрес сервера') }
  if (url.username || url.password || url.search || url.hash) throw new Error('Некорректный адрес сервера')
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && PRIVATE_HOST.test(url.hostname))) {
    throw new Error('HTTP разрешён только для адресов домашней сети; для остальных нужен HTTPS')
  }
  return `${url.protocol}//${url.host}${url.pathname.replace(/\/+$/, '')}`
}

export function apiBaseUrl() {
  const saved = read(API_URL_STORAGE_KEY)
  if (saved) {
    try { return normalizeApiUrl(saved) } catch { /* fall back to the default */ }
  }
  return DEFAULT_API_URL
}

export function setApiBaseUrl(raw: string) {
  const url = normalizeApiUrl(raw)
  write(API_URL_STORAGE_KEY, url === DEFAULT_API_URL ? null : url)
  return url
}

function loadSession(): StoredSession | null {
  try {
    const parsed = JSON.parse(read(SESSION_STORAGE_KEY) ?? 'null') as Partial<StoredSession> | null
    if (!parsed || typeof parsed.token !== 'string' || !TOKEN.test(parsed.token) || typeof parsed.email !== 'string') return null
    return { token: parsed.token, email: parsed.email, kind: parsed.kind === 'streamer' ? 'streamer' : 'user' }
  } catch {
    return null
  }
}
const saveSession = (session: StoredSession | null) => {
  // A new session asks for the entitlement at once; signing out drops it (and the server key pinned on first use).
  if (session?.token !== loadSession()?.token) entitlementDue = true
  if (!session) { webClearEntitlement(); webForgetKey(apiBaseUrl()) }
  write(SESSION_STORAGE_KEY, session ? JSON.stringify(session) : null)
}
let entitlementDue = false

class UnavailableError extends Error {
  /** `notTaken`: the server never got the request (no connection, or a proxy's 502–504 in front of a stopped server). */
  constructor(readonly notTaken = false) { super('Сервер недоступен') }
}

/** No answer, or a proxy's 502–504 in front of a stopped server: worth asking once more (src/admin/adminApi.ts). */
export function isServerUnavailable(error: unknown) {
  return error instanceof UnavailableError || [502, 503, 504].includes(Number((error as { status?: unknown } | null)?.status))
}

const answerListeners = new Set<() => void>()
/**
 * Called whenever the server answers (below 500): the owner app shows «Сервер подключён» while its requests go through,
 * even when one status check did not (src/admin/AdminStandaloneApp.tsx).
 */
export function onServerAnswer(listener: () => void) {
  answerListeners.add(listener)
  return () => { answerListeners.delete(listener) }
}

/** How long a request waits: the owner app's reads 8 s, then adminApi asks once more on a new connection. */
function requestTimeout(method: Method, path: string, gated: boolean) {
  if (LIVE_WAIT.test(path)) return 45_000
  if (gated) return 60_000
  if (path === '/v1/bug-reports' || (method === 'POST' && path === '/v1/me/support/messages')) return 180_000
  // A notice's photo goes whole, as in the PC app (electron/serviceGateway.ts).
  if (path === '/v1/accounts/me/admin/notices/images') return 60_000
  // A sticker (≤ 512 KB) from the owner's phone network.
  if (method === 'POST' && /^\/v1\/accounts\/me\/admin\/stickers\/packs\/[a-f0-9]{24}\/stickers$/.test(path)) return 60_000
  if (path.startsWith('/v1/map-updates') || path.startsWith('/v1/announcement') || path.startsWith('/v1/me/social-events') || path.startsWith('/v1/accounts/me/admin/requests/events')) return 45_000
  if (method === 'GET' && path.startsWith('/v1/accounts/me/admin/')) return 8_000
  return 15_000
}

async function send(method: Method, path: string, options: { body?: unknown; token?: string | null; timeoutMs?: number; device?: string } = {}) {
  let response: Response
  try {
    response = await fetch(`${apiBaseUrl()}${path}`, {
      method,
      signal: AbortSignal.timeout(options.timeoutMs ?? 15_000),
      headers: { accept: 'application/json', ...(options.body === undefined ? {} : { 'content-type': 'application/json' }), ...(options.token ? { authorization: `Bearer ${options.token}` } : {}), ...(options.device ? { 'x-raid-device': options.device } : {}) },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: 'no-store',
    })
  } catch (error) {
    // a timed-out request may have reached the server; anything else never left this device
    throw new UnavailableError(!(error instanceof Error && error.name === 'TimeoutError'))
  }
  if (response.status < 500) for (const listener of answerListeners) listener()
  const result = response.status === 204 ? null : await response.json().catch(() => null) as { error?: string } | null
  return { response, result }
}

/** Same shape as the desktop `serviceRequest`: null for `/v1/me/*` while signed out. */
export async function webServiceRequest(method: Method, path: string, body?: unknown): Promise<unknown | null> {
  const route = ROUTES.find((entry) => entry.path.test(path))
  if (!route || !route.methods.includes(method)) throw new Error('Неизвестный запрос сервиса')
  const session = loadSession()
  const personal = path.startsWith('/v1/me/') || /^\/v1\/(?:squads|squad-live|friends|bug-reports|builds)(?:[/?]|$)/.test(path) || /^\/v1\/accounts\/me(?:[/?]|$)/.test(path)
    || /^\/v1\/goons\/[a-z]+\/sightings$/.test(path)
  const gated = GATED.test(path)
  // Our own content and the account's synced data: the same server check as `gated`, with the session and this phone's id
  // (src/shared/paidContent.ts).
  const paidContent = isPaidContentPath(path)
  // The owner's notice is in the language of the account's country (owner, 14.10.2026, server/src/routes/announcement.ts):
  // it goes with the session too. Public all the same: an expired session gets the notice as without one.
  const notice = /^\/v1\/announcement(?:\?|$)/.test(path)
  if (personal && !session) return null
  if ((gated || paidContent) && !session) throw new Error('Требуется вход в аккаунт')
  // A support message, bug report or idea is sent again while the server restarts (src/shared/sendRetry.ts).
  const retried = retriesWhileRestarting(method, path)
  const request = async () => {
    const answer = await send(method, path, { body, token: personal || gated || paidContent || notice ? session?.token : null, timeoutMs: requestTimeout(method, path, gated), ...(gated || paidContent || path === PRESENCE_PATH ? { device: webDeviceId() } : {}) })
    if (retried && restartingStatus(answer.response.status) && !answer.result) throw new UnavailableError(true)
    return answer
  }
  const { response, result } = retried
    ? await retryWhileRestarting(request, (error) => error instanceof UnavailableError && error.notTaken)
    : await request()
  if (response.status === 401 && (personal || gated || paidContent)) {
    saveSession(null)
    throw new Error('Сессия истекла. Войдите в аккаунт сервера снова.')
  }
  const code = (result as { code?: unknown } | null)?.code
  if (gated && response.status === 402) webRefuseEntitlement('subscription', result?.error)
  if (gated && response.status === 403 && (code === 'device_revoked' || code === 'device_inactive')) webRefuseEntitlement(code === 'device_revoked' ? 'device-revoked' : 'device-inactive', result?.error)
  // Refused there: nothing on this phone is cleared — the request fails like an offline one, and the next status asks for
  // the entitlement at once (the paywall, or this phone's device registered for the session again).
  if (paidContent && (response.status === 402 || response.status === 403)) entitlementDue = true
  // The server's code and the status go with the message (the admin app tells region_mismatch apart, and hides
  // «Пригласи друга» while an older server answers 404, src/admin/AdminMobilePage.tsx).
  if (!response.ok) throw Object.assign(new Error(result?.error ?? `Сервис недоступен: ${response.status}`), { status: response.status }, typeof code === 'string' ? { code } : {})
  return result
}

/** Signed entitlement of this device (sync/webEntitlement.ts): renewed every few hours, offline the stored one. */
async function webEntitlement(session: StoredSession | null, online: boolean): Promise<EntitlementView> {
  if (!session) return { valid: false, reason: 'signed-out' }
  const server = apiBaseUrl()
  const force = entitlementDue
  entitlementDue = false
  if (!online || (!force && !webEntitlementDue(server))) return webEntitlementFor(server)
  try {
    const key = await send('GET', '/v1/entitlement/public-key', { timeoutMs: 8000 })
    if (!webPinKey(server, (key.result as { publicKey?: unknown } | null)?.publicKey)) return { valid: false, reason: 'key-mismatch' }
    const { response, result } = await send('POST', '/v1/entitlement', { token: session.token, timeoutMs: 10_000, body: { deviceId: webDeviceId(), deviceName: webDeviceName() } })
    if (response.status === 402) { webRefuseEntitlement('subscription', (result as { error?: string } | null)?.error); return webEntitlementFor(server) }
    if (response.ok) return webAcceptIssued(server, result)
  } catch { /* offline: the stored token */ }
  return webEntitlementFor(server)
}

/** `patient`: the owner's admin app on a phone network — longer waits for the server (owner, 30.10.2026: «пишет нет связи с сервером»). */
async function accountStatus(checkEntitlement: boolean, patient = false): Promise<ServerAccountStatus> {
  let session = loadSession()
  const serverUrl = apiBaseUrl()
  let online: boolean
  let details: Pick<ServerAccountStatus, 'nicknames' | 'subscription' | 'phone' | 'emailVerified' | 'createdAt' | 'owner'> = {}
  try {
    // The owner app with a kept session asks for the account at once: its answer tells that the server is there — one
    // trip from Bangkok instead of two (owner, 03.11.2026: «иногда пишет, что связи нет»).
    online = patient && session ? true : (await send('GET', '/health', { timeoutMs: patient ? 12_000 : 4000 })).response.ok
    if (online && session) {
      const me = await send('GET', '/v1/accounts/me', { token: session.token, timeoutMs: patient ? 10_000 : 5000 })
      if (patient && me.response.status >= 500) online = false
      if (me.response.status === 401) { saveSession(null); session = null }
      else if (me.response.ok && typeof (me.result as { email?: unknown } | null)?.email === 'string') {
        const view = me.result as { email: string; kind?: string; owner?: unknown; storeReview?: unknown; nicknames?: unknown; subscription?: unknown; phone?: unknown; emailVerifiedAt?: unknown; createdAt?: unknown; deletionAt?: unknown }
        const next: StoredSession = { token: session.token, email: view.email, kind: view.kind === 'streamer' ? 'streamer' : 'user' }
        if (next.email !== session.email || next.kind !== session.kind) { saveSession(next); session = next }
        details = accountDetails(view)
      }
    }
  } catch { online = false }
  const entitlement = checkEntitlement ? await webEntitlement(session, online) : undefined
  return { signedIn: Boolean(session), ...(session ? { email: session.email, kind: session.kind, ...details } : {}), online, serverUrl, persistent: true, ...(entitlement ? { entitlement } : {}) }
}

export function webAccountStatus(): Promise<ServerAccountStatus> {
  return accountStatus(true)
}

/** Owner-only admin app: verifies the server session and owner flag, never requests a paid entitlement. */
export function webAdminAccountStatus(): Promise<ServerAccountStatus> {
  return accountStatus(false, true)
}

/** The e-mail of the session kept on this device (no server call), null without one: the admin app opens at once with it. */
export function webStoredSessionEmail(): string | null {
  return loadSession()?.email ?? null
}

/** Nicknames and subscription from GET /v1/accounts/me, shape-checked (same as electron/serviceGateway.ts). */
function accountDetails(view: { owner?: unknown; storeReview?: unknown; nicknames?: unknown; subscription?: unknown; phone?: unknown; emailVerifiedAt?: unknown; createdAt?: unknown; deletionAt?: unknown }): Pick<ServerAccountStatus, 'nicknames' | 'subscription' | 'phone' | 'emailVerified' | 'createdAt' | 'owner' | 'deletionAt' | 'storeReview'> {
  const nicknames: NonNullable<ServerAccountStatus['nicknames']> = {}
  const raw = view.nicknames && typeof view.nicknames === 'object' ? view.nicknames as Record<string, unknown> : {}
  for (const mode of ['pvp', 'pve', 'seasonal'] as const) {
    const value = raw[mode]
    if (typeof value === 'string' && /^[a-zA-Z0-9_-]{3,15}$/.test(value)) nicknames[mode] = value
  }
  const sub = view.subscription && typeof view.subscription === 'object' ? view.subscription as Record<string, unknown> : {}
  type Status = NonNullable<ServerAccountStatus['subscription']>['status']
  // Streamers use the service free of charge for good: { status: 'active', lifetime: true } on the server.
  const status: Status = sub.lifetime === true ? 'lifetime' : ['active', 'trial', 'inactive'].includes(String(sub.status)) ? sub.status as Status : 'inactive'
  const date = (value: unknown) => (typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : undefined)
  const paidUntil = date(sub.paidUntil)
  const trialEndsAt = date(sub.trialEndsAt)
  // The free period waiting for the first sign-in in an app: its length in days.
  const pending = typeof sub.trialPendingDays === 'number' && Number.isFinite(sub.trialPendingDays) && sub.trialPendingDays > 0 ? sub.trialPendingDays : undefined
  // The free days waiting for the first raid (server: AccountStore.firstRaid): their length in days.
  const raid = typeof sub.trialRaidDays === 'number' && Number.isFinite(sub.trialRaidDays) && sub.trialRaidDays > 0 ? sub.trialRaidDays : undefined
  // The verified phone number comes masked from the server (+7 ••• •••-45-67).
  const masked = view.phone && typeof view.phone === 'object' ? (view.phone as { masked?: unknown }).masked : undefined
  const phone = typeof masked === 'string' && /^[+\d •-]{5,32}$/.test(masked) ? masked : undefined
  const createdAt = date(view.createdAt)
  const deletionAt = date(view.deletionAt)
  return {
    ...(view.owner === true ? { owner: true as const } : {}),
    // The Apple reviewer's test account: no payment mentions (platform.ts hidesPayments).
    ...(view.storeReview === true ? { storeReview: true as const } : {}),
    ...(deletionAt ? { deletionAt } : {}),
    nicknames,
    subscription: { status, ...(paidUntil ? { paidUntil } : {}), ...(trialEndsAt ? { trialEndsAt } : {}), ...(pending ? { trialPendingDays: pending } : {}), ...(raid ? { trialRaidDays: raid } : {}) },
    ...(phone ? { phone } : {}), emailVerified: date(view.emailVerifiedAt) !== undefined, ...(createdAt ? { createdAt } : {}),
  }
}

async function accountLogin(rawEmail: string, rawPassword: string, status: () => Promise<ServerAccountStatus>): Promise<ServerLoginResult> {
  const email = rawEmail.trim().toLowerCase()
  const password = rawPassword
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Введите корректный e-mail')
  if (password.length < 8 || password.length > 128) throw new Error('Пароль: от 8 до 128 символов')
  const { response, result } = await send('POST', '/v1/accounts/login', { body: { email, password } })
  if (!response.ok) throw new Error((result as { error?: string } | null)?.error ?? `Не удалось войти: ${response.status}`)
  // The owner's account while the server sends e-mail codes (owner, 27.11.2026): the password was right, the code from the
  // e-mail follows (webAccountLoginConfirm); nothing is saved yet.
  if (response.status === 202 && (result as { secondFactor?: unknown } | null)?.secondFactor === true) {
    const secondFactor = pendingCode(result, 'Мы отправили код на почту. Введите его, чтобы войти.')
    return { ...(await status()), secondFactor }
  }
  const answer = result as { token?: unknown; account?: { email?: unknown; kind?: unknown } } | null
  if (typeof answer?.token !== 'string' || !TOKEN.test(answer.token)) throw new Error('Сервер вернул неожиданный ответ')
  saveSession({ token: answer.token, email: typeof answer.account?.email === 'string' ? answer.account.email : email, kind: answer.account?.kind === 'streamer' ? 'streamer' : 'user' })
  return status()
}

export function webAccountLogin(rawEmail: string, rawPassword: string): Promise<ServerLoginResult> {
  return accountLogin(rawEmail, rawPassword, webAccountStatus)
}

/** Direct owner login for the standalone admin app, without a subscription/entitlement request. */
export function webAdminAccountLogin(rawEmail: string, rawPassword: string): Promise<ServerLoginResult> {
  return accountLogin(rawEmail, rawPassword, webAdminAccountStatus)
}

/** The code from the e-mail after the owner's password (POST /v1/accounts/login/confirm): the session is kept here. */
async function loginConfirm(challengeId: string, rawCode: string, status: () => Promise<ServerAccountStatus>): Promise<ServerAccountStatus> {
  const code = rawCode.replace(/[\s-]/g, '')
  if (!CHALLENGE_ID.test(challengeId)) throw new Error('Запросите код ещё раз')
  if (!/^\d{6}$/.test(code)) throw new Error('Код из письма — 6 цифр')
  const { response, result } = await send('POST', '/v1/accounts/login/confirm', { body: { challengeId, code } })
  if (!response.ok) throw new Error((result as { error?: string } | null)?.error ?? `Не удалось войти: ${response.status}`)
  keepSession(result)
  return status()
}

export function webAccountLoginConfirm(challengeId: string, rawCode: string): Promise<ServerAccountStatus> {
  return loginConfirm(challengeId, rawCode, webAccountStatus)
}

/** The same for the standalone admin app (no entitlement request). */
export function webAdminAccountLoginConfirm(challengeId: string, rawCode: string): Promise<ServerAccountStatus> {
  return loginConfirm(challengeId, rawCode, webAdminAccountStatus)
}

/**
 * QR sign-in on the phone: the one-time code from «Войти в мобильную версию» on the desktop (two minutes, works once)
 * is exchanged for a session of the same account. The server address must already be set (setApiBaseUrl).
 */
export async function webAccountRedeemLoginCode(code: string): Promise<ServerAccountStatus> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(code)) throw new Error('Некорректный код входа')
  const { response, result } = await send('POST', '/v1/accounts/login-codes/redeem', { body: { code } })
  if (!response.ok) throw new Error((result as { error?: string } | null)?.error ?? `Не удалось войти: ${response.status}`)
  const answer = result as { token?: unknown; account?: { email?: unknown; kind?: unknown } } | null
  if (typeof answer?.token !== 'string' || !TOKEN.test(answer.token) || typeof answer.account?.email !== 'string') throw new Error('Сервер вернул неожиданный ответ')
  saveSession({ token: answer.token, email: answer.account.email, kind: answer.account.kind === 'streamer' ? 'streamer' : 'user' })
  return webAccountStatus()
}

/**
 * «Войти через Google» on the phone (owner, 25.11.2026: «при регистрации с телефона добавь вход через Google»): the same
 * one-time request as the PC's (electron/serviceGateway.ts accountQrStart). The phone opens its page in the browser, where the
 * player signs in with Google and confirms the code shown on the phone; the phone polls until the server gives it a session.
 * The poll secret stays in this module: the screen sees only the code and the page's address.
 */
let qrRequest: { requestId: string; pollSecret: string; code: string; expiresAt: string } | null = null

export async function webAccountQrStart(): Promise<{ code: string; expiresAt: string; url: string }> {
  const { response, result } = await send('POST', '/v1/accounts/qr-login', { body: {} })
  const answer = result as { requestId?: unknown; pollSecret?: unknown; code?: unknown; expiresAt?: unknown; url?: unknown; error?: unknown } | null
  if (!response.ok) throw new Error(typeof answer?.error === 'string' ? answer.error : `Не удалось создать код: ${response.status}`)
  if (typeof answer?.requestId !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(answer.requestId)
    || typeof answer.pollSecret !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(answer.pollSecret)
    || typeof answer.code !== 'string' || !/^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(answer.code)
    || typeof answer.expiresAt !== 'string') throw new Error('Сервер вернул неожиданный ответ')
  qrRequest = { requestId: answer.requestId, pollSecret: answer.pollSecret, code: answer.code, expiresAt: answer.expiresAt }
  return { code: answer.code, expiresAt: answer.expiresAt, url: qrPageUrl(answer.code) }
}

/** The website page that approves the request (website pages/AppLoginPage.tsx); the code stays in the fragment. */
export function qrPageUrl(code: string) {
  return `${websiteOrigin()}/app-login#approve=${encodeURIComponent(code)}`
}
function websiteOrigin() {
  try { return new URL(apiBaseUrl()).origin.replace(/\/api$/, '') } catch { return 'https://raidos.app' }
}

/** One look at the request: `pending`, `expired`, or signed in (the session is saved like a password sign-in's). */
export async function webAccountQrPoll(): Promise<{ state: 'pending' | 'expired' } | { state: 'done'; status: ServerAccountStatus }> {
  const request = qrRequest
  if (!request) return { state: 'expired' }
  const { response, result } = await send('POST', '/v1/accounts/qr-login/poll', { body: { requestId: request.requestId, pollSecret: request.pollSecret } })
  if (response.status === 202) return { state: 'pending' }
  if (response.status === 410 || response.status === 404) { qrRequest = null; return { state: 'expired' } }
  if (!response.ok) throw new Error((result as { error?: string } | null)?.error ?? `Не удалось войти: ${response.status}`)
  qrRequest = null
  const { status } = await adoptSession(result)
  return { state: 'done', status }
}

/** Sign-in or password reset by phone after the SMS code (POST /v1/accounts/phone/login | /phone/reset). */
export function webAccountPhoneSignIn(kind: 'login' | 'reset', challengeId: string, rawCode: string, password?: string): Promise<ServerAccountStatus> {
  return codeSignIn('phone', kind, challengeId, rawCode, password)
}

/** The same after an e-mail code (POST /v1/accounts/email/login | /email/reset). */
export function webAccountEmailSignIn(kind: 'login' | 'reset', challengeId: string, rawCode: string, password?: string): Promise<ServerAccountStatus> {
  return codeSignIn('email', kind, challengeId, rawCode, password)
}

async function codeSignIn(channel: 'phone' | 'email', kind: 'login' | 'reset', challengeId: string, rawCode: string, password?: string): Promise<ServerAccountStatus> {
  const code = rawCode.replace(/[\s-]/g, '')
  if (!/^[A-Za-z0-9_-]{32}$/.test(challengeId)) throw new Error('Запросите код ещё раз')
  if (!/^\d{6}$/.test(code)) throw new Error(channel === 'phone' ? 'Код из SMS — 6 цифр' : 'Код из письма — 6 цифр')
  if (kind === 'reset' && (!password || password.length < 8 || password.length > 128)) throw new Error('Новый пароль: от 8 до 128 символов')
  const { response, result } = await send('POST', `/v1/accounts/${channel}/${kind === 'reset' ? 'reset' : 'login'}`, { body: kind === 'reset' ? { challengeId, code, password } : { challengeId, code } })
  if (!response.ok) throw new Error((result as { error?: string } | null)?.error ?? `Не удалось войти: ${response.status}`)
  const answer = result as { token?: unknown; account?: { email?: unknown; kind?: unknown } } | null
  if (typeof answer?.token !== 'string' || !TOKEN.test(answer.token) || typeof answer.account?.email !== 'string') throw new Error('Сервер вернул неожиданный ответ')
  saveSession({ token: answer.token, email: answer.account.email, kind: answer.account.kind === 'streamer' ? 'streamer' : 'user' })
  return webAccountStatus()
}

const CHALLENGE_ID = /^[A-Za-z0-9_-]{32}$/

/** A session answer ({ token, account }) of the server: stored on this device. */
function keepSession(result: unknown) {
  const answer = result as { token?: unknown; referralApplied?: unknown; account?: { email?: unknown; kind?: unknown } } | null
  if (typeof answer?.token !== 'string' || !TOKEN.test(answer.token) || typeof answer.account?.email !== 'string') throw new Error('Сервер вернул неожиданный ответ')
  saveSession({ token: answer.token, email: answer.account.email, kind: answer.account.kind === 'streamer' ? 'streamer' : 'user' })
  return { referralApplied: answer.referralApplied === true }
}

/** A session answer of the server: stored, then the status. */
async function adoptSession(result: unknown) {
  const { referralApplied } = keepSession(result)
  return { status: await webAccountStatus(), referralApplied }
}

/** A 202 of the server with a code on its way (a registration or the owner's sign-in), shape-checked. */
function pendingCode(result: unknown, fallback: string): PendingSecondFactor {
  const pending = result as { challengeId?: unknown; expiresAt?: unknown; resendSeconds?: unknown; message?: unknown } | null
  if (typeof pending?.challengeId !== 'string' || !CHALLENGE_ID.test(pending.challengeId) || typeof pending.expiresAt !== 'string') throw new Error('Сервер вернул неожиданный ответ')
  const resendSeconds = typeof pending.resendSeconds === 'number' && Number.isFinite(pending.resendSeconds) ? Math.max(0, Math.min(3600, Math.round(pending.resendSeconds))) : 60
  const message = typeof pending.message === 'string' && pending.message.length <= 300 ? pending.message : fallback
  return { challengeId: pending.challengeId, expiresAt: pending.expiresAt, resendSeconds, message }
}

/**
 * Registration on the phone (POST /v1/accounts/register), the same contract as electron/serviceGateway.ts
 * accountRegister: 202 → the code from the e-mail (webAccountRegisterConfirm), or 201 with a session right away.
 */
export async function webAccountRegister(rawEmail: string, password: string, rawReferral?: string, rawCountry?: string): Promise<ServerRegistrationResult> {
  const email = rawEmail.trim().toLowerCase()
  const referralCode = (rawReferral ?? '').trim()
  // The country of the form (owner, 13.10.2026); the server checks it against the list (src/shared/countries.ts).
  const country = (rawCountry ?? '').trim().toUpperCase()
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Введите корректный e-mail')
  if (password.length < 8 || password.length > 128) throw new Error('Пароль: от 8 до 128 символов')
  if (referralCode && !/^[a-zA-Z0-9_-]{3,24}$/.test(referralCode)) throw new Error('Код приглашения: 3–24 символа, латиница, цифры, «_» или «-».')
  if (country && !/^[A-Z]{2}$/.test(country)) throw new Error('Выберите страну из списка')
  const { response, result } = await send('POST', '/v1/accounts/register', { body: { email, password, ...(referralCode ? { referralCode } : {}), ...(country ? { country } : {}) } })
  if (response.status === 202) return { pending: pendingCode(result, 'Мы отправили код на e-mail. Введите его, чтобы завершить регистрацию.') }
  if (!response.ok) throw new Error((result as { error?: string } | null)?.error ?? `Не удалось зарегистрироваться: ${response.status}`)
  return adoptSession(result)
}

/** The code from the registration e-mail (POST /v1/accounts/register/confirm): the account appears, signed in. */
export async function webAccountRegisterConfirm(challengeId: string, rawCode: string): Promise<{ status: ServerAccountStatus; referralApplied: boolean }> {
  const code = rawCode.replace(/[\s-]/g, '')
  if (!CHALLENGE_ID.test(challengeId)) throw new Error('Запросите код ещё раз')
  if (!/^\d{6}$/.test(code)) throw new Error('Код из письма — 6 цифр')
  const { response, result } = await send('POST', '/v1/accounts/register/confirm', { body: { challengeId, code } })
  if (!response.ok) throw new Error((result as { error?: string } | null)?.error ?? `Не удалось подтвердить e-mail: ${response.status}`)
  return adoptSession(result)
}

async function accountLogout(status: () => Promise<ServerAccountStatus>): Promise<ServerAccountStatus> {
  const session = loadSession()
  saveSession(null)
  if (session) await send('POST', '/v1/accounts/logout', { token: session.token, timeoutMs: 5000 }).catch(() => undefined)
  return status()
}

export function webAccountLogout(): Promise<ServerAccountStatus> {
  return accountLogout(webAccountStatus)
}

export function webAdminAccountLogout(): Promise<ServerAccountStatus> {
  return accountLogout(webAdminAccountStatus)
}
