import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  manifestVersion: 3,
  manifest: ({ browser }) => ({
    name: 'Cynetrax',
    description: 'Turn repeated items on any web page into a clean CSV or Excel file.',
    // No `tabs`, `webNavigation`, `history` or install-time host access: the
    // browser asks per site, the first time Cynetrax is used there.
    permissions: ['activeTab', 'scripting', 'storage', 'unlimitedStorage'],
    optional_host_permissions: ['*://*/*'],
    action: { default_title: 'Open Cynetrax' },
    ...(browser === 'firefox'
      ? {
          browser_specific_settings: {
            gecko: {
              // Permanent once Mozilla has signed a version under it.
            id: 'cynetrax@hossanatito.github.io',
            // Firefox checks here for new versions; the release workflow attaches the file.
            update_url: 'https://github.com/hossanatito/cynetrax/releases/latest/download/updates.json',
              strict_min_version: '140.0',
              data_collection_permissions: { required: ['none'] },
            },
          },
        }
      : { minimum_chrome_version: '116' }),
  }),
});
