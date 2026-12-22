import { defineConfig } from 'wxt';

export default defineConfig({
  outDir: 'dist',
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: "JNG's Sidekick",
    description: 'Summaries, dates, reminders, sums and form filling, kept on your own computer.',
    permissions: ['sidePanel', 'storage', 'alarms', 'notifications', 'webNavigation'],
    host_permissions: ['<all_urls>'],
    action: { default_title: "JNG's Sidekick" },
    commands: {
      'toggle-panel': { suggested_key: { default: 'Alt+S' }, description: 'Open or close the Sidekick panel' },
    },
  },
});
