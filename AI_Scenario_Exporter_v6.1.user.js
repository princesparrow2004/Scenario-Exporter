// ==UserScript==
// @name         Universal AI Scenario & Lore Exporter (All-in-One v6.1)
// @namespace    http://tampermonkey.net/
// @version      6.1
// @description  Captures complete scenario/character card, SSE/WS chat streams, role-tagged DOM chat bubbles, modal lore, and resolved CDN image URLs across FictionLab, AI Dungeon, Character.AI, JanitorAI, and DreamGen
// @author       Custom
// @match        *://*.fictionlab.ai/*
// @match        *://fictionlab.ai/*
// @match        *://*.aidungeon.com/*
// @match        *://*.character.ai/*
// @match        *://*.janitorai.com/*
// @match        *://*.dreamgen.com/*
// @run-at       document-start
// @grant        none
// Note: Re-enable @updateURL/@downloadURL once you push v6.2 to GitHub.
// @no-auto-update-placeholder
// ==/UserScript==

(function () {
    'use strict';

    function getSiteConfig() {
        const host = window.location.hostname.toLowerCase();
        // Policies are independent per site. No unverified site selectors are assumed.
        if (host.includes('fictionlab')) return { name: 'FictionLab', label: '⬇ Full Export', color: '#f97316', cdnBase: 'https://fictionlab.ai/image-cdn/', clickPolicy: { allowClick: ['tab','lore-filter','lore-card','modal-close'], neverClick: ['form-submit','logout-url','delete-url','checkout-url'] } };
        if (host.includes('aidungeon')) return { name: 'AIDungeon', label: '⬇ AID Export', color: '#eab308', cdnBase: '', clickPolicy: { allowClick: ['tab','lore-entry','modal-close'], neverClick: ['form-submit','logout-url','delete-url','checkout-url'] } };
        if (host.includes('character.ai')) return { name: 'CharacterAI', label: '⬇ CAI Export', color: '#3b82f6', cdnBase: 'https://characterai.io/i/400/static/avatars/', clickPolicy: { allowClick: ['tab','modal-close'], neverClick: ['form-submit','logout-url','delete-url','checkout-url'] } };
        if (host.includes('janitorai')) return { name: 'JanitorAI', label: '⬇ JAI Export', color: '#a855f7', cdnBase: 'https://ella.janitorai.com/', clickPolicy: { allowClick: ['tab','lore-entry','modal-close'], neverClick: ['form-submit','logout-url','delete-url','checkout-url'] } };
        if (host.includes('dreamgen')) return { name: 'DreamGen', label: '⬇ DG Export', color: '#10b981', cdnBase: '', clickPolicy: { allowClick: ['tab','lore-entry','modal-close'], neverClick: ['form-submit','logout-url','delete-url','checkout-url'] } };
        return { name: 'AISite', label: '⬇ Full Export', color: '#f97316', cdnBase: '', clickPolicy: { allowClick: ['modal-close'], neverClick: ['form-submit','logout-url','delete-url','checkout-url'] } };
    }

    const SITE = getSiteConfig();
    // Master switch for ALL active auto-open clicks (tabs, lore filters, lore cards, accordions).
    // Set to false for pure scroll + passive API/IndexedDB/DOM export with zero UI clicking.
    const ENABLE_AUTO_OPEN_HYDRATION = true;
    const ENABLE_EXPLORATORY_CLICKS = false;
    const DRY_RUN = false;
    const DANGEROUS_CLICK_WORDS = /save|update|delete|remove|publish|submit|create|start|generate|send|post|confirm|log\s*out|sign\s*out|buy|upgrade|subscribe|clear|reset/i;
    const PAYWALL_OR_CHECKOUT_WORDS = /\b(?:upgrade|subscribe|subscription|auto-?renew|billing(?:\s+cycle)?|payment(?:\s+methods?)?|continue\s+payment|card\s+payment|gift\s*code|redeem|promo\s*code|coupon|google\s*play|app\s*store|apple\s*pay|paypal|stripe|checkout|purchase|membership|monthly\s+plan|annual\s+plan|best\s+value|get\s+(?:plus|ultra|pro|mythic|legend|champion)(?:\s+tier)?|plus\s+tier|ultra\s+tier|c\.ai\+(?!\w)|character\.ai\+(?!\w)|alternative\s+methods|manage\s+billing|manage\s+subscription|buy\s+(?:credits?|scales?|tokens?)|log\s*in|log\s*out|sign\s*in|sign\s*up|sign\s*out|delete\s+account|account\s+settings|api\s*key|proxy\s+settings|cookie\s+settings|privacy\s+policy|terms\s+of\s+service)(?!\w)|[$€£₹]\s*\d+(?:\.\d{2})?\s*\/\s*mo/i;
    const GENERIC_NON_LORE_BUTTON_WORDS = /^(?:upgrade|get\s+(?:plus|ultra|pro|c\.ai\+|mythic|legend|champion).*|plus\s+tier|ultra\s+tier|c\.ai\+|try\s+c\.ai\+|back|next|prev|previous|close|cancel|save|edit|delete|remove|add|new|create|create\s+new|submit|confirm|continue|done|ok|apply|reset|clear|filter|filters|sort|search|more|more\s+options|options|menu|settings|help|support|faq|share|copy|report|like|follow|unfollow|favorite|bookmark|play|chat|start|start\s+chat|remix|duplicate|publish|unpublish|download|export|import|load\s+more|show\s+more|view\s+all|show\s+all|expand|collapse|sign\s+in|sign\s+up|log\s+in|log\s+out|subscribe|redeem|back\s+to\s+.*|continue\s+payment|more\s+payment\s+methods|gift\s+code|google\s+play|monthly\s+plan|annual\s+plan|unlock|try\s+now|learn\s+more|manage\s+subscription|manage\s+billing|accept|accept\s+all|reject\s+all|got\s+it|dismiss|skip|\?|×|✕)$/i;
    const NON_SCENARIO_URL_PATH = /^\/(?:$|home|explore|discover|trending|popular|feed|pricing|plans|billing|checkout|subscribe|upgrade|account|settings|profile|notifications|login|signin|sign-in|signup|sign-up|logout|terms|privacy|help|support|faq|docs|blog|changelog|leaderboard|search|tags|my-?account|subscriptions?|membership)(?:\/|$)/i;
    const SCENARIO_URL_PATH = /\/(?:edit-scenario|edit-character|create-scenario|scenario|scenarios|character|characters|adventure|adventures|world|worlds|story|stories|role-play|lore|lorebook|story-cards|edit|bot|bots|play|chat2?|chats)(?:\/|$)/i;
    const RISKY_NAV_URL_PART = /(?:logout|log-out|signout|sign-out|login|log-in|signin|sign-in|signup|sign-up|checkout|billing|subscribe|subscription|upgrade|pricing|payment|membership|account|settings|profile|notifications|privacy|terms|support|help|faq)(?:[/?#._\s-]|$)/i;
    const NON_LORE_CONTAINER_SELECTOR = "[data-exporter-ui], header, nav, footer, aside, form, [role='tablist'], [role='dialog'], [aria-modal='true'], [role='alertdialog'], [role='menu'], [role='menuitem'], [role='listbox'], [class*='modal' i], [class*='paywall' i], [class*='pricing' i], [class*='upgrade' i], [class*='billing' i], [class*='subscription' i], [class*='banner' i], [class*='toast' i], [class*='popover' i]";
    const INITIAL_PAGE_URL = window.location.href;
    const recentRawPackets = [];
    const clickLog = [];
    const requestWarnings = new Set();

    function getTargetEntityId() {
        try {
            const u = new URL(window.location.href);
            const qp =
                u.searchParams.get('scenario') ||
                u.searchParams.get('character') ||
                u.searchParams.get('char') ||
                u.searchParams.get('characterId') ||
                u.searchParams.get('scenarioId') ||
                u.searchParams.get('storyId') ||
                u.searchParams.get('worldId') ||
                u.searchParams.get('id');
            if (qp) return qp.trim().toLowerCase();

            const m = u.pathname.match(/\/(?:edit-scenario|edit-character|create-scenario|scenario|scenarios|character|characters|adventure|adventures|chat|chat2|chats|story|stories|bot|bots|play|world|worlds|edit|c|s)\/([^/?#]+)/i);
            if (m && m[1] && !/^(new|edit|create)$/i.test(m[1])) return m[1].trim().toLowerCase();
            const uuidM = u.pathname.match(/\b([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\b/i);
            if (uuidM && uuidM[1]) return uuidM[1].toLowerCase();
            return '';
        } catch (e) {
            return '';
        }
    }

    function getEntityKey() {
        try {
            const u = new URL(window.location.href);
            const id = getTargetEntityId();
            return u.origin + u.pathname + (id ? '?id=' + id : '');
        } catch (e) {
            return window.location.pathname;
        }
    }

    function isChatPageCheck() {
        return (
            /\/(chat2?|chats)(\/|$)/i.test(window.location.pathname) ||
            (/aidungeon/i.test(window.location.hostname) && /\/(adventure|play)(\/|$)/i.test(window.location.pathname))
        );
    }

    let lastEntityKey = getEntityKey();
    let isExporting = false;
    let pendingNullResetTimer = null;

    const store = {
        apiPackets: [],
        seenHashes: new Set(),
        packetBySig: new Map(),
        approxBytes: 0,
        detectedTitle: '',
        scenarioRoot: {},
        fullLoreAndCharacters: {},
        openedModalLore: [],
        seenModalTexts: new Set(),
        resolvedImages: {},
        streamedMessages: [],
        seenStreamHashes: new Set(),
        domMessages: new Set(),
        domChatTurns: [],
        domTurnMap: new Map(),
        clickedElements: new WeakSet(),
        tabsData: {},
        warnings: []
    };

    function isGenericTitle(t) {
        if (!t || typeof t !== 'string') return true;
        const low = t.trim().toLowerCase();
        if (low.length < 2) return true;
        return (
            low.includes('fictionlab') ||
            low.includes('next gen ai') ||
            low.includes('story platform') ||
            low.includes('free and uncensored') ||
            low === 'ai dungeon' ||
            low === 'character.ai' ||
            low === 'janitorai' ||
            low === 'janitor ai' ||
            low === 'dreamgen'
        );
    }

    function resolveCdnUrl(rawPath, keyHint = '') {
        if (!rawPath || typeof rawPath !== 'string') return '';
        const clean = rawPath.trim();
        if (!clean || clean.startsWith('data:') || clean.startsWith('blob:') || clean.startsWith('javascript:')) return '';
        if (clean.startsWith('http://') || clean.startsWith('https://')) return clean;
        if (clean.startsWith('//')) return 'https:' + clean;

        if (SITE.name === 'FictionLab') {
            if (/^image-cdn\//i.test(clean)) return 'https://fictionlab.ai/' + clean;
            if (/^(characters|lore-images|scenarios|html-images|featured|world-images|backgrounds)\//i.test(clean)) {
                return SITE.cdnBase + clean;
            }
        }

        if (SITE.name === 'CharacterAI' && (keyHint === 'avatar_file_name' || /^uploaded\//i.test(clean))) {
            return SITE.cdnBase + clean.replace(/^\/+/, '');
        }

        if (SITE.name === 'JanitorAI') {
            if (/^(bot-avatars|avatars)\//i.test(clean)) {
                return SITE.cdnBase + clean;
            }
            if (keyHint === 'avatar' && /^[^/]+\.(png|jpe?g|webp|gif)(\?.*)?$/i.test(clean)) {
                return 'https://ella.janitorai.com/bot-avatars/' + clean;
            }
        }

        if (clean.startsWith('/')) return window.location.origin + clean;
        return '';
    }

    function imageLabelPrefix(categoryHint) {
        const hint = (categoryHint || '').toString().toLowerCase();
        if (!hint) return '';
        if (/(intima|romance|relationship|nsfw|spice|smut|lewd)/.test(hint)) return '[Intimacy]';
        if (/(character|persona|npc|bot|actor|cast)/.test(hint)) return '[Character]';
        if (/(location|place|world|scene|setting|map|realm|area)/.test(hint)) return '[Location]';
        if (/(monster|creature|beast|enemy|demon)/.test(hint)) return '[Monster]';
        if (/(faction|group|organization|organisation|guild|team|clan)/.test(hint)) return '[Faction]';
        return '[Item]';
    }

    function addResolvedImage(label, url, keyHint = '', categoryHint = '') {
        const full = sanitizeRecordedUrl(resolveCdnUrl(url, keyHint));
        if (!full) return;
        const low = full.toLowerCase();
        if (
            low.includes('favicon') ||
            low.includes('frontend-static') ||
            low.includes('/users/') ||
            low.includes('profile-badges/') ||
            low.includes('image-cdn/users/') ||
            /\/(logo|brand)[-_.]?/i.test(low)
        ) {
            return;
        }
        const rawLabel = (typeof label === 'string' && label.trim()) ? label.trim() : 'Image';
        const prefix = imageLabelPrefix(categoryHint);
        const cleanLabel = (prefix && !/^\[(?:Intimacy|Character|Location|Monster|Faction|Item)\]/.test(rawLabel))
            ? `${prefix} ${rawLabel}`
            : rawLabel;
        if (!store.resolvedImages[full]) {
            store.resolvedImages[full] = { label: cleanLabel, url: full };
        } else {
            const prevLabel = store.resolvedImages[full].label;
            const prevRaw = prevLabel.replace(/^\[(?:Intimacy|Character|Location|Monster|Faction|Item)\]\s*/, '');
            if (rawLabel !== 'Image' && prevRaw === 'Image') {
                store.resolvedImages[full].label = cleanLabel;
            }
        }
    }

    function sanitizeRecordedUrl(rawUrl) {
        return String(rawUrl || '').replace(/([?&]token=)[^&#]*/gi, '$1[REDACTED]');
    }

    function clickSelector(el) {
        if (!el || !el.tagName) return 'unknown';
        const tag = el.tagName.toLowerCase();
        const id = el.id ? '#' + String(el.id).replace(/[^a-z0-9_-]/gi, '') : '';
        const classes = el.classList ? Array.from(el.classList).slice(0, 3).map(c => '.' + String(c).replace(/[^a-z0-9_-]/gi, '')).join('') : '';
        return tag + id + classes;
    }

    function logClick(el, kind, outcome) {
        const entry = {
            site: SITE.name,
            selector: clickSelector(el),
            visibleText: sanitizeRecordedUrl(String(el?.innerText || el?.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 180)),
            kind,
            outcome
        };
        clickLog.push(entry);
        try { console.info('[Scenario Exporter click]', entry); } catch (e) {}
        return entry;
    }

    let exportStartPathname = null;

    function isScenarioOrEntityPage() {
        try {
            const path = window.location.pathname || '/';
            if (NON_SCENARIO_URL_PATH.test(path)) return false;
            return Boolean(getTargetEntityId()) || SCENARIO_URL_PATH.test(path);
        } catch (e) {
            return false;
        }
    }

    function didRouteDrift() {
        return exportStartPathname !== null && window.location.pathname !== exportStartPathname;
    }

    function isPaywallOrSiteModal(panel) {
        if (!panel) return false;
        const text = String(panel.innerText || panel.textContent || '');
        if (!text.trim()) return false;
        const strongHits = /\b(?:select\s+billing\s+cycle|alternative\s+methods|continue\s+payment|more\s+payment\s+methods|back\s+to\s+card\s+payment|get\s+(?:plus|ultra|pro|mythic|legend|champion)\s+tier|upgrade\s+to\s+(?:c\.ai\+(?!\w)|character\.ai\+(?!\w)|(?:plus|ultra|pro|mythic|legend|champion)\b)|auto-?renew|billed\s+(?:every|monthly|annually|yearly)|monthly\s+plan|annual\s+plan|cancel\s+anytime|free\s+month\s+to\s+gift|redeem\s+it\s+here|gift\s+codes?\s+look\s+like|continue\s+your\s+(?:plus|ultra)\s+tier\s+subscription|manage\s+(?:your\s+)?(?:subscription|billing)|card\s+number|cookie\s+(?:preferences|settings|consent)|sign\s+in\s+to\s+continue|log\s+in\s+to\s+continue|create\s+an?\s+account\s+to|reverse\s+proxy\s+url|openai\s+api\s+key|generation\s+settings)\b|[$€£₹]\s*\d+(?:\.\d{2})?\s*\/\s*mo(?:nth)?\b/i;
        if (strongHits.test(text)) return true;
        const weakPatterns = [
            /\b(?:plus|ultra|pro|mythic|legend|champion)\s+tier\b/i,
            /\bc\.ai\+(?!\w)/i,
            /\bsubscription\b/i,
            /\bmembership\b/i,
            /\bupgrade\b/i,
            /\bbilling\b/i,
            /\bgift\s+code\b/i,
            /\bpromo\s+code\b/i,
            /\bpayment\b/i,
            /\bcheckout\b/i,
            /\bgoogle\s+play\b/i,
            /\bbest\s+value\b/i,
            /\bapi\s+key\b/i,
            /\bprivacy\s+policy\b/i,
            /\bterms\s+of\s+service\b/i
        ];
        return weakPatterns.filter(re => re.test(text)).length >= 2;
    }

    function hasOpenPaywallModal() {
        try {
            return getFictionLabLorePanels().some(isPaywallOrSiteModal);
        } catch (e) {
            return false;
        }
    }

    function isVerifiedScenarioTabTarget(el) {
        if (!el || !el.matches || el.closest("[data-exporter-ui], header, nav, footer, aside, form, [role='menu'], [role='menuitem']")) return false;
        const labels = new Set(["details", "plot", "story", "characters", "roles", "lore", "lorebook", "story cards", "locations", "world", "opening"]);
        const label = String(el.innerText || el.textContent || "").trim().replace(/\s+/g, " ").toLowerCase();
        if (!labels.has(label)) return false;
        const group = el.closest("[role='tablist']") || el.parentElement;
        if (!group) return false;
        const groupLabels = Array.from(group.querySelectorAll("button, [role='tab']"))
            .map(node => String(node.innerText || node.textContent || "").trim().replace(/\s+/g, " ").toLowerCase());
        return groupLabels.filter(value => labels.has(value)).length >= 2;
    }

    // Final interaction firewall: discovery may be broad enough to find scenario
    // controls, but a click is allowed only when the target itself is verified.
    function isScenarioInteractionTarget(el, kind) {
        if (!el || !el.closest || el.closest("[data-exporter-ui], header, nav, footer, aside, form, [role='menu'], [role='menuitem'], [class*='comment' i], [class*='recommend' i], [class*='subscription' i], [class*='payment' i], [class*='checkout' i], [class*='billing' i], [class*='settings' i], [class*='account' i], [class*='profile' i]")) return false;
        if (kind === "tab") return isVerifiedScenarioTabTarget(el);
        if (kind === "modal-close") {
            const modal = el.closest("[role='dialog'], [aria-modal='true'], [role='alertdialog'], [class*='modal' i]");
            if (!modal || isPaywallOrSiteModal(modal)) return false;
            const closeLabel = String(el.getAttribute("aria-label") || el.getAttribute("title") || el.innerText || el.textContent || "").trim();
            const scenarioContent = /(?:lore|story card|scenario|character|world info|location|plot|opening)/i.test(String(modal.innerText || modal.textContent || ""));
            return scenarioContent && /^(?:close|×|✕|✖|done|back)$/i.test(closeLabel);
        }
        const main = el.closest("main");
        if (!main || el.closest("[role='dialog'], [aria-modal='true'], [role='alertdialog']")) return false;
        if (kind === "lore-filter") {
            const label = String(el.innerText || el.textContent || el.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ");
            return /^(?:all|lore|lorebook|story cards?|characters?|locations?|world|plot|entries|items)$/i.test(label);
        }
        if (kind === "lore-card") {
            return Boolean(el.closest("[class*='lore' i], [data-testid*='lore' i], [class*='story-card' i], [data-testid*='story-card' i]"));
        }
        if (kind === "lore-entry" || kind === "expander") return isPlatformAccordionCandidate(el);
        return false;
    }

    function safeClick(el, kind = 'expander') {
        if (!el || typeof el.click !== 'function') return false;
        const policy = SITE.clickPolicy || { allowClick: [], neverClick: [] };
        if (typeof document !== 'undefined' && !isScenarioInteractionTarget(el, kind)) {
            logClick(el, kind, 'blocked-outside-verified-scenario-ui');
            return false;
        }
        if (!policy.allowClick.includes(kind)) {
            logClick(el, kind, 'blocked-by-site-policy');
            return false;
        }

        const tag = String(el.tagName || '').toLowerCase();
        const type = String(el.getAttribute?.('type') || '').toLowerCase();
        const href = String(el.getAttribute?.('href') || el.href || '');
        const formAction = String(el.getAttribute?.('formaction') || '');
        const attrs = Array.from(el.attributes || []).map(a => String(a.value || '')).join(' ');
        const actionLabel = [el.innerText, el.textContent, el.getAttribute?.('aria-label'), el.getAttribute?.('title'), el.getAttribute?.('data-testid'), href, formAction]
            .map(v => String(v || '').trim())
            .filter(Boolean)
            .join(' ')
            .slice(0, 320);
        const descriptor = [actionLabel, el.id, el.className, attrs].join(' ');
        const urlText = href + ' ' + formAction;
        const neverClick = new Set(policy.neverClick || []);
        const formSubmit = neverClick.has('form-submit') && (
            type === 'submit' || type === 'image' ||
            (tag === 'button' && el.closest?.('form') && (!type || type === 'submit')) ||
            Boolean(formAction)
        );
        const dangerousUrl = (
            (neverClick.has('logout-url') && RISKY_NAV_URL_PART.test(urlText)) ||
            (neverClick.has('delete-url') && /delete(?:[/?#._\s-]|$)/i.test(urlText)) ||
            (neverClick.has('checkout-url') && /(?:checkout|billing|subscribe|upgrade|pricing|payment|membership)(?:[/?#._\s-]|$)/i.test(urlText))
        );
        const dangerousAttributes = policy.neverClick.some(rule =>
            String(rule).startsWith('attribute:') && descriptor.toLowerCase().includes(String(rule).slice(10).toLowerCase())
        );
        if (formSubmit || dangerousUrl || dangerousAttributes) {
            logClick(el, kind, 'blocked-by-safety-rule');
            return false;
        }
        if (el.disabled || el.getAttribute?.('aria-disabled') === 'true') {
            logClick(el, kind, 'blocked-disabled');
            return false;
        }
        if (kind !== 'modal-close') {
            if (!ENABLE_AUTO_OPEN_HYDRATION && (kind === 'tab' || kind === 'lore-filter' || kind === 'lore-card' || kind === 'lore-entry')) {
                logClick(el, kind, 'disabled-by-hydration-switch');
                return false;
            }
            if ((kind === 'tab' || kind === 'lore-filter' || kind === 'lore-card' || kind === 'lore-entry') && !isScenarioOrEntityPage()) {
                logClick(el, kind, 'blocked-non-scenario-page');
                return false;
            }
            if (didRouteDrift()) {
                logClick(el, kind, 'blocked-route-changed');
                return false;
            }
            if (hasOpenPaywallModal()) {
                logClick(el, kind, 'blocked-paywall-open');
                return false;
            }
            if (el.closest?.("[role='dialog'], [aria-modal='true'], [role='alertdialog']")) {
                logClick(el, kind, 'blocked-inside-dialog');
                return false;
            }
            if (PAYWALL_OR_CHECKOUT_WORDS.test(actionLabel)) {
                logClick(el, kind, 'blocked-by-paywall-word-list');
                return false;
            }
            if (kind === 'lore-card' || kind === 'lore-entry' || kind === 'lore-filter') {
                if (el.closest?.(NON_LORE_CONTAINER_SELECTOR) || el.getAttribute?.('aria-haspopup')) {
                    logClick(el, kind, 'blocked-non-lore-container');
                    return false;
                }
                if (kind !== 'lore-filter') {
                    const conciseText = String(el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ');
                    if (GENERIC_NON_LORE_BUTTON_WORDS.test(conciseText) || GENERIC_NON_LORE_BUTTON_WORDS.test(String(el.getAttribute?.('aria-label') || '').trim())) {
                        logClick(el, kind, 'blocked-generic-ui-button');
                        return false;
                    }
                    if (el.hasAttribute?.('data-dismiss') || /^close\b/i.test(String(el.getAttribute?.('aria-label') || '').trim())) {
                        logClick(el, kind, 'blocked-dismiss-button');
                        return false;
                    }
                }
            }
        } else {
            const parentModal = el.closest?.("[role='dialog'], [aria-modal='true'], aside[class*='drawer' i]");
            if (parentModal && isPaywallOrSiteModal(parentModal)) {
                logClick(el, kind, 'blocked-paywall-modal-close');
                return false;
            }
        }
        if ((kind === 'expander' || kind === 'modal-close') && DANGEROUS_CLICK_WORDS.test(descriptor)) {
            logClick(el, kind, 'blocked-by-word-list');
            return false;
        }
        if (kind === 'expander' && !ENABLE_EXPLORATORY_CLICKS) {
            logClick(el, kind, 'disabled-by-master-switch');
            return false;
        }
        if (DRY_RUN) {
            logClick(el, kind, 'dry-run');
            return false;
        }
        try {
            el.click();
            logClick(el, kind, 'clicked');
            return true;
        } catch (e) {
            logClick(el, kind, 'click-error');
            return false;
        }
    }

    function noteRequest(method, rawUrl, blocked = false) {
        const url = sanitizeRecordedUrl(rawUrl);
        const upperMethod = String(method || 'GET').toUpperCase();
        const editEndpoint = /(?:\/api\/edit-scenario(?:[/?#]|$)|\/api\/[^/?#]*(?:edit|save|update)[^/?#]*(?:[/?#]|$))/i.test(String(rawUrl || ''));
        const warning = blocked
            ? 'Blocked during export: ' + upperMethod + ' ' + url
            : (upperMethod !== 'GET' || editEndpoint)
                ? 'Captured potentially state-changing request: ' + upperMethod + ' ' + url
                : '';
        if (warning && !requestWarnings.has(warning)) {
            requestWarnings.add(warning);
            store.warnings.push(warning);
        }
    }

    function shouldBlockDuringExport(rawUrl) {
        return /\/api\/scenario\/view\//i.test(String(rawUrl || '')) ||
            /\/api\/edit-scenario(?:[/?#]|$)/i.test(String(rawUrl || ''));
    }

    function quickHash(str) {
        let h = 2166136261;
        for (let i = 0; i < str.length; i++) {
            h ^= str.charCodeAt(i);
            h = (h * 16777619) >>> 0;
        }
        return h + '_' + str.length;
    }

    function performReset(newKey) {
        lastEntityKey = newKey;
        store.apiPackets = [];
        store.seenHashes.clear();
        store.packetBySig.clear();
        store.approxBytes = 0;
        store.detectedTitle = '';
        store.scenarioRoot = {};
        store.fullLoreAndCharacters = {};
        store.openedModalLore = [];
        store.seenModalTexts.clear();
        store.resolvedImages = {};
        store.streamedMessages = [];
        store.seenStreamHashes.clear();
        store.domMessages.clear();
        store.domChatTurns = [];
        store.domTurnMap.clear();
        store.clickedElements = new WeakSet();
        store.tabsData = {};
        clickLog.length = 0;
        requestWarnings.clear();
        store.warnings = [];

        // Replay prefetched packets captured shortly before pushState updated the URL
        const targetId = getTargetEntityId();
        const cutoff = Date.now() - 12000;
        for (let i = recentRawPackets.length - 1; i >= 0; i--) {
            const rp = recentRawPackets[i];
            if (rp.time < cutoff) continue;
            if (targetId && !rp.rawStr.toLowerCase().includes(targetId)) continue;
            if (isUnrelatedFeedPayload(rp.url, rp.data, rp.rawStr)) continue;
            if (!store.seenHashes.has(rp.hash)) {
                store.seenHashes.add(rp.hash);
                store.approxBytes += rp.rawStr.length;
                const pkt = { url: rp.url, time: rp.time, data: rp.data };
                store.apiPackets.push(pkt);
                if (rp.reqSig) store.packetBySig.set(rp.reqSig, { packet: pkt, len: rp.rawStr.length });
                harvestLoreFromPackets(rp.data);
            }
        }
        updateBtn();
    }

    function checkUrlReset() {
        if (isExporting) return;
        const currentKey = getEntityKey();
        if (currentKey === lastEntityKey) {
            if (pendingNullResetTimer) {
                clearTimeout(pendingNullResetTimer);
                pendingNullResetTimer = null;
            }
            return;
        }

        const hadId = lastEntityKey.includes('?id=');
        const hasIdNow = currentKey.includes('?id=') || Boolean(getTargetEntityId());
        if (hadId && !hasIdNow) {
            if (!pendingNullResetTimer) {
                const targetKeySnapshot = currentKey;
                pendingNullResetTimer = setTimeout(() => {
                    pendingNullResetTimer = null;
                    if (!isExporting && getEntityKey() === targetKeySnapshot && targetKeySnapshot !== lastEntityKey) {
                        performReset(targetKeySnapshot);
                    }
                }, 400);
            }
            return;
        }

        if (pendingNullResetTimer) {
            clearTimeout(pendingNullResetTimer);
            pendingNullResetTimer = null;
        }
        performReset(currentKey);
    }

    const IMAGE_KEYS = [
        'mainImage', 'avatarURL', 'avatar_url', 'avatar', 'avatar_file_name',
        'image', 'image_url', 'imageUrl', 'imagePath', 'cover', 'cover_url',
        'coverImage', 'banner', 'banner_url', 'portrait', 'portrait_url',
        'thumbnail', 'thumbnail_url'
    ];

    const SKIP_SUBTREE_KEYS = new Set([
        'scenarios', 'discover', 'explore', 'trending', 'popular',
        'recommended', 'recommendations', 'similar', 'comments', 'replies',
        'notifications', 'users', 'authors', 'creators', 'author', 'creator',
        'user', 'models', 'plans', 'presets', 'tags'
    ]);

    const LORE_CONTAINER_KEYS = new Set([
        'lorepieces', 'lore_pieces', 'storycards', 'story_cards',
        'lore', 'loreentries', 'worldinfo', 'world_info',
        'characters', 'locations', 'entries', 'factions', 'rules', 'monsters'
    ]);

    function isChatMessageObj(item) {
        if (!item || typeof item !== 'object') return false;
        const role = (item.role || item.sender || item.author_role || item.senderType || item.sender_type || '').toString().toLowerCase();
        if (['user', 'assistant', 'bot', 'ai', 'model', 'system'].includes(role)) return true;
        if (typeof item.is_bot === 'boolean' || typeof item.is_user === 'boolean' || typeof item.isBot === 'boolean' || typeof item.isUser === 'boolean') return true;
        if (item.author && typeof item.author === 'object' && typeof item.author.is_human === 'boolean' && Array.isArray(item.candidates)) return true;
        return false;
    }

    function isScenarioSummaryStub(item) {
        if (!item || typeof item !== 'object') return false;
        if (item.triggers || item.keys || /^(character|location|faction|rule|intimacy|monster|starts?|item|event)$/i.test(String(item.category || ''))) {
            return false;
        }
        return (
            item.playCount !== undefined ||
            item.messageCount !== undefined ||
            item.likesCount !== undefined ||
            item.averageRating !== undefined ||
            item.creatorId !== undefined ||
            item.lorePieces !== undefined ||
            item.lore_pieces !== undefined ||
            item.storyCards !== undefined ||
            item.story_cards !== undefined ||
            item.customGreeting !== undefined ||
            item.first_message !== undefined ||
            item.tagline !== undefined
        );
    }

    function maybeRecordLoreItem(item, parentKey = '') {
        if (!item || typeof item !== 'object' || Array.isArray(item) || isChatMessageObj(item)) return;

        const inLoreContainer = LORE_CONTAINER_KEYS.has(parentKey.toLowerCase());
        const hasLoreMarkers = !!(
            item.category ||
            item.triggers ||
            item.keys ||
            item.importance !== undefined ||
            item.isAlwaysActive !== undefined
        );

        if (!inLoreContainer && !hasLoreMarkers) return;
        if (isScenarioSummaryStub(item)) return;

        const title = item.name || item.title || item.displayName || (typeof item.key === 'string' ? item.key : '');
        const body = item.description || item.content || item.entry || item.text || item.value || item.personality || item.details || item.backstory || item.summary || item.prompt;
        const catHint = (item.category || item.type || parentKey || '').toString();

        for (const imgKey of IMAGE_KEYS) {
            if (typeof item[imgKey] === 'string') {
                addResolvedImage(typeof title === 'string' ? title : imgKey, item[imgKey], imgKey, catHint);
            }
        }

        if (typeof title === 'string' && title.trim() && typeof body === 'string' && body.trim().length > 15) {
            const k = (item.id || `${catHint}::${title}`).toString().toLowerCase();
            const prev = store.fullLoreAndCharacters[k];
            if (!prev || JSON.stringify(item).length > JSON.stringify(prev).length) {
                store.fullLoreAndCharacters[k] = item;
            }
        }
    }

    const SCENARIO_ROOT_KEYS = [
        'title', 'name', 'description', 'tagline', 'scenario', 'personality',
        'definition', 'systemPrompt', 'rules', 'customGreeting', 'first_message',
        'greeting', 'example_dialogs', 'plotComponents'
    ];

    function isEmptyValue(v) {
        if (v === undefined || v === null) return true;
        if (typeof v === 'string') return v.trim().length === 0;
        if (Array.isArray(v)) return v.length === 0;
        if (typeof v === 'object') return Object.keys(v).length === 0;
        return false;
    }

    function mergeScenarioRootField(key, value, source) {
        if (isEmptyValue(value)) return;
        const current = store.scenarioRoot[key];
        if (isEmptyValue(current)) { store.scenarioRoot[key] = value; return; }
        if (typeof current === 'string' && typeof value === 'string') {
            const oldText = current.trim(), newText = value.trim();
            if (!oldText || newText === oldText || oldText.includes(newText)) return;
            if (newText.includes(oldText)) store.scenarioRoot[key] = value;
            return;
        }
        if (current && value && typeof current === 'object' && typeof value === 'object'
            && !Array.isArray(current) && !Array.isArray(value)) {
            const merged = { ...value, ...current };
            for (const [field, nextValue] of Object.entries(value)) {
                if (isEmptyValue(merged[field])) merged[field] = nextValue;
                else if (typeof merged[field] === 'string' && typeof nextValue === 'string'
                    && nextValue.trim().includes(merged[field].trim())) merged[field] = nextValue;
            }
            store.scenarioRoot[key] = merged;
            return;
        }
        if (Array.isArray(current) && Array.isArray(value)) {
            const merged = [...current];
            const seen = new Set(current.map(item => { try { return JSON.stringify(item); } catch (e) { return String(item); } }));
            for (const item of value) {
                let signature;
                try { signature = JSON.stringify(item); } catch (e) { signature = String(item); }
                if (!seen.has(signature)) { seen.add(signature); merged.push(item); }
            }
            store.scenarioRoot[key] = merged;
        }
        // Conflicting non-empty scalar values: preserve the first valid capture.
    }

    function captureScenarioRoot(obj, sourceLabel = '', depth = 0) {
        if (!obj || typeof obj !== 'object' || Array.isArray(obj) || depth > 2) return;
        // Evaluate every permitted SCENARIO_ROOT_KEY present in the source (not only
        // currently-empty ones) so later sources can reach the merge policy with richer
        // information. mergeScenarioRootField preserves valid existing values and never
        // lets empty/malformed later values overwrite useful content.
        for (const key of SCENARIO_ROOT_KEYS) {
            if (key in obj) {
                mergeScenarioRootField(key, obj[key], sourceLabel);
            }
        }
        // Bound traversal: stop descending once all keys hold non-empty content.
        const allFilled = SCENARIO_ROOT_KEYS.every(k => !isEmptyValue(store.scenarioRoot[k]));
        if (allFilled) return;
        // Harvest nested entity blocks (e.g. { data: { character: {...} } }).
        if (depth < 2) {
            for (const k of Object.keys(obj)) {
                const v = obj[k];
                if (v && typeof v === 'object' && !Array.isArray(v)) {
                    // Skip very large containers (feed/list stubs) to bound work on mobile.
                    if (Object.keys(v).length > 200) continue;
                    captureScenarioRoot(v, sourceLabel, depth + 1);
                    const allFilled2 = SCENARIO_ROOT_KEYS.every(kk => !isEmptyValue(store.scenarioRoot[kk]));
                    if (allFilled2) return;
                }
            }
        }
    }

    function harvestLoreFromPackets(obj, depth = 0, seen = new WeakSet(), parentKey = '') {
        if (!obj || typeof obj !== 'object' || depth > 12) return;
        if (seen.has(obj)) return;
        seen.add(obj);

        const targetId = getTargetEntityId();
        const lowParent = parentKey.toLowerCase();
        if (lowParent && SKIP_SUBTREE_KEYS.has(lowParent)) return;

        if (Array.isArray(obj)) {
            for (const item of obj) {
                if (item && typeof item === 'object') {
                    maybeRecordLoreItem(item, parentKey);
                    harvestLoreFromPackets(item, depth + 1, seen, parentKey);
                }
            }
            return;
        }

        const objId = (obj.id || obj.scenario_id || obj.character_id || '').toString().toLowerCase();
        const objTitle = (obj.displayName || obj.title || obj.name || obj.participant__name || '').toString();

        if (targetId && objId && isScenarioSummaryStub(obj) && objId !== targetId) {
            return;
        }

        if (targetId && objId === targetId && objTitle && !isGenericTitle(objTitle)) {
            store.detectedTitle = objTitle.trim();
        }

        if (LORE_CONTAINER_KEYS.has(lowParent) || (obj.category || obj.triggers || obj.keys)) {
            maybeRecordLoreItem(obj, parentKey);
        }

        const isTargetEntity =
            (!targetId && isScenarioSummaryStub(obj)) ||
            (targetId && objId === targetId) ||
            !!(obj.lorePieces || obj.lore_pieces || obj.storyCards || obj.story_cards || obj.customGreeting || obj.first_message);

        if (isTargetEntity) {
            if (objTitle && !isGenericTitle(objTitle) && !store.detectedTitle) {
                store.detectedTitle = objTitle.trim();
            }
            for (const imgKey of IMAGE_KEYS) {
                if (typeof obj[imgKey] === 'string') {
                    addResolvedImage(objTitle || imgKey, obj[imgKey], imgKey);
                }
            }
        }

        for (const [k, v] of Object.entries(obj)) {
            if (!v || typeof v !== 'object') continue;
            if (SKIP_SUBTREE_KEYS.has(k.toLowerCase())) {
                // Feed/list containers (scenarios, characters, locations, ...) can still wrap
                // the target entity's full data or rich lore items. Scan them shallowly instead
                // of dropping the whole subtree, which previously caused silent content loss.
                if (Array.isArray(v)) {
                    for (const item of v) {
                        if (item && typeof item === 'object') {
                            maybeRecordLoreItem(item, k);
                            const itemId = (item.id || item.scenario_id || item.character_id || '').toString().toLowerCase();
                            const isRich = SCENARIO_ROOT_KEYS.some(kk => kk in item)
                                || item.lorePieces || item.lore_pieces || item.storyCards || item.story_cards
                                || item.plotComponents || item.worldInfo || item.world_info || item.lorebooks;
                            if ((targetId && itemId === targetId) || isRich) {
                                harvestLoreFromPackets(item, depth + 1, seen, k);
                            }
                        }
                    }
                }
                continue;
            }
            harvestLoreFromPackets(v, depth + 1, seen, k);
        }
    }

    function isFeedNoiseUrl(url) {
        return /\/(feed|explore|discover|trending|popular|recommended|recommendations|similar|notifications|models|plans|pricing|comments|replies|leaderboard|badges|announcements)(\/|\?|$)/i.test(url || '');
    }

    const LORE_PACKET_KEYS = new Set([
        'lorepieces', 'lore_pieces', 'storycards', 'story_cards',
        'plotcomponents', 'plot_components', 'worldinfo', 'world_info',
        'lorebooks', 'lorebook', 'loreentries', 'lore_entries'
    ]);

    function containsLoreData(obj) {
        if (!obj || typeof obj !== 'object') return false;
        if (Array.isArray(obj)) {
            for (const item of obj) {
                if (item && typeof item === 'object' && containsLoreData(item)) return true;
            }
            return false;
        }
        for (const k of Object.keys(obj)) {
            if (LORE_PACKET_KEYS.has(k.toLowerCase())) return true;
            const v = obj[k];
            if (Array.isArray(v)) {
                if (containsLoreData(v)) return true;
            } else if (v && typeof v === 'object') {
                for (const k2 of Object.keys(v)) {
                    if (LORE_PACKET_KEYS.has(k2.toLowerCase())) return true;
                }
            }
        }
        return false;
    }

    function isUnrelatedFeedPayload(url, data, rawStr) {
        const targetId = getTargetEntityId();
        if (!targetId) return false;
        const lowStr = rawStr.toLowerCase();
        if (lowStr.includes(targetId)) return false;

        if (isFeedNoiseUrl(url)) return true;

        // Never discard packets that carry relevant lore / story-card / plot / world data,
        // even when they are wrapped inside a scenarios/results listing payload.
        if (data && typeof data === 'object' && containsLoreData(data)) return false;

        if (data && typeof data === 'object' && !Array.isArray(data)) {
            const list = data.scenarios || data.data?.scenarios || data.results || data.items;
            if (Array.isArray(list) && list.length > 0 && isScenarioSummaryStub(list[0])) {
                return true;
            }
        }
        return false;
    }

    function recordPacket(url, data, reqSig = '') {
        checkUrlReset();
        if (!data || typeof data !== 'object') return;
        let rawStr = '';
        try {
            rawStr = JSON.stringify(data);
        } catch (e) {
            return;
        }
        url = sanitizeRecordedUrl(url);
        if (rawStr.length < 30 || /analytics|telemetry|posthog|sentry|segment|gtag|metrics|heartbeat/i.test(url)) return;

        const hash = quickHash(rawStr);
        if (!/^(?:idb|ssr):\/\//i.test(url) && !isFeedNoiseUrl(url)) {
            recentRawPackets.push({ url, data, reqSig, time: Date.now(), rawStr, hash });
            if (recentRawPackets.length > 25) recentRawPackets.shift();
        }

        if (isUnrelatedFeedPayload(url, data, rawStr)) return;
        if (store.seenHashes.has(hash)) return;

        if (reqSig && store.packetBySig.has(reqSig)) {
            const prev = store.packetBySig.get(reqSig);
            if (rawStr.length <= prev.len) return;
            store.seenHashes.add(hash);
            store.approxBytes += (rawStr.length - prev.len);
            prev.packet.data = data;
            prev.packet.time = Date.now();
            prev.len = rawStr.length;
            harvestLoreFromPackets(data);
            captureScenarioRoot(data);
            updateBtn();
            return;
        }

        store.seenHashes.add(hash);
        store.approxBytes += rawStr.length;
        const packet = { url, time: Date.now(), data };
        store.apiPackets.push(packet);
        if (reqSig) {
            store.packetBySig.set(reqSig, { packet, len: rawStr.length });
        }
        harvestLoreFromPackets(data);
        captureScenarioRoot(data);
        updateBtn();
    }

    function captureSseStream(url, res) {
        try {
            if (!res || !res.body || res.bodyUsed) return;
            const reader = res.clone().body.getReader();
            const decoder = new TextDecoder();
            let fullStream = '';
            let lineBuffer = '';
            let assembledText = '';
            let latestCumulative = '';
            let sawSseData = false;

            const processLine = (rawLine) => {
                const line = rawLine.replace(/\r$/, '');
                if (!line.startsWith('data:')) return;
                sawSseData = true;
                const payload = line.slice(5).trim();
                if (!payload || payload === '[DONE]') return;
                try {
                    const parsed = JSON.parse(payload);
                    const delta =
                        parsed.choices?.[0]?.delta?.content ??
                        parsed.delta?.text ??
                        parsed.delta?.content ??
                        parsed.content_block?.text ??
                        parsed.token ??
                        '';
                    if (typeof delta === 'string' && delta.length > 0) {
                        assembledText += delta;
                    }

                    const fullMsg =
                        parsed.choices?.[0]?.message?.content ??
                        parsed.turn?.candidates?.[0]?.raw_content ??
                        parsed.replies?.[0]?.text ??
                        parsed.data?.sendAction?.text ??
                        '';
                    if (typeof fullMsg === 'string' && fullMsg.length > latestCumulative.length) {
                        latestCumulative = fullMsg;
                    }

                    if (!delta && !fullMsg) {
                        const generic = parsed.content ?? parsed.text ?? parsed.message ?? parsed.response ?? '';
                        if (typeof generic === 'string' && generic.length > 0) {
                            if (assembledText && generic.startsWith(assembledText)) {
                                assembledText = generic;
                            } else if (latestCumulative && generic.startsWith(latestCumulative)) {
                                latestCumulative = generic;
                            } else {
                                assembledText += generic;
                            }
                        }
                    }
                } catch (e) {
                    if (!payload.startsWith('{') && !payload.startsWith('[')) {
                        assembledText += payload;
                    }
                }
            };

            (async () => {
                while (true) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    const chunk = decoder.decode(value, { stream: true });
                    fullStream += chunk;
                    lineBuffer += chunk;
                    const lines = lineBuffer.split('\n');
                    lineBuffer = lines.pop() || '';
                    for (const line of lines) processLine(line);
                }
                const tail = decoder.decode();
                if (tail) {
                    fullStream += tail;
                    lineBuffer += tail;
                }
                if (lineBuffer) processLine(lineBuffer);

                if (!sawSseData) {
                    const trimmed = fullStream.trim();
                    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
                        try {
                            recordPacket(url, JSON.parse(trimmed));
                            return;
                        } catch (e) {}
                    }
                }

                const finalText = (latestCumulative.trim() || assembledText.trim() || (!sawSseData ? fullStream.trim() : ''));
                if (finalText.length > 40 && !/^\s*[\[{]/.test(finalText)) {
                    const sh = quickHash(finalText);
                    if (!store.seenStreamHashes.has(sh)) {
                        store.seenStreamHashes.add(sh);
                        store.streamedMessages.push({ url: sanitizeRecordedUrl(url), time: Date.now(), text: finalText });
                        updateBtn();
                    }
                }
            })().catch(() => {});
        } catch (e) {}
    }

    function isIgnoredNetworkUrl(url) {
        if (!url || typeof url !== 'string') return true;
        return /\.(png|jpe?g|webp|gif|svg|ico|woff2?|ttf|eot|css|js|mjs|map|mp3|mp4|webm|wasm)(\?|$)|\/_next\/static\/|sentry\.io|datadog|amplitude|segment\.|analytics|posthog|gtag|googletagmanager|doubleclick|mixpanel|intercom|stripe\.com|cloudflareinsights/i.test(url);
    }

    function isApiCandidateUrl(url) {
        if (isIgnoredNetworkUrl(url)) return false;
        return /fictionlab|aidungeon|character|janitor|dreamgen|supabase|graphql|trpc|api|_next\/data\//i.test(url);
    }

    const origFetch = window.fetch;
    window.fetch = async function (...args) {
        const url = typeof args[0] === 'string' ? args[0] : (args[0]?.url || args[0]?.href || '');
        const method = (args[1]?.method || (args[0] && typeof args[0] === 'object' ? args[0].method : '') || 'GET').toUpperCase();
        if (isExporting) {
            const blocked = shouldBlockDuringExport(url);
            noteRequest(method, url, blocked);
            if (blocked) return new Response(null, { status: 204, statusText: 'No Content' });
        }
        const res = await origFetch.apply(this, args);
        try {
            if (!isIgnoredNetworkUrl(url) && res && !res.bodyUsed && typeof res.clone === 'function') {
                const reqBody = typeof args[1]?.body === 'string' ? args[1].body : '';
                const reqSig = method + ':' + url + (reqBody ? ':' + quickHash(reqBody) : '');                const ctype = ((res.headers && res.headers.get('content-type')) || '').toLowerCase();

                if (
                    ctype.includes('text/event-stream') ||
                    ctype.includes('ndjson') ||
                    (!ctype.includes('application/json') && /stream|generate|completion/i.test(url))
                ) {
                    captureSseStream(url, res);
                } else if (isApiCandidateUrl(url) || ctype.includes('application/json')) {
                    res.clone().text().then(txt => {
                        const t = (txt || '').trimStart();
                        if (t.startsWith('{') || t.startsWith('[')) {
                            recordPacket(url, JSON.parse(t), reqSig);
                        }
                    }).catch(() => {});
                }
            }
        } catch (e) {}
        return res;
    };

    const origOpen = XMLHttpRequest.prototype.open;
    const origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (m, url) {
        this._m = (m || 'GET').toUpperCase();
        this._u = url;
        return origOpen.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function (body) {
        const bodyStr = typeof body === 'string' ? body : '';
        if (isExporting) {
            const blocked = shouldBlockDuringExport(this._u || '');
            noteRequest(this._m || 'GET', this._u || '', blocked);
            if (blocked) { try { this.abort(); } catch (e) {} return; }
        }
        const reqSig = (this._m || 'GET') + ':' + (this._u || '') + (bodyStr ? ':' + quickHash(bodyStr) : '');
        this.addEventListener('load', function () {
            try {
                if (!this._u || !isApiCandidateUrl(this._u)) return;
                if (this.responseType === 'json' && this.response && typeof this.response === 'object') {
                    recordPacket(this._u, this.response, reqSig);
                    return;
                }
                if (!this.responseType || this.responseType === 'text') {
                    const txt = (this.responseText || '').trimStart();
                    if (txt.startsWith('{') || txt.startsWith('[')) {
                        recordPacket(this._u, JSON.parse(txt), reqSig);
                    }
                }
            } catch (e) {}
        });
        return origSend.apply(this, arguments);
    };

    const OrigWS = window.WebSocket;
    if (OrigWS) {
        window.WebSocket = function (url, protocols) {
            const ws = protocols !== undefined ? new OrigWS(url, protocols) : new OrigWS(url);
            try {
                const wsUrl = typeof url === 'string' ? url : String(url || '');
                ws.addEventListener('message', (ev) => {
                    try {
                        if (typeof ev.data === 'string') {
                            const t = ev.data.trimStart();
                            if (t.startsWith('{') || t.startsWith('[')) {
                                recordPacket('ws://' + wsUrl, JSON.parse(t));
                            }
                        }
                    } catch (e) {}
                });
            } catch (e) {}
            return ws;
        };
        window.WebSocket.prototype = OrigWS.prototype;
        window.WebSocket.CONNECTING = OrigWS.CONNECTING;
        window.WebSocket.OPEN = OrigWS.OPEN;
        window.WebSocket.CLOSING = OrigWS.CLOSING;
        window.WebSocket.CLOSED = OrigWS.CLOSED;
    }

    const origPushState = history.pushState;
    const origReplaceState = history.replaceState;
    history.pushState = function (...args) {
        const ret = origPushState.apply(this, args);
        setTimeout(checkUrlReset, 0);
        return ret;
    };
    history.replaceState = function (...args) {
        const ret = origReplaceState.apply(this, args);
        setTimeout(checkUrlReset, 0);
        return ret;
    };
    window.addEventListener('popstate', checkUrlReset);

    function getVisibleModals() {
        return Array.from(document.querySelectorAll('[role="dialog"], [aria-modal="true"]')).filter(el => {
            if (el.closest('[data-exporter-ui]')) return false;
            const style = window.getComputedStyle(el);
            return style.display !== 'none' && style.visibility !== 'hidden' && el.offsetHeight > 40;
        });
    }

    function getActiveScopeRoot() {
        if (!isChatPageCheck()) {
            const modals = getVisibleModals().filter(m => !isPaywallOrSiteModal(m));
            const largeModal = modals.find(m => m.offsetHeight > 300);
            if (largeModal) return largeModal;
        }
        return document.querySelector('main') || document.body;
    }

    function detectDomBubbleRole(el) {
        let cur = el;
        for (let depth = 0; depth < 6 && cur && cur !== document.body && cur.tagName !== 'MAIN'; depth++) {
            // Stop climbing once we reach a container holding multiple separate chat bubbles
            if (depth > 0 && cur.querySelectorAll('article, [data-message-id], [class*="prose"], [class*="markdown"]').length > 1) {
                break;
            }
            const attrRole = (
                cur.getAttribute?.('data-role') ||
                cur.getAttribute?.('data-author-role') ||
                cur.getAttribute?.('data-sender') ||
                ''
            ).toLowerCase();
            if (attrRole === 'user' || attrRole === 'human' || cur.getAttribute?.('data-is-user') === 'true') return 'user';
            if (attrRole === 'assistant' || attrRole === 'bot' || attrRole === 'ai' || attrRole === 'model' || cur.getAttribute?.('data-is-bot') === 'true') return 'assistant';

            const cls = (typeof cur.className === 'string' ? cur.className : '').toLowerCase();
            if (/\b(user-message|human-message|sender-user)\b/.test(cls)) return 'user';
            if (/\b(assistant-message|bot-message|ai-message|sender-bot)\b/.test(cls)) return 'assistant';

            const inner = cur.innerText || '';
            if (/\bGive Feedback\b/i.test(inner) || cur.querySelector?.('button[aria-label*="regenerate" i], button[aria-label*="feedback" i]')) {
                return 'assistant';
            }
            if (/\b(ml-auto|justify-end|self-end)\b/.test(cls)) {
                return 'user';
            }
            cur = cur.parentElement;
        }
        const selfTxt = (el.innerText || '').trim();
        if (/^(?:[^\n]{2,80}\n)?\s*📅/.test(selfTxt) && /🎯/.test(selfTxt)) return 'assistant';
        return 'unknown';
    }

    function cleanDomMessageText(rawTxt) {
        return (rawTxt || '')
            .replace(/\n*\s*Give Feedback\s*$/i, '')
            .replace(/\n*\s*(?:Copy|Edit|Regenerate|Delete)\s*$/i, '')
            .trim();
    }

    function harvestDomChatMessages() {
        if (!isChatPageCheck()) return;
        const candidates = Array.from(document.querySelectorAll('article, [data-message-id], [class*="message"], [class*="prose"], [class*="markdown"], [data-role]'));
        for (const el of candidates) {
            if (el.closest('[data-exporter-ui], header, nav')) continue;
            if (el.querySelector('textarea, input, nav')) continue;
            if (el.querySelectorAll('article, [data-message-id], [class*="prose"], [class*="markdown"]').length > 1) continue;
            const childRich = el.querySelector('article, [data-message-id], [class*="prose"], [class*="markdown"]');
            if (childRich && (childRich.innerText || '').trim().length > 45) continue;

            const txt = cleanDomMessageText(el.innerText || '');
            if (
                txt.length > 45 &&
                !/Everything the AI generates is fictional|Write how the story continues|⬇ Full Export|⬇ AID Export|⬇ CAI Export|⬇ JAI Export|⬇ DG Export/i.test(txt)
            ) {
                const role = detectDomBubbleRole(el);
                store.domMessages.add(txt);
                const key = quickHash(txt);
                if (!store.domTurnMap.has(key)) {
                    const entry = { role, text: txt };
                    store.domTurnMap.set(key, entry);
                    store.domChatTurns.push(entry);
                } else if (role !== 'unknown' && store.domTurnMap.get(key).role === 'unknown') {
                    store.domTurnMap.get(key).role = role;
                }
            }
        }
    }

    function harvestDomImages(scopeRoot) {
        if (!scopeRoot) return [];
        const imgs = Array.from(scopeRoot.querySelectorAll('img')).filter(i => {
            if (i.closest('[data-exporter-ui]')) return false;
            if (!i.src || !i.src.startsWith('http')) return false;
            const low = i.src.toLowerCase();
            if (low.includes('/users/') || low.includes('profile-badges/') || low.includes('image-cdn/users/')) return false;
            if (i.complete && i.naturalWidth > 0) return i.naturalWidth > 64;
            const rect = i.getBoundingClientRect();
            return i.width > 64 || rect.width > 48 || /image-cdn\/(characters|lore-images|scenarios|html-images)/i.test(low);
        });

        const urls = [];
        for (const i of imgs) {
            addResolvedImage(i.alt || store.detectedTitle || 'DOM Image', i.src);
            urls.push(sanitizeRecordedUrl(i.src));
        }
        return Array.from(new Set(urls));
    }

    function scrapeActiveView() {
        harvestDomChatMessages();
        const scopeRoot = getActiveScopeRoot() || document.body;
        const imgs = harvestDomImages(scopeRoot);

        const inputs = Array.from(scopeRoot.querySelectorAll('input'))
            .filter(i => i.type !== 'hidden' && i.type !== 'file' && !i.closest('[data-exporter-ui]'))
            .map((el, idx) => ({
                label: el.placeholder || el.name || el.getAttribute('aria-label') || `input_${idx}`,
                value: el.value
            }));

        const textareas = Array.from(scopeRoot.querySelectorAll('textarea'))
            .filter(t => !t.closest('[data-exporter-ui]'))
            .map((el, idx) => ({
                label: el.placeholder || el.name || el.getAttribute('aria-label') || `textarea_${idx}`,
                value: el.value
            }));

        const richEditors = Array.from(scopeRoot.querySelectorAll('[contenteditable="true"], .ql-editor, .ProseMirror'))
            .filter(el => !el.closest('[data-exporter-ui]') && (el.innerText || '').trim().length > 20)
            .map((el, idx) => ({
                label: el.getAttribute('aria-label') || el.getAttribute('data-placeholder') || `rich_editor_${idx}`,
                value: (el.innerText || '').trim()
            }));

        // Capture scenario/character root fields from Customize/Edit page form inputs.
        const allFormFields = [...inputs, ...textareas, ...richEditors];
        for (const f of allFormFields) {
            const lbl = (f.label || '').toString().toLowerCase().replace(/[^a-z0-9]+/g, '');
            const val = typeof f.value === 'string' ? f.value : String(f.value || '');
            if (!val.trim()) continue;
            for (const key of SCENARIO_ROOT_KEYS) {
                const normKey = key.replace(/_/g, '');
                if (lbl === normKey || lbl.includes(normKey) || normKey.includes(lbl)) {
                    mergeScenarioRootField(key, val, 'form:' + f.label);
                    break;
                }
            }
        }

        return {
            rawText: scopeRoot ? (scopeRoot.innerText || '') : '',
            images: imgs,
            inputs,
            textareas,
            richEditors
        };
    }

    async function closeVisibleModal(modal, sleep) {
        if (!modal) return;
        const closeBtn =
            modal.querySelector('button[aria-label*="close" i], button[class*="close" i], [data-dismiss]') ||
            Array.from(modal.querySelectorAll('button')).find(b => /^[×✕]$/.test((b.innerText || '').trim()));
        if (closeBtn) {
            safeClick(closeBtn, 'modal-close');
            await sleep(120);
        }
        if (document.body.contains(modal) && !DRY_RUN) {
            try {
                document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
            } catch (e) {}
            await sleep(120);
        }
    }

    function isSafeInteractiveElement(el) {
        if (!el || el.closest('header, nav, [data-exporter-ui], a, [class*="comment" i], [class*="similar" i], [class*="recommend" i]')) {
            return false;
        }
        if (el.getAttribute('aria-haspopup') === 'menu') return false;
        if (el.getAttribute('aria-expanded') === 'true' || el.getAttribute('data-state') === 'open') return false;
        return true;
    }

    async function harvestIndexedDB() {
        const targetId = getTargetEntityId();
        if (!targetId || typeof indexedDB === "undefined" || typeof indexedDB.databases !== "function") return;
        let databases = [];
        try { databases = await indexedDB.databases(); } catch (e) { return; }
        for (const dbInfo of databases) {
            if (!dbInfo || !dbInfo.name) continue;
            await new Promise(resolve => {
                let settled = false;
                const finish = db => {
                    if (settled) return;
                    settled = true;
                    try { if (db) db.close(); } catch (e) {}
                    resolve();
                };
                let request;
                try { request = indexedDB.open(dbInfo.name); } catch (e) { finish(); return; }
                request.onerror = () => finish();
                request.onblocked = () => finish();
                request.onsuccess = () => {
                    const db = request.result, names = Array.from(db.objectStoreNames || []);
                    if (!names.length) { finish(db); return; }
                    let pending = names.length;
                    const storeDone = () => { if (--pending <= 0) finish(db); };
                    for (const storeName of names) {
                        try {
                            const tx = db.transaction(storeName, "readonly");
                            const cursorRequest = tx.objectStore(storeName).openCursor();
                            let scanned = 0, done = false;
                            const finishStore = () => { if (!done) { done = true; storeDone(); } };
                            cursorRequest.onsuccess = () => {
                                const cursor = cursorRequest.result;
                                if (!cursor) { finishStore(); return; }
                                scanned++;
                                try {
                                    let value = cursor.value;
                                    if (typeof value === "string" && /^[\s]*[\[{]/.test(value)) {
                                        try { value = JSON.parse(value); } catch (e) {}
                                    }
                                    if (value && typeof value === "object") {
                                        const serialized = JSON.stringify(value);
                                        if (serialized && serialized.length <= 5 * 1024 * 1024
                                            && serialized.toLowerCase().includes(targetId)) {
                                            recordPacket("idb://" + dbInfo.name + "/" + storeName + "/" + scanned, value);
                                        }
                                    }
                                } catch (e) {}
                                if (scanned >= 5000) { finishStore(); return; }
                                try { cursor.continue(); } catch (e) { finishStore(); }
                            };
                            cursorRequest.onerror = finishStore;
                            tx.onabort = finishStore;
                            tx.onerror = finishStore;
                        } catch (e) { storeDone(); }
                    }
                };
            });
        }
    }

    async function expandVisibleToggles(scopeRoot, sleep) {
        for (const det of Array.from(scopeRoot.querySelectorAll("details:not([open])"))) {
            if (det.closest("[data-exporter-ui], header, nav, [class*='comment' i]")) continue;
            if (!ENABLE_EXPLORATORY_CLICKS) {
                logClick(det, 'expander', 'disabled-by-master-switch');
                continue;
            }
            if (DRY_RUN) {
                logClick(det, 'expander', 'dry-run');
                continue;
            }
            det.open = true;
            logClick(det, 'expander', 'opened');
        }
        const expandButtons = Array.from(scopeRoot.querySelectorAll("button, [role='button'], [aria-expanded='false'], summary, .ql-spoiler-true"));
        for (const el of expandButtons) {
            if (store.clickedElements.has(el) || !isSafeInteractiveElement(el)) continue;
            if (el.closest("[class*='comment' i]") || el.getBoundingClientRect().top < 170) continue;
            const txt = (el.innerText || el.textContent || "").replace(/[⌄⌃›‹▼▲▶◀\n\r]+/g, " ").trim();
            const isAriaCollapsed = el.getAttribute("aria-expanded") === "false" && txt.length > 0 && txt.length < 60;
            if (
                isAriaCollapsed ||
                /^(show more|read more|see more|more details|load more|view all|show all|lore|lore pieces?|characters?|locations?|factions?|rules?|monsters?|items?|world|story cards?|spoilers?|character definition|personality|scenario|first message|example dialogs?|lorebook|introduction|backstory|definition)(\s*\(\d+\))?$/i.test(txt) ||
                el.classList.contains("ql-spoiler-true")
            ) {
                store.clickedElements.add(el);
                safeClick(el, 'expander');
                await sleep(140);
            }
        }
    }

    async function scrollSinglePass(scroller, scopeRoot, isChatPage, label, statusCallback, sleep) {
        // Re-read scrollHeight on every iteration: expanding lore/details can
        // increase the page height while the scan is in progress. A one-time
        // snapshot here silently skips the newly revealed lower sections.
        const maxScrollLimit = 45000;
        const step = Math.max(450, Math.floor(window.innerHeight * 0.85));
        for (let y = 0; y <= Math.min(scroller.scrollHeight, maxScrollLimit); y += step) {
            const maxScroll = Math.min(scroller.scrollHeight, maxScrollLimit);
            scroller.scrollTo({ top: y, behavior: "instant" });
            if (!isChatPage) await expandVisibleToggles(scopeRoot, sleep);
            harvestDomChatMessages();
            harvestDomImages(scopeRoot);
            const cHdr = Array.from(scopeRoot.querySelectorAll("h1, h2, h3, h4")).find(h =>
                !h.closest("[data-exporter-ui]") && /^Comments(\s*\(\d+\))?$/i.test((h.innerText || "").trim())
            );
            if (cHdr && cHdr.getBoundingClientRect().top >= 0 && cHdr.getBoundingClientRect().top < window.innerHeight) break;
            if (statusCallback) statusCallback(`⏳ ${label} (${Math.min(100, Math.round((y / (maxScroll || 1)) * 100))}%)...`);
            await sleep(200);
        }
    }

    // Lightweight readiness poll for tab content. Resolves early once the DOM
    // content stabilizes, with a safe ~800ms timeout fallback. Avoids deep or
    // repeated DOM rescans and never polls while exporting.
    async function waitForTabContentReady(sleep) {
        const maxPolls = 30, pollMs = 100;
        let previousSignal = null, stablePolls = 0;
        for (let i = 0; i < maxPolls; i++) {
            await sleep(pollMs);
            let signal = 0;
            try {
                const root = getActiveScopeRoot() || document.body;
                signal += root && root.innerText ? root.innerText.length : 0;
                const fields = document.querySelectorAll('textarea, input:not([type="hidden"]), [contenteditable="true"], .ql-editor, .ProseMirror');
                signal += fields.length * 17;
                for (const field of fields) {
                    if (field.closest && field.closest('[data-exporter-ui]')) continue;
                    signal += (typeof field.value === 'string' ? field.value : (field.innerText || '')).length;
                }
            } catch (e) {}
            if (signal === previousSignal) stablePolls++;
            else stablePolls = 0;
            previousSignal = signal;
            if (stablePolls >= 3) return;
        }
    }

    // Merge a single snapshot field (rawText): keep the most useful non-empty text,
    // never replace informative content with shorter/empty content, and avoid
    // uncontrolled concatenation of repeated snapshots.
    function mergeTabsRawText(prev, snap) {
        const p = (prev || '').toString();
        const s = (snap || '').toString();
        if (!s.trim()) return p;
        if (!p.trim()) return s;
        return s.length >= p.length ? s : p;
    }

    // Merge image records (URL strings) independently: preserve unique URLs,
    // deduplicate by stable identifier (the resolved URL), never discard images
    // because another snapshot has longer rawText.
    function mergeTabsImages(prev, snap) {
        const set = new Set((prev || []).filter(Boolean));
        for (const url of (snap || [])) {
            if (url) set.add(url);
        }
        return Array.from(set);
    }

    // Merge field records ({label, value}) independently for inputs, textareas,
    // and richEditors: preserve useful values, distinguish genuinely different
    // fields by label, and avoid duplicating the same field across captures.
    function mergeTabsFieldRecords(prev, snap) {
        const map = new Map();
        const isPositional = label => /^(?:input|textarea|rich_editor)_\d+$/i.test(label.trim());
        const keyFor = record => {
            const label = record.label.trim().toLowerCase().replace(/\s+/g, ' ');
            return isPositional(label) ? label + "::" + String(record.value || '').trim() : label;
        };
        for (const record of (prev || [])) {
            if (record && typeof record.label === 'string' && record.label.trim()) map.set(keyFor(record), { ...record });
        }
        for (const record of (snap || [])) {
            if (!record || typeof record.label !== 'string' || !record.label.trim()) continue;
            const key = keyFor(record), existing = map.get(key);
            if (!existing) { map.set(key, { ...record }); continue; }
            const oldValue = String(existing.value || '').trim(), newValue = String(record.value || '').trim();
            if (!oldValue && newValue) existing.value = record.value;
            else if (newValue && newValue.includes(oldValue)) existing.value = record.value;
            // Keep the first value when same-label captures conflict.
        }
        return Array.from(map.values());
    }


    function getScenarioEditorTabs(tabOrder) {
        if (!ENABLE_AUTO_OPEN_HYDRATION || !isScenarioOrEntityPage()) return [];
        const names = new Set((tabOrder || []).map(name => String(name).trim().replace(/\s+/g, " ").toLowerCase()));
        // A scenario editor has a recognizable content-tab group. Generic site
        // navigation (including Settings/Layout/Style) is never enough to activate clicks.
        const scenarioLabels = new Set(["details", "plot", "story", "characters", "roles", "lore", "lorebook", "story cards", "locations", "world", "opening"]);
        const scope = document.querySelector("main") || document.body;
        const candidates = Array.from(scope.querySelectorAll("button, [role='tab']")).filter(el => {
            if (!el || el.closest(NON_LORE_CONTAINER_SELECTOR.replace(", [role='tablist']", "") + ", a") ||
                el.getBoundingClientRect().top >= 240) return false;
            if (el.disabled || el.getAttribute("aria-disabled") === "true" || el.getAttribute("aria-haspopup")) return false;
            const label = String(el.innerText || el.textContent || "").trim().replace(/\s+/g, " ").toLowerCase();
            if (!names.has(label) || PAYWALL_OR_CHECKOUT_WORDS.test(label)) return false;
            if (el.getAttribute("role") === "tab" || el.closest("[role='tablist']") ||
                el.hasAttribute("aria-controls") || el.hasAttribute("aria-selected")) return true;
            if (el.tagName !== "BUTTON" || !el.parentElement) return false;
            const siblingLabels = Array.from(el.parentElement.querySelectorAll(":scope > button, :scope > [role='tab']"))
                .map(node => String(node.innerText || node.textContent || "").trim().replace(/\s+/g, " ").toLowerCase());
            return siblingLabels.filter(value => scenarioLabels.has(value)).length >= 2;
        });
        // Validate each tab group independently. Never combine a "Story" control
        // from page content with "Settings" from the site's global navigation.
        const groups = new Map();
        for (const el of candidates) {
            const group = el.closest("[role='tablist']") || el.parentElement;
            if (!group) continue;
            if (!groups.has(group)) groups.set(group, []);
            groups.get(group).push(el);
        }
        const valid = [];
        for (const group of groups.values()) {
            const isAriaTablist = group.getAttribute?.("role") === "tablist" ||
                group.some?.(el => el.getAttribute?.("role") === "tab" || el.hasAttribute?.("aria-controls") || el.hasAttribute?.("aria-selected"));
            const labels = group.map(el => String(el.innerText || el.textContent || "").trim().replace(/\s+/g, " ").toLowerCase());
            const distinctScenarioCount = new Set(labels.filter(label => scenarioLabels.has(label))).size;
            if (new Set(labels).size < 2) continue;
            if (isAriaTablist ? distinctScenarioCount < 1 : distinctScenarioCount < 2) continue;
            valid.push(...group);
        }
        const byName = new Map();
        for (const el of valid) {
            const label = String(el.innerText || el.textContent || "").trim().replace(/\s+/g, " ").toLowerCase();
            if (!byName.has(label)) byName.set(label, el);
        }
        return (tabOrder || []).map(name => byName.get(String(name).trim().replace(/\s+/g, " ").toLowerCase())).filter(Boolean);
    }

    async function autoScrollAndOpenEntries(statusCallback) {
        const sleep = ms => new Promise(r => setTimeout(r, ms));
        const isChatPage = isChatPageCheck();
        exportStartPathname = window.location.pathname;
        await harvestIndexedDB();

        // Check if we are on a multi-tab Scenario Creator/Editor (Details | Plot | Story | Characters | Lore | ... | Advanced)
        const tabOrder = ["Details", "Plot", "Story", "Characters", "Roles", "Lore", "Lorebook", "Script", "Story Cards", "Locations", "World", "Rules", "Style", "Opening", "Settings", "Advanced"];
        const foundTabs = (ENABLE_AUTO_OPEN_HYDRATION && isScenarioOrEntityPage()) ? getScenarioEditorTabs(tabOrder) : [];

        // Never navigate scenario tabs underneath an already-open site dialog/paywall.
        if (!isChatPage && foundTabs.length >= 2 && getVisibleModals().length === 0) {
            const pageScroller = document.scrollingElement || document.documentElement;
            for (const tab of foundTabs) {
                if (didRouteDrift()) {
                    store.warnings.push('Stopped scenario tab navigation because page route changed unexpectedly.');
                    break;
                }
                if (hasOpenPaywallModal()) {
                    store.warnings.push('Stopped scenario tab navigation because a subscription/paywall modal opened.');
                    break;
                }
                const tabName = (tab.innerText || "").trim();
                // Preserve any modal the user already had open (including site settings
                // and layout dialogs). Only dialogs created by this tab's scenario
                // interaction may be inspected/closed by the exporter.
                const modalsBeforeTab = new Set(getVisibleModals());
                if (!safeClick(tab, 'tab')) continue;

                // Wait for dynamically loaded tab content to settle before capturing.
                // The readiness helper owns the entire bounded (~800ms) wait and exits
                // early once content stabilizes; no separate fixed delay precedes it.
                await waitForTabContentReady(sleep);
                pageScroller.scrollTo({ top: 0, behavior: "instant" });
                await scrollSinglePass(pageScroller, document.body, false, tabName, statusCallback, sleep);
                if (SITE.name === "FictionLab" && /^Lore$/i.test(tabName)) {
                    await hydrateFictionLabLoreTab(sleep, statusCallback);
                }
                if (SITE.name === "AIDungeon" && /^Story Cards?$/i.test(tabName)) {
                    await hydratePlatformAccordionTab(SITE.name, tabName, sleep, statusCallback);
                }
                if (SITE.name === "DreamGen" && /^(Roles?|Characters?|World|Lore)$/i.test(tabName)) {
                    await hydratePlatformAccordionTab(SITE.name, tabName, sleep, statusCallback);
                }
                if (SITE.name === "JanitorAI" && /^(Lorebook|Script)$/i.test(tabName)) {
                    await hydratePlatformAccordionTab(SITE.name, tabName, sleep, statusCallback);
                }
                // Capture the tab's actual content and structure without replacing prior data.
                const snap = scrapeActiveView();
                const hasContent = snap.rawText && snap.rawText.trim().length > 0
                    || snap.images && snap.images.length > 0
                    || snap.inputs && snap.inputs.length > 0
                    || snap.textareas && snap.textareas.length > 0
                    || snap.richEditors && snap.richEditors.length > 0;
                if (hasContent && !store.tabsData[tabName]) {
                    store.tabsData[tabName] = snap;
                } else if (hasContent) {
                    // Field-wise merge: combine useful information from multiple
                    // snapshots instead of choosing one entire snapshot based on
                    // rawText length. Never overwrite with empty/incomplete data.
                    const prev = store.tabsData[tabName];
                    store.tabsData[tabName] = {
                        rawText: mergeTabsRawText(prev.rawText, snap.rawText),
                        images: mergeTabsImages(prev.images, snap.images),
                        inputs: mergeTabsFieldRecords(prev.inputs, snap.inputs),
                        textareas: mergeTabsFieldRecords(prev.textareas, snap.textareas),
                        richEditors: mergeTabsFieldRecords(prev.richEditors, snap.richEditors)
                    };
                }
                // FIX: Wire only newly opened scenario modal content into store.openedModalLore.
                // Never tap the close button on a pre-existing site settings/layout dialog.
                for (const modal of getVisibleModals().filter(candidate => !modalsBeforeTab.has(candidate))) {
                    if (isPaywallOrSiteModal(modal)) {
                        store.warnings.push('Skipped closing/extracting subscription/paywall modal on tab: ' + tabName);
                        continue;
                    }
                    const modalText = (modal.innerText || '').trim();
                    if (modalText.length > 100 && !store.seenModalTexts.has(modalText)) {
                        store.seenModalTexts.add(modalText);
                        store.openedModalLore.push({
                            title: tabName + ' Modal',
                            content: modalText,
                            timestamp: Date.now()
                        });
                    }
                    await closeVisibleModal(modal, sleep);
                }
            }
            await harvestIndexedDB();
            return;
        }

        // Standard single-page / modal / chat scan
        const scopeRoot = getActiveScopeRoot() || document.body;
        const isModalScoped = !isChatPage && scopeRoot.matches && scopeRoot.matches("[role='dialog'], [aria-modal='true']");
        let primaryScroller = document.scrollingElement || document.documentElement;
        if (isModalScoped) {
            const p = scopeRoot.parentElement;
            if (p && p !== document.body && window.getComputedStyle(p).position === "fixed" && p.scrollHeight > p.clientHeight + 80) primaryScroller = p;
            else if (scopeRoot.scrollHeight > scopeRoot.clientHeight + 80) primaryScroller = scopeRoot;
        }

        await scrollSinglePass(primaryScroller, scopeRoot, isChatPage, "Scanning", statusCallback, sleep);
        if (isChatPage) {
            primaryScroller.scrollTo({ top: primaryScroller.scrollHeight, behavior: "instant" });
            harvestDomChatMessages();
            await paginateChatHistoryUpward(SITE.name, sleep, statusCallback);
            primaryScroller.scrollTo({ top: primaryScroller.scrollHeight, behavior: "instant" });
            harvestDomChatMessages();
        }
        if (SITE.name === "JanitorAI" && !isChatPage && ENABLE_AUTO_OPEN_HYDRATION && isScenarioOrEntityPage()) {
            const hasExplicitLorebook = Boolean(document.querySelector("[class*='lorebook' i], [data-testid*='lorebook' i], [class*='lore-entry' i], [data-testid*='lore-entry' i]"));
            const hasExplicitScript = Boolean(document.querySelector("[class*='script-entry' i], [data-testid*='script-entry' i], [data-testid*='script-card' i]"));
            if (hasExplicitLorebook) await hydratePlatformAccordionTab(SITE.name, "Lorebook", sleep, statusCallback);
            if (hasExplicitScript) await hydratePlatformAccordionTab(SITE.name, "Script", sleep, statusCallback);
        }
        // FIX: Wire modal content extraction into store.openedModalLore
        for (const modal of getVisibleModals()) {
            if (isPaywallOrSiteModal(modal)) continue;
            const modalText = (modal.innerText || '').trim();
            if (modalText.length > 100 && !store.seenModalTexts.has(modalText)) {
                store.seenModalTexts.add(modalText);
                store.openedModalLore.push({
                    title: 'Modal Content',
                    content: modalText,
                    timestamp: Date.now()
                });
            }
            // A modal present on a single-page scan may belong to the website
            // (subscription, payment, settings, layout). Read it if useful, but
            // never close or dismiss it: this scan did not create it.
        }
        await harvestIndexedDB();
    }

    // FictionLab's Lore tab exposes category-filtered card previews. IndexedDB can
    // contain only the first page, so hydrate remaining cards through their detail
    // panels without changing the normal scan path used by other platforms.
    const FICTIONLAB_LORE_CATEGORIES = [
        "Character", "Location", "Faction", "Item", "Rule", "Lore",
        "Secret", "Monster", "Starts", "Event", "Intimacy"
    ];

    function normalizeLoreIdentity(value) {
        return String(value || "").trim().toLocaleLowerCase().replace(/\s+/g, " ");
    }

    function upsertHydratedLoreEntry(entry) {
        if (!entry || typeof entry !== "object") return null;
        const title = String(entry.name || entry.title || "").trim();
        const category = String(entry.category || "").trim();
        if (!title || !category) return null;
        const identity = normalizeLoreIdentity(category) + "::" + normalizeLoreIdentity(title);
        let existingKey = Object.keys(store.fullLoreAndCharacters).find(key => {
            const current = store.fullLoreAndCharacters[key];
            return current && normalizeLoreIdentity(current.category) + "::" +
                normalizeLoreIdentity(current.name || current.title) === identity;
        });
        const key = existingKey || ("fictionlab::" + identity);
        const previous = existingKey ? store.fullLoreAndCharacters[existingKey] : {};
        const merged = { ...previous, ...entry, name: title, title, category };
        for (const field of ["description", "content", "triggers", "imageUrl"]) {
            const oldValue = previous[field], newValue = entry[field];
            if (Array.isArray(oldValue) || Array.isArray(newValue)) {
                const values = [...(Array.isArray(oldValue) ? oldValue : oldValue ? [oldValue] : []),
                    ...(Array.isArray(newValue) ? newValue : newValue ? [newValue] : [])];
                merged[field] = Array.from(new Set(values.map(v => String(v).trim()).filter(Boolean)));
            } else if (typeof oldValue === "string" && typeof newValue === "string") {
                merged[field] = newValue.length >= oldValue.length ? newValue : oldValue;
            } else if (oldValue && !newValue) {
                merged[field] = oldValue;
            }
        }
        store.fullLoreAndCharacters[key] = merged;
        return merged;
    }

    function extractFictionLabLoreEntry(modal, fallbackCategory) {
        if (!modal || isPaywallOrSiteModal(modal)) return null;
        const text = (modal.innerText || modal.textContent || "").trim();
        const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
        const heading = modal.querySelector("h1, h2, h3, [data-testid*='title' i], [class*='title' i]");
        const title = String(
            (heading && (heading.innerText || heading.textContent)) ||
            (modal.querySelector("input[name*='name' i], input[placeholder*='name' i]") || {}).value ||
            lines[0] || ""
        ).trim();
        const readLabel = (labels) => {
            const escaped = labels.join("|");
            const re = new RegExp("^(?:" + escaped + ")\\s*[:：]\\s*(.*)$", "i");
            const start = lines.findIndex(line => re.test(line));
            if (start < 0) return "";
            const first = lines[start].match(re)?.[1] || "";
            const following = [];
            for (let i = start + 1; i < lines.length; i++) {
                if (/^(?:category|type|triggers?|keys?|description|content|entry|image)\s*[:：]/i.test(lines[i])) break;
                following.push(lines[i]);
            }
            return [first, ...following].filter(Boolean).join("\n").trim();
        };
        const category = readLabel(["category", "type"]) || fallbackCategory || "";
        const triggersText = readLabel(["triggers?", "keys?"]);
        const description = readLabel(["description", "content", "entry"]) ||
            (heading ? lines.slice(Math.max(1, lines.indexOf(String(heading.innerText || heading.textContent).trim()) + 1)).join("\n") : lines.slice(1).join("\n"));
        const images = Array.from(modal.querySelectorAll("img")).map(img =>
            resolveCdnUrl(img.currentSrc || img.src || img.getAttribute("src") || "", "image")
        ).filter(Boolean);
        const imageUrl = images[0] || "";
        if (!title) return null;
        if (imageUrl) addResolvedImage(title, imageUrl, "image", category || fallbackCategory);
        return {
            name: title,
            title,
            category: String(category).trim(),
            triggers: triggersText ? triggersText.split(/[,;\n]/).map(v => v.trim()).filter(Boolean) : [],
            description: description.trim(),
            content: description.trim(),
            imageUrl,
            source: "fictionlab-lore-modal"
        };
    }

    function getFictionLabLoreCardTitle(card) {
        if (!card) return "";
        const titleEl = card.querySelector("h1, h2, h3, h4, [data-title], [class*='title' i]");
        const raw = titleEl
            ? (titleEl.getAttribute("data-title") || titleEl.innerText || titleEl.textContent || "")
            : (card.getAttribute("data-title") || card.getAttribute("aria-label") || (card.innerText || card.textContent || "").split(/\r?\n/)[0]);
        return String(raw || "").trim().replace(/\s+/g, " ");
    }

    function hasFictionLabLoreCardStructure(node, title, text) {
        if (!node) return false;
        const cls = (typeof node.className === 'string' ? node.className : '');
        const testId = String(node.getAttribute?.('data-testid') || '');
        if (/(?:lore|story-?card|entry)/i.test(testId + ' ' + cls)) return true;
        if (node.querySelector?.("h1, h2, h3, h4, [data-title], [class*='title' i]")) return true;
        if (node.querySelector?.("img")) return true;
        const tag = String(node.tagName || '').toLowerCase();
        if (tag === 'article' || /card/i.test(cls)) return text.length >= title.length + 4;
        const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
        if (lines.length >= 2) {
            const firstMatch = FICTIONLAB_LORE_CATEGORIES.some(cat =>
                lines.some(line => normalizeLoreIdentity(line) === normalizeLoreIdentity(cat))
            );
            if (firstMatch || text.length > title.length + 12) return true;
        }
        return false;
    }

    function getFictionLabLoreCards(scope) {
        if (!scope) return [];
        const selectors = "article, [data-testid*='lore' i], [class*='lore-card' i], [class*='card' i], button, [role='button'], [tabindex='0']";
        const nodes = Array.from(scope.querySelectorAll(selectors));
        return nodes.filter(node => {
            if (!node) return false;
            if (node.closest?.(NON_LORE_CONTAINER_SELECTOR)) return false;
            if (node.matches?.("a, input, select, textarea, [aria-haspopup], [data-dismiss]")) return false;
            if (node.closest?.("a")) return false;
            if (node.disabled || node.getAttribute?.("aria-disabled") === "true") return false;
            if (node.getAttribute?.("type") === "submit") return false;
            const rect = node.getBoundingClientRect();
            if (rect.width < 40 || rect.height < 28) return false;
            const title = getFictionLabLoreCardTitle(node);
            const text = (node.innerText || node.textContent || "").trim();
            if (!title || title.length < 2 || title.length > 140 || text.length < title.length || text.length > 5000) return false;
            if (FICTIONLAB_LORE_CATEGORIES.some(category => normalizeLoreIdentity(category) === normalizeLoreIdentity(title))) return false;
            const conciseText = text.replace(/\s+/g, ' ').trim();
            const ariaLabel = String(node.getAttribute?.('aria-label') || '').trim();
            if (GENERIC_NON_LORE_BUTTON_WORDS.test(title) || GENERIC_NON_LORE_BUTTON_WORDS.test(conciseText) || GENERIC_NON_LORE_BUTTON_WORDS.test(ariaLabel)) return false;
            if (PAYWALL_OR_CHECKOUT_WORDS.test(title) || PAYWALL_OR_CHECKOUT_WORDS.test(ariaLabel) || (conciseText.length <= 180 && PAYWALL_OR_CHECKOUT_WORDS.test(conciseText))) return false;
            if (!hasFictionLabLoreCardStructure(node, title, text)) return false;
            // Prefer the smallest card-like clickable node to avoid clicking its list/container ancestor.
            return !Array.from(node.children || []).some(child =>
                child.matches && child.matches(selectors) && getFictionLabLoreCardTitle(child)
            );
        });
    }

    function getFictionLabLoreScrollContainer(card) {
        let node = card && card.parentElement;
        while (node && node !== document.body) {
            if (node.scrollHeight > node.clientHeight + 60) {
                const style = window.getComputedStyle(node);
                if (/(auto|scroll)/.test((style.overflowY || "") + " " + (style.overflow || ""))) return node;
            }
            node = node.parentElement;
        }
        return document.scrollingElement || document.documentElement;
    }

    function getFictionLabLorePanels() {
        const selectors = '[role="dialog"], [aria-modal="true"], aside[class*="drawer" i], [class*="drawer"][data-state="open"]';
        return Array.from(document.querySelectorAll(selectors)).filter(panel => {
            if (panel.closest("[data-exporter-ui]")) return false;
            const style = window.getComputedStyle(panel);
            return style.display !== "none" && style.visibility !== "hidden" && panel.offsetHeight > 40;
        });
    }

    async function waitForFictionLabLorePanel(previousPanels, sleep) {
        for (let i = 0; i < 24; i++) {
            const panels = getFictionLabLorePanels();
            const fresh = panels.find(panel => !previousPanels.includes(panel));
            if (fresh) return fresh;
            await sleep(100);
        }
        return null;
    }

    async function hydrateFictionLabLoreTab(sleep, statusCallback) {
        if (SITE.name !== "FictionLab" || !ENABLE_AUTO_OPEN_HYDRATION || !isScenarioOrEntityPage()) return;
        if (didRouteDrift()) {
            store.warnings.push("Skipped FictionLab lore hydration because page route changed.");
            return;
        }
        if (hasOpenPaywallModal()) {
            store.warnings.push("Skipped FictionLab lore hydration because a subscription/paywall modal is open.");
            if (statusCallback) statusCallback("⏳ Lore skipped (modal open)");
            return;
        }
        const processed = new Set();
        const processedElements = new WeakSet();
        const pageScroller = document.scrollingElement || document.documentElement;
        let totalHydrated = 0;
        for (const category of FICTIONLAB_LORE_CATEGORIES) {
            if (hasOpenPaywallModal()) {
                store.warnings.push("Stopped FictionLab lore hydration because a subscription/paywall modal opened.");
                if (statusCallback) statusCallback("⏳ Lore paused (paywall detected)");
                return;
            }
            const loreScope = document.querySelector("main") || document.body;
            const filter = Array.from(loreScope.querySelectorAll("button, [role='button'], [role='tab'], [role='option']"))
                .find(el => !el.closest(NON_LORE_CONTAINER_SELECTOR) &&
                    normalizeLoreIdentity(el.innerText || el.textContent) === normalizeLoreIdentity(category));
            if (!filter) continue;
            if (!safeClick(filter, 'lore-filter')) continue;
            if (statusCallback) statusCallback("⏳ FictionLab Lore: " + category + "...");
            await sleep(180);
            if (hasOpenPaywallModal()) {
                store.warnings.push("Stopped FictionLab lore hydration after filter click opened a subscription/paywall modal.");
                if (statusCallback) statusCallback("⏳ Lore paused (paywall detected)");
                return;
            }

            let scrollContainer = pageScroller;
            let y = 0, stableBottomPasses = 0, openedInCategory = 0, consecutiveMisses = 0;
            const maxPasses = 1200;
            for (let pass = 0; pass < maxPasses; pass++) {
                if (didRouteDrift()) {
                    store.warnings.push("Stopped FictionLab lore hydration because page route changed.");
                    return;
                }
                if (hasOpenPaywallModal()) {
                    store.warnings.push("Stopped FictionLab lore hydration because a subscription/paywall modal opened during category " + category + ".");
                    if (statusCallback) statusCallback("⏳ Lore paused (paywall detected)");
                    return;
                }
                const scope = document.querySelector("main") || document.body;
                const cards = getFictionLabLoreCards(scope);
                if (cards.length) scrollContainer = getFictionLabLoreScrollContainer(cards[0]);
                const card = cards.find(candidate => {
                    if (processedElements.has(candidate)) return false;
                    const title = getFictionLabLoreCardTitle(candidate);
                    const identity = normalizeLoreIdentity(category) + "::" + normalizeLoreIdentity(title);
                    return title && !processed.has(identity) && !Object.values(store.fullLoreAndCharacters).some(item =>
                        item && normalizeLoreIdentity(item.category) + "::" +
                        normalizeLoreIdentity(item.name || item.title) === identity
                    );
                });

                if (card) {
                    const title = getFictionLabLoreCardTitle(card);
                    const identity = normalizeLoreIdentity(category) + "::" + normalizeLoreIdentity(title);
                    processed.add(identity);
                    processedElements.add(card);
                    const previousPanels = getFictionLabLorePanels();
                    if (!safeClick(card, 'lore-card')) continue;
                    const panel = await waitForFictionLabLorePanel(previousPanels, sleep);
                    if (panel) {
                        if (isPaywallOrSiteModal(panel)) {
                            store.warnings.push("Stopped FictionLab lore hydration: clicked element '" + title + "' opened a subscription/paywall modal.");
                            if (statusCallback) statusCallback("⏳ Lore paused (paywall detected)");
                            return;
                        }
                        const entry = extractFictionLabLoreEntry(panel, category);
                        if (entry) {
                            consecutiveMisses = 0;
                            // The selected category is authoritative when the detail panel omits a category label.
                            if (!entry.category) entry.category = category;
                            upsertHydratedLoreEntry(entry);
                            openedInCategory++;
                            totalHydrated++;
                            if (statusCallback) statusCallback("⏳ FictionLab Lore: " + category + " (" + openedInCategory + " hydrated)...");
                        } else {
                            consecutiveMisses++;
                        }
                        await closeVisibleModal(panel, sleep);
                    } else {
                        consecutiveMisses++;
                    }
                    if (consecutiveMisses >= 3) {
                        store.warnings.push("Stopped clicking inside FictionLab category '" + category + "' after 3 consecutive non-lore clicks.");
                        break;
                    }
                    continue;
                }

                const maxScroll = Math.max(0, scrollContainer.scrollHeight - scrollContainer.clientHeight);
                if (y < maxScroll) {
                    y = Math.min(maxScroll, y + Math.max(400, Math.floor(window.innerHeight * 0.8)));
                    scrollContainer.scrollTo({ top: y, behavior: "instant" });
                    await sleep(180);
                    stableBottomPasses = 0;
                    continue;
                }
                // A final bottom re-scan catches cards appended by lazy loading.
                if (stableBottomPasses < 2) {
                    stableBottomPasses++;
                    await sleep(220);
                    continue;
                }
                break;
            }
            scrollContainer.scrollTo({ top: 0, behavior: "instant" });
            pageScroller.scrollTo({ top: 0, behavior: "instant" });
            await sleep(100);
        }
        if (statusCallback) statusCallback("⏳ FictionLab Lore done (" + totalHydrated + " hydrated)...");
    }


    function readHydrationField(lines, labels) {
        const re = new RegExp("^(?:" + labels.join("|") + ")\\s*[:：]\\s*(.*)$", "i");
        const start = lines.findIndex(line => re.test(line));
        if (start < 0) return "";
        const out = [lines[start].match(re)?.[1] || ""];
        for (let i = start + 1; i < lines.length; i++) {
            if (/^[\w -]{2,28}\s*[:：]/.test(lines[i])) break;
            out.push(lines[i]);
        }
        return out.join("\n").trim();
    }

    function isPlatformAccordionCandidate(el) {
        if (!el || typeof el.matches !== "function") return false;
        // Only actual disclosure controls are eligible. Generic divs, dropdown triggers,
        // popovers, selects, menus, links, and arbitrary buttons are not lore entries.
        const controlSelector = "details:not([open]), button[aria-expanded='false'], [role='button'][aria-expanded='false'], button[data-state='closed'], [role='button'][data-state='closed'], button[data-collapsed='true'], [role='button'][data-collapsed='true']";
        if (!el.matches(controlSelector)) return false;
        if (el.closest(NON_LORE_CONTAINER_SELECTOR + ", a, [role='tab'], [class*='comment' i], [class*='faq' i], [class*='recommend' i], [class*='similar' i], [class*='sidebar' i], [class*='settings' i], [class*='account' i], [class*='profile' i]")) return false;
        if (el.disabled || el.getAttribute("aria-disabled") === "true") return false;
        if (el.getAttribute("aria-haspopup") || el.getAttribute("type") === "submit") return false;
        if (el.hasAttribute("data-radix-collection-item") === false && /^(?:select|combobox|menu|listbox)$/i.test(String(el.getAttribute("role") || ""))) return false;

        const root = getPlatformAccordionRoot(el);
        if (!root || typeof root.matches !== "function") return false;
        // Require explicit lore / story-card / lorebook / accordion semantics.
        // Generic <li>, <article>, and [class*='card'] match dropdowns, FAQs, pricing, and feed items across sites.
        const rootSelector = "details, [data-testid*='accordion' i], [data-testid*='story-card' i], [data-testid*='storycard' i], [data-testid*='lore' i], [data-testid*='script-entry' i], [class*='accordion' i], [class*='story-card' i], [class*='storycard' i], [class*='lorebook' i], [class*='lore-entry' i], [class*='lore-card' i], [class*='script-entry' i]";
        if (!root.matches(rootSelector)) return false;

        const title = getPlatformAccordionTitle(root, el);
        if (!title || title.length < 2 || title.length > 180) return false;
        const controlLabel = String(el.getAttribute("aria-label") || el.innerText || el.textContent || "").trim().replace(/\s+/g, " ");
        if (GENERIC_NON_LORE_BUTTON_WORDS.test(title) || GENERIC_NON_LORE_BUTTON_WORDS.test(controlLabel)) return false;
        if (PAYWALL_OR_CHECKOUT_WORDS.test(title) || PAYWALL_OR_CHECKOUT_WORDS.test(controlLabel)) return false;

        const text = String(root.innerText || root.textContent || "").trim();
        return text.length > title.length + 2;
    }

    function getPlatformAccordionCandidates(scope) {
        const selector = "details:not([open]), button[aria-expanded='false'], [role='button'][aria-expanded='false'], button[data-state='closed'], [role='button'][data-state='closed'], button[data-collapsed='true'], [role='button'][data-collapsed='true']";
        return Array.from(scope.querySelectorAll(selector)).filter(el =>
            isPlatformAccordionCandidate(el) &&
            el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0
        );
    }

    function getPlatformAccordionRoot(trigger) {
        if (!trigger) return null;
        if (trigger.matches("details")) return trigger;
        return trigger.closest("[data-testid*='accordion' i], [data-testid*='story-card' i], [data-testid*='storycard' i], [data-testid*='lore' i], [data-testid*='script-entry' i], [class*='accordion' i], [class*='story-card' i], [class*='storycard' i], [class*='lorebook' i], [class*='lore-entry' i], [class*='lore-card' i], [class*='script-entry' i]") || null;
    }

    function getPlatformAccordionTitle(root, trigger) {
        const heading = root.querySelector("h1, h2, h3, h4, [data-title], [class*='title' i], summary");
        return String(heading ? (heading.getAttribute("data-title") || heading.innerText || heading.textContent || "") :            (trigger.getAttribute("aria-label") || trigger.innerText || trigger.textContent || ""))
            .trim().split(/\r?\n/)[0].replace(/\s+/g, " ").slice(0, 180);
    }

    function extractPlatformAccordionEntry(root, trigger, platform, fallbackCategory) {
        if (!root || isPaywallOrSiteModal(root)) return null;
        const lines = String(root.innerText || root.textContent || "").trim().split(/\r?\n/).map(x => x.trim()).filter(Boolean);
        const title = getPlatformAccordionTitle(root, trigger);
        if (!title || title.length < 2) return null;
        const valueFor = labels => {
            const re = new RegExp("^(?:" + labels.join("|") + ")\\s*:?$", "i");
            const label = Array.from(root.querySelectorAll("label")).find(el => re.test((el.innerText || el.textContent || "").trim()));
            if (label) {
                const control = label.control || label.querySelector("input, textarea, [contenteditable='true']") ||
                    (label.parentElement && label.parentElement.querySelector("input, textarea, [contenteditable='true']"));
                if (control) return String(control.value || control.innerText || control.textContent || "").trim();
            }
            return readHydrationField(lines, labels);
        };
        const type = valueFor(["type", "category", "kind"]);
        const role = valueFor(["role", "character role"]);
        const world = valueFor(["world", "setting"]);
        const triggers = valueFor(["triggers?", "keys?", "keywords?"]);
        const body = valueFor(["entry", "description", "content", "lore", "text", "definition", "backstory", "personality"]) || lines.slice(1).join("\n");
        const notes = valueFor(["notes?", "author notes?", "creator notes?"]);
        if (!body.trim() && !triggers && !notes && !role && !world) return null;
        return {
            name: title, title, category: String(type || fallbackCategory || "Lore").trim(),
            type: type || role || world || fallbackCategory || "Lore", role, world,
            triggers: triggers ? triggers.split(/[,;\n]/).map(x => x.trim()).filter(Boolean) : [],
            keys: triggers ? triggers.split(/[,;\n]/).map(x => x.trim()).filter(Boolean) : [],
            description: body.trim(), content: body.trim(), entry: body.trim(), notes,
            source: platform.toLowerCase() + "-accordion"
        };
    }

    async function hydratePlatformAccordionTab(platform, tabName, sleep, statusCallback) {
        if (!ENABLE_AUTO_OPEN_HYDRATION || !isScenarioOrEntityPage()) return;
        if (didRouteDrift() || hasOpenPaywallModal()) {
            store.warnings.push("Skipped " + platform + " accordion hydration due to route change or open paywall/site modal.");
            return;
        }
        const tab = String(tabName || "").toLowerCase();
        let category = "";
        if (platform === "AIDungeon" && /story cards?/.test(tab)) category = "Story Card";
        else if (platform === "DreamGen" && /(role|character)/.test(tab)) category = "Role";
        else if (platform === "DreamGen" && /world/.test(tab)) category = "World";
        else if (platform === "DreamGen" && /lore/.test(tab)) category = "Lore";
        else if (platform === "JanitorAI" && /lorebook/.test(tab)) category = "Lorebook";
        else if (platform === "JanitorAI" && /script/.test(tab)) category = "Script";
        else return;
        const processed = new WeakSet();
        const pageScroller = document.scrollingElement || document.documentElement;
        let scroller = pageScroller, y = 0, bottomPasses = 0, count = 0, consecutiveMisses = 0;
        for (let pass = 0; pass < 300; pass++) {
            if (didRouteDrift()) {
                store.warnings.push("Stopped " + platform + " " + category + " hydration because page route changed.");
                return;
            }
            if (hasOpenPaywallModal()) {
                store.warnings.push("Stopped " + platform + " " + category + " hydration because a paywall/site modal opened.");
                if (statusCallback) statusCallback("⏳ " + category + " paused (modal detected)");
                return;
            }
            const scope = document.querySelector("main") || document.body;
            const candidates = getPlatformAccordionCandidates(scope);
            const trigger = candidates.find(el => {
                if (processed.has(el)) return false;
                const root = getPlatformAccordionRoot(el);
                if (!root) return false;
                const title = getPlatformAccordionTitle(root, el);
                if (!title) return false;
                const entry = extractPlatformAccordionEntry(root, el, platform, category);
                const identity = normalizeLoreIdentity(entry?.category || category) + "::" + normalizeLoreIdentity(title);
                return !Object.values(store.fullLoreAndCharacters).some(item => item &&
                    normalizeLoreIdentity(item.category || item.type) + "::" + normalizeLoreIdentity(item.name || item.title) === identity);
            });
            if (trigger) {
                processed.add(trigger);
                const root = getPlatformAccordionRoot(trigger);
                if (!root) continue;
                try { if (root.scrollIntoView) root.scrollIntoView({ block: "center", behavior: "instant" }); } catch (e) {}
                const previous = getVisibleModals();
                let openedByScript = false;
                try {
                    if (trigger.matches("details")) {
                        trigger.open = true;
                        openedByScript = true;
                    } else {
                        openedByScript = safeClick(trigger, 'lore-entry');
                    }
                } catch (e) {}
                if (!openedByScript) continue;
                await sleep(140);
                if (didRouteDrift()) {
                    store.warnings.push("Stopped " + platform + " " + category + " hydration after click changed page route.");
                    return;
                }
                const panel = getVisibleModals().find(x => !previous.includes(x));
                if (panel && isPaywallOrSiteModal(panel)) {
                    store.warnings.push("Stopped " + platform + " " + category + " hydration: clicked element opened a paywall/site modal.");
                    if (statusCallback) statusCallback("⏳ " + category + " paused (modal detected)");
                    return;
                }
                const target = panel || root;
                const entry = isPaywallOrSiteModal(target) ? null : extractPlatformAccordionEntry(target, trigger, platform, category);
                if (entry) {
                    consecutiveMisses = 0;
                    upsertHydratedLoreEntry(entry);
                    count++;
                    if (statusCallback) statusCallback("⏳ " + platform + " " + category + ": " + count + " hydrated...");
                } else {
                    consecutiveMisses++;
                }
                if (panel) await closeVisibleModal(panel, sleep);
                if (trigger.matches("details")) trigger.open = false;
                else if (openedByScript && !panel && (trigger.getAttribute("aria-expanded") === "true" || trigger.getAttribute("data-state") === "open")) {
                    safeClick(trigger, 'lore-entry');
                    await sleep(100);
                }
                if (consecutiveMisses >= 3) {
                    store.warnings.push("Stopped clicking in " + platform + " " + category + " after 3 consecutive non-lore entries.");
                    break;
                }
                continue;
            }
            const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
            if (y < maxScroll) {
                y = Math.min(maxScroll, y + Math.max(420, Math.floor(window.innerHeight * 0.8)));
                scroller.scrollTo({ top: y, behavior: "instant" });
                await sleep(160);
                bottomPasses = 0;
                continue;
            }
            if (bottomPasses++ < 2) { await sleep(180); continue; }
            break;
        }
        scroller.scrollTo({ top: 0, behavior: "instant" });
        pageScroller.scrollTo({ top: 0, behavior: "instant" });
    }

    async function paginateChatHistoryUpward(platform, sleep, statusCallback) {
        if (!isChatPageCheck() || !["CharacterAI", "JanitorAI"].includes(platform)) return;
        const candidates = Array.from(document.querySelectorAll("body *")).filter(el => {
            if (!el || el.closest("[data-exporter-ui]")) return false;
            const style = window.getComputedStyle(el);
            return el.clientHeight > 100 && el.scrollHeight > el.clientHeight + 80 &&
                /(auto|scroll)/.test((style.overflowY || "") + " " + (style.overflow || ""));
        });
        candidates.sort((a, b) => (b.scrollHeight - b.clientHeight) - (a.scrollHeight - a.clientHeight));
        const scroller = candidates[0] || document.scrollingElement || document.documentElement;
        let stable = 0;
        for (let pass = 0; pass < 60 && stable < 3; pass++) {
            const height = scroller.scrollHeight;
            const count = store.domChatTurns.length + store.domMessages.size + store.streamedMessages.length;
            scroller.scrollTo({ top: 0, behavior: "instant" });
            await sleep(320);
            harvestDomChatMessages();
            harvestDomImages(document.body);
            const nextCount = store.domChatTurns.length + store.domMessages.size + store.streamedMessages.length;
            if (scroller.scrollHeight > height || nextCount > count) {
                stable = 0;
                if (statusCallback) statusCallback("⏳ " + platform + " older chat history loaded...");
            } else stable++;
        }
    }


    function detectExportTitle(snap) {
        if (store.detectedTitle && !isGenericTitle(store.detectedTitle)) {
            return store.detectedTitle;
        }
        const rawText = snap?.rawText || '';
        const lines = rawText.split('\n').map(l => l.trim()).filter(Boolean);
        const presentsIdx = lines.findIndex(l => /PRESENTS:$/i.test(l));
        if (presentsIdx !== -1 && lines[presentsIdx + 1] && !isGenericTitle(lines[presentsIdx + 1])) {
            return lines[presentsIdx + 1];
        }
        const scopeRoot = getActiveScopeRoot();
        if (scopeRoot) {
            const heading = Array.from(scopeRoot.querySelectorAll('h1, h2')).find(h => {
                const txt = (h.innerText || '').trim();
                return txt.length > 1 && txt.length < 100 && !isGenericTitle(txt);
            });
            if (heading) return heading.innerText.trim();
        }
        const headerEl = Array.from(document.querySelectorAll('header h1, header h2, [class*="header"] h1, [class*="title"]')).find(el => !el.closest('[data-exporter-ui], nav'));
        if (headerEl) {
            const ht = (headerEl.innerText || '').trim();
            if (ht.length > 1 && ht.length < 100 && !isGenericTitle(ht)) return ht;
        }
        if (document.title && !isGenericTitle(document.title)) {
            return document.title.trim();
        }
        return SITE.name;
    }

    function buildPayload() {
        if (store.apiPackets.length === 0) {
            try {
                const nextEl = document.getElementById('__NEXT_DATA__');
                const targetId = getTargetEntityId();
                const canUseNext = nextEl && nextEl.textContent && (
                    window.location.href === INITIAL_PAGE_URL ||
                    (targetId && nextEl.textContent.toLowerCase().includes(targetId))
                );
                if (canUseNext) {
                    recordPacket('ssr://__NEXT_DATA__', JSON.parse(nextEl.textContent), 'ssr:__NEXT_DATA__');
                }
            } catch (e) {}
        }

        const snap = scrapeActiveView();
        const detectedTitle = detectExportTitle(snap);
        return {
            exportMeta: {
                version: '6.2',
                site: SITE.name,
                title: detectedTitle,
                exportedAt: new Date().toISOString(),
                url: sanitizeRecordedUrl(window.location.href)
            },
            fullLoreAndCharacters: Object.values(store.fullLoreAndCharacters),
            openedModalLore: store.openedModalLore,
            resolvedImages: Object.values(store.resolvedImages),
            streamedMessages: store.streamedMessages,
            domMessages: Array.from(store.domMessages),
            domChatTurns: store.domChatTurns,
            domSnapshot: snap,
            tabsData: store.tabsData,
            scenarioRoot: store.scenarioRoot,
            apiPackets: store.apiPackets,
            clickLog: clickLog.slice(),
            warnings: store.warnings.slice()
        };
    }

    function updateBtn() {
        const btn = document.getElementById('vm-exporter-v44');
        if (!btn || btn.dataset.busy === '1') return;
        const loreCount = Object.keys(store.fullLoreAndCharacters).length + store.openedModalLore.length;
        const imgCount = Object.keys(store.resolvedImages).length;
        const kb = Math.round(store.approxBytes / 1024);
        btn.innerText = `${SITE.label} ~${kb}KB (${loreCount}L / ${imgCount}🖼)`;
    }

    let exporterObserver = null;
    let remountScheduled = false;

    function ensureExporterObserver() {
        if (exporterObserver) {
            try { exporterObserver.observe(document.documentElement || document.body, { childList: true, subtree: true }); } catch (e) {}
            return;
        }
        exporterObserver = new MutationObserver((mutations) => {
            if (isExporting || remountScheduled) return;
            if (document.getElementById('vm-exporter-v44')) return;
            remountScheduled = true;
            setTimeout(() => {
                remountScheduled = false;
                if (document.body && !document.getElementById('vm-exporter-v44') && !isExporting) {
                    mountBtn();
                }
            }, 250);
        });
        try {
            exporterObserver.observe(document.documentElement || document.body, { childList: true, subtree: true });
        } catch (e) {}
    }

    function mountBtn() {
        checkUrlReset();
        if (!document.body) return;
        ensureExporterObserver();
        if (document.getElementById('vm-exporter-v44')) return;
        const btn = document.createElement('button');
        btn.id = 'vm-exporter-v44';
        btn.dataset.exporterUi = '1';
        btn.innerText = SITE.label;
        Object.assign(btn.style, {
            position: 'fixed',
            bottom: '68px',
            right: '14px',
            zIndex: '999999',
            padding: '11px 16px',
            backgroundColor: SITE.color,
            color: '#ffffff',
            border: 'none',
            borderRadius: '10px',
            fontWeight: 'bold',
            fontSize: '13px',
            cursor: 'pointer',
            boxShadow: '0 4px 14px rgba(0,0,0,0.45)'
        });

        btn.addEventListener('click', async () => {
            if (btn.dataset.busy === '1') return;
            btn.dataset.busy = '1';
            clickLog.length = 0;
            requestWarnings.clear();
            store.warnings = [];
            isExporting = true;
            try {
                await autoScrollAndOpenEntries((msg) => { btn.innerText = msg; });
                const payload = buildPayload();
                if (payload.warnings.length) {
                    console.warn('⚠️ SCENARIO EXPORTER SAFETY WARNINGS — review these requests:', payload.warnings);
                }
                const jsonStr = JSON.stringify(payload, null, 2);
                const kb = Math.round(new Blob([jsonStr]).size / 1024);
                const imgCount = payload.resolvedImages.length;
                const cleanTitle = (payload.exportMeta.title || SITE.name)
                    .replace(/[^a-z0-9]/gi, '_')
                    .replace(/_+/g, '_')
                    .replace(/^_|_$/g, '')
                    .toLowerCase() || SITE.name.toLowerCase();
                const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${cleanTitle}_${SITE.name}_${kb}KB_${Date.now()}.json`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                // Give mobile browsers time to start the download before revoking the Blob URL.
                setTimeout(() => URL.revokeObjectURL(url), 1000);
                btn.innerText = `✅ Saved ~${kb}KB (${imgCount}🖼)`;
            } finally {
                isExporting = false;
                exportStartPathname = null;
                setTimeout(() => {
                    btn.dataset.busy = '0';
                    updateBtn();
                }, 2500);
            }
        });

        document.body.appendChild(btn);
        updateBtn();
    }

    window.addEventListener('DOMContentLoaded', mountBtn);
    window.addEventListener('load', mountBtn);
    // FIX: Optimize mountBtn so setInterval only calls updateBtn when newly mounting
    // Removed the setInterval that was running DOM updates every 1.5 seconds
    // MutationObserver (ensureExporterObserver) remounts #vm-exporter-v44 if removed
    // during SPA navigation, without duplicating the button or polling.
})();