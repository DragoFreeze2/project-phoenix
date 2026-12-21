// Project Phoenix — Auto-Updating iPhone Widget Loader (Scriptable)
// Paste this ONCE into Scriptable (name it "Phoenix").
// Every future widget update deploys automatically from GitHub Pages with zero re-pasting!

const CORE_URL = 'https://dragofreeze2.github.io/project-phoenix/widgets/phoenix-widget-core.js';
const MODULE_NAME = 'phoenix-widget-core';

(async () => {
  const fm = FileManager.local().isFileStoredIniCloud(module.filename)
    ? FileManager.iCloud()
    : FileManager.local();
  const corePath = fm.joinPath(fm.documentsDirectory(), `${MODULE_NAME}.js`);

  // Fast-path when tapped from widget to open the app immediately
  const qp = typeof args !== 'undefined' && args && args.queryParameters ? args.queryParameters : {};
  const hasCore = fm.fileExists(corePath);
  const skipUpdateCheck = !config.runsInWidget && qp.open === 'pwa' && hasCore;

  // During background widget refreshes, only check GitHub Pages every 6h to stay well inside iOS's widget timeout
  let needsCoreCheck = !hasCore || !config.runsInWidget;
  if (!needsCoreCheck && hasCore) {
    try {
      const mtime = fm.modificationDate(corePath);
      if (!mtime || Date.now() - mtime.getTime() > 6 * 60 * 60 * 1000) {
        needsCoreCheck = true;
      }
    } catch {
      needsCoreCheck = true;
    }
  }

  if (!skipUpdateCheck && needsCoreCheck) {
    try {
      const req = new Request(`${CORE_URL}?v=${Math.floor(Date.now() / 60000)}`);
      req.timeoutInterval = 4;
      const code = await req.loadString();
      if (code && code.includes('module.exports')) {
        fm.writeString(corePath, code);
      }
    } catch {
      // Offline or timeout — use cached local core module
    }
  }

  if (fm.fileExists(corePath)) {
    if (fm.isFileStoredIniCloud(corePath)) {
      await fm.downloadFileFromiCloud(corePath);
    }
    const core = importModule(MODULE_NAME);
    await core.run();
  } else {
    const w = new ListWidget();
    w.backgroundColor = new Color('#000000');
    const t = w.addText('Phoenix Widget: connect once to download');
    t.textColor = new Color('#ffffff');
    t.font = Font.mediumSystemFont(12);
    if (config.runsInWidget) {
      Script.setWidget(w);
    } else {
      await w.presentSmall();
    }
    Script.complete();
  }
})();
