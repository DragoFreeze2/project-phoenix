import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.dragofreeze2.projectphoenix',
  appName: 'Project Phoenix',
  webDir: 'dist',
  server: {
    // Load live GitHub Pages build so UI/feature pushes update automatically with zero .ipa reinstall
    url: 'https://dragofreeze2.github.io/project-phoenix/',
    cleartext: false,
  },
  ios: {
    backgroundColor: '#000000',
    contentInset: 'never',
    allowsLinkPreview: false,
    scrollEnabled: true,
    preferredContentMode: 'mobile',
  },
};

export default config;
