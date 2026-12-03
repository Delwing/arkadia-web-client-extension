import {expect, test as base} from '@playwright/test';
import {
    installMockWebSocket,
    mockHerbsDownload,
    mockKnowledgeDownload,
    mockMagicKeysDownload,
    mockMagicsDownload,
    mockMapDownloads,
    mockMapReleaseVersion,
    mockNpcDownload,
    mockPeopleDownload,
    mockWiedzaDownload,
} from './mocks';

const test = base.extend<{freshProfile: boolean}>({
    /** Start on a profile the first-run wizard opens on: `test.use({freshProfile: true})`. */
    freshProfile: [false, {option: true}],
    context: async ({context, freshProfile}, use) => {
        // Block external network requests that can stall page load, and the live crowd
        // Worker: a spec that opts in must never register or upload anything for real
        await context.route(/googletagmanager\.com|google-analytics\.com|buycoffee\.to|fonts\.googleapis\.com|fonts\.gstatic\.com|arkadia-crowd-worker\./, route => route.abort());

        // Disable Google Analytics and Firebase in tests
        await context.addInitScript((fresh: boolean) => {
            // @ts-expect-error for disabling GA
            window.__DISABLE_GA__ = true;
            // @ts-expect-error for disabling Firebase
            window.__DISABLE_FIREBASE__ = true;
            // Desktop profiles get the layout manager switched on once, on first
            // boot. Tests expect the stock layout unless they turn it on themselves.
            localStorage.setItem('layoutManagerDefaultApplied', '1');
            // Every spec starts on an empty profile: without this the first-run
            // wizard opens over the page. Specs of the wizard turn it off.
            if (!fresh) localStorage.setItem('firstRunDone', '1');
        }, freshProfile);

        await mockMapDownloads(context);
        await mockMapReleaseVersion(context);
        await mockMagicsDownload(context);
        await mockMagicKeysDownload(context);
        await mockNpcDownload(context);
        await mockPeopleDownload(context);
        await mockKnowledgeDownload(context);
        await mockHerbsDownload(context);
        await mockWiedzaDownload(context);
        await installMockWebSocket(context);
        // eslint-disable-next-line react-hooks/rules-of-hooks
        await use(context);
    },
});

export {expect, test};
