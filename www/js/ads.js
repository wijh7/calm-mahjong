// HYBRID "Fair Ads" model (decision: Henry, 2026-11-13):
//   1. Rewarded  - only when the player taps a button. Max 5/day. Never greyed-out spam; hidden when capped.
//   2. Interstitial - ONLY on the "Next" tap of the win sheet (a natural pause), from level 8, every 3rd win, >=150 s apart, <=6/day,
//      never in the first session before level 8, never mid-board, never at app open, and only if ALREADY loaded (we never make anyone wait).
//   3. Banner - ONE small adaptive banner at the bottom of the menu screens only (Home, Journey, Shop, Garden), one ad unit per screen.
//      NEVER during play, over the board, in the win sheet, dialogs, Settings or a purchase confirmation. Never two at once.
//   Calm Pass removes all three completely.
// If a rewarded ad can't load in 3 s the reward is still granted, but capped per day (airplane-mode coin farming guard).
import { ymd } from './store.js';

export const AdPolicy = { REWARDED_PER_DAY: 5, INTER_PER_DAY: 6, INTER_EVERY: 3, INTER_FROM_LEVEL: 8, INTER_GAP_MS: 150000, FAIL_GRANTS_PER_DAY: 2, LOAD_TIMEOUT_MS: 3000, SHOW_WATCHDOG_MS: 90000 };
// Real AdMob units for Calm Mahjong (app ca-app-pub-6431461213602435~6151557830). NEVER tap real ads on your own device:
// register it as a test device in AdMob (Settings > Test devices) or use Google's test ids (ca-app-pub-3940256099942544/...) while developing.
const IDS = { rewarded: 'ca-app-pub-6431461213602435/3908858676', inter: 'ca-app-pub-6431461213602435/4158598126' };
export const BANNER_IDS = { home: 'ca-app-pub-6431461213602435/5959986144', journey: 'ca-app-pub-6431461213602435/4455332785', shop: 'ca-app-pub-6431461213602435/1816727004', garden: 'ca-app-pub-6431461213602435/2404205319' };
const BANNER_TIMING = { debounce: 700, gap: 10000 };   // no flicker while tapping through menus; never hammer the ad server
const plug = () => window.Capacitor?.Plugins?.AdMob;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const forced = new URLSearchParams(location.search).get('ads'); // ?ads=fail|ok  (QA only, web)

function roll(st) { const a = st.ads, d = ymd(); if (a.day !== d) { a.day = d; a.rewarded = 0; a.inter = 0; a.failGrants = 0; } return a; }

export const Ads = {
  ready: { rewarded: false, inter: false }, canRequest: false, simUI: null, onShow: null, onHide: null, bannerOn: false, timing: BANNER_TIMING, bannerScreen: null, bannerH: 0, onBannerSize: null, _want: null, _bt: 0, _bq: Promise.resolve(), _bLast: 0,
  async init(st) {
    const A = plug(); if (!A || st.pass) { this.canRequest = !st.pass; return; }
    try {
      // GDPR/UK/US-state consent via Google UMP. Must come BEFORE any ad request.
      const info = await A.requestConsentInfo({ tagForUnderAgeOfConsent: false });
      if (info.isConsentFormAvailable && info.status === 'REQUIRED') await A.showConsentForm();
      const after = await A.requestConsentInfo(); this.canRequest = !!after.canRequestAds;
      await A.initialize({ initializeForTesting: IDS.rewarded.includes('3940256099942544'), maxAdContentRating: 'PG' });
      this.listen(A); if (this.canRequest) { this.preload('rewarded'); this.preload('inter'); }
    } catch (e) { this.canRequest = false; } // an ad SDK problem must never touch gameplay
  },
  listen(A) {
    const on = (n, f) => A.addListener(n, f).catch(() => {});
    on('onRewardedVideoAdLoaded', () => { this.ready.rewarded = true; }); on('onRewardedVideoAdFailedToLoad', () => { this.ready.rewarded = false; setTimeout(() => this.preload('rewarded'), 45000); });
    on('bannerAdSizeChanged', e => { this._setH(this.bannerScreen ? e?.height : 0); });
    on('onInterstitialAdLoaded', () => { this.ready.inter = true; }); on('onInterstitialAdFailedToLoad', () => { this.ready.inter = false; setTimeout(() => this.preload('inter'), 60000); });
  },
  preload(kind) { const A = plug(); if (!A || !this.canRequest) return; try { (kind === 'rewarded' ? A.prepareRewardVideoAd({ adId: IDS.rewarded }) : A.prepareInterstitial({ adId: IDS.inter })).catch(() => {}); } catch {} },

  rewardedAvailable(st) { return !st.pass && roll(st).rewarded < AdPolicy.REWARDED_PER_DAY; },       // UI hides ad buttons when false
  // -> 'earned' | 'failed-granted' (couldn't load, grant allowed) | 'failed' (couldn't load, grant budget used) | 'cancelled' | 'capped'
  async rewarded(st) {
    if (st.pass) return 'capped'; const a = roll(st); if (a.rewarded >= AdPolicy.REWARDED_PER_DAY) return 'capped';
    const A = plug(); let res = 'failed';
    if (forced === 'ok') res = 'earned'; else if (forced === 'fail') res = 'failed';
    else if (!A) res = this.simUI ? (await this.simUI('rewarded') ? 'earned' : 'cancelled') : 'failed';
    else if (this.canRequest) {
      try {
        const t0 = Date.now(); if (!this.ready.rewarded) { this.preload('rewarded'); while (!this.ready.rewarded && Date.now() - t0 < AdPolicy.LOAD_TIMEOUT_MS) await sleep(150); }
        if (this.ready.rewarded) {
          let earned = false, h1 = await A.addListener('onRewardedVideoAdReward', () => { earned = true; });
          this.ready.rewarded = false;
          this.onShow?.();
          const shown = A.showRewardVideoAd().catch(() => null), dog = sleep(AdPolicy.SHOW_WATCHDOG_MS).then(() => 'wd');
          const r = await Promise.race([shown, dog]); if (r && r.amount) earned = true; h1.remove?.();
          res = earned ? 'earned' : 'cancelled'; this.preload('rewarded');
        }
      } catch { res = 'failed'; }
      this.onHide?.();
    }
    if (res === 'earned') { a.rewarded++; return 'earned'; }
    if (res === 'cancelled') return 'cancelled';
    if (a.failGrants < AdPolicy.FAIL_GRANTS_PER_DAY) { a.failGrants++; return 'failed-granted'; }
    return 'failed';
  },
  // Called when the player taps "Next" on the win sheet. Resolves quickly whether or not an ad ran.
  interstitialDue(st) {
    if (st.pass) return false; const a = roll(st), now = Date.now();
    return st.level >= AdPolicy.INTER_FROM_LEVEL && a.since >= AdPolicy.INTER_EVERY && a.inter < AdPolicy.INTER_PER_DAY && now - a.lastInter > AdPolicy.INTER_GAP_MS && this.canRequest;
  },
  async maybeInterstitial(st) {
    const a = roll(st); a.since++;
    if (!this.interstitialDue(st)) return false;
    const A = plug();
    if (!A) { if (forced === 'ok' && this.simUI) { a.since = 0; a.inter++; a.lastInter = Date.now(); await this.simUI('interstitial'); return true; } return false; }
    if (!this.ready.inter) return false;       // not loaded => skip silently, never wait
    try { this.ready.inter = false; a.since = 0; a.inter++; a.lastInter = Date.now(); this.onShow?.(); await A.showInterstitial(); this.preload('inter'); return true; } catch { return false; } finally { this.onHide?.(); }
  },
  // screen: 'home' | 'journey' | 'shop' | 'garden' | null (= none). Safe to call as often as you like: calls are debounced and serialised.
  banner(screen, st) {
    clearTimeout(this._bt); const A = plug(); this._want = (A && !st.pass && this.canRequest) ? (BANNER_IDS[screen] ? screen : null) : null;
    if (!A) return;
    if (!this._want) { this._bq = this._bq.then(() => this._bannerApply(A)); return; }   // hiding is immediate
    if (this._want === this.bannerScreen) return;
    this._bt = setTimeout(() => { this._bq = this._bq.then(() => this._bannerApply(A)); }, this.timing.debounce);
  },
  async _bannerApply(A) {
    const want = this._want; if (want === this.bannerScreen) return;
    if (this.bannerScreen) { try { await A.removeBanner(); } catch {} this.bannerScreen = null; this.bannerOn = false; this._setH(0); }
    if (!want) return;
    const gap = this.timing.gap - (Date.now() - this._bLast); if (gap > 0) await sleep(gap);
    if (this._want !== want) return;                                  // the player moved on while we waited
    // Mark it live BEFORE awaiting: the native size event can arrive before showBanner() resolves, and must not be dropped.
    this.bannerScreen = want; this.bannerOn = true; this._bLast = Date.now();
    try { await A.showBanner({ adId: BANNER_IDS[want], adSize: 'ADAPTIVE_BANNER', position: 'BOTTOM_CENTER', margin: 0 }); } catch { if (this.bannerScreen === want) { this.bannerScreen = null; this.bannerOn = false; this._setH(0); } }
  },
  _setH(h) { h = Math.max(0, Math.round(+h || 0)); this.bannerH = h; document.documentElement.style.setProperty('--bannerH', h + 'px'); this.onBannerSize?.(h); },
  async privacyOptions() { const A = plug(); if (!A) return false; try { await A.showPrivacyOptionsForm(); return true; } catch { return false; } },
};
