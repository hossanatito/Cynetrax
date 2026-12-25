#!/usr/bin/env node
/**
 * Writes the files a GitHub Release needs, into release/:
 * - NOTES.md: how to install this version;
 * - updates.json (signed builds only): where Firefox finds this version, read
 *   through the update_url in the manifest.
 *
 * Usage: node .github/scripts/release-files.mjs <version> <signed: true|false>
 * Run after `npm run zip`, from the repository root.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const [version, signedArg] = process.argv.slice(2);
if (!version || !['true', 'false'].includes(signedArg ?? '')) {
  console.error('Usage: node .github/scripts/release-files.mjs <version> <signed: true|false>');
  process.exit(1);
}
const signed = signedArg === 'true';

const SUPPORT = 'support@cynosurictechlabs.net';
const repo = process.env.GITHUB_REPOSITORY ?? 'hossanatito/cynetrax';
const tag = `v${version}`;
const download = (file) => `https://github.com/${repo}/releases/download/${tag}/${file}`;
const chromeZip = `cynetrax-${version}-chrome.zip`;
const firefoxFile = signed ? `cynetrax-${version}-firefox.xpi` : `cynetrax-${version}-firefox.zip`;

const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const chrome = read('.output/chrome-mv3/manifest.json');
const firefox = read('.output/firefox-mv3/manifest.json');
for (const [name, manifest] of [['Chrome', chrome], ['Firefox', firefox]]) {
  if (manifest.version !== version) {
    console.error(`The ${name} build is version ${manifest.version}, not ${version}. Run "npm run zip" again.`);
    process.exit(1);
  }
}
const gecko = firefox.browser_specific_settings?.gecko ?? {};
const minChrome = chrome.minimum_chrome_version ?? '116';
const minFirefox = (gecko.strict_min_version ?? '140.0').replace(/\.0$/, '');

mkdirSync('release', { recursive: true });

if (signed) {
  if (!gecko.id) {
    console.error('The Firefox manifest has no add-on id.');
    process.exit(1);
  }
  const updates = { addons: { [gecko.id]: { updates: [{ version, update_link: download(firefoxFile) }] } } };
  writeFileSync('release/updates.json', `${JSON.stringify(updates, null, 2)}\n`);
}

const firefoxSteps = signed
  ? [
      `1. Open [${firefoxFile}](${download(firefoxFile)}) in Firefox ${minFirefox} or later.`,
      '2. Choose **Add** when Firefox asks.',
      '',
      'Firefox installs new versions by itself.',
    ]
  : [
      `This build is not signed by Mozilla, so release Firefox keeps it only until it closes.`,
      '',
      `1. Download [${firefoxFile}](${download(firefoxFile)}) and unzip it.`,
      '2. Open `about:debugging#/runtime/this-firefox` and choose **Load Temporary Add-on**.',
      '3. Select `manifest.json` in the unzipped folder.',
    ];

const notes = [
  `## Install`,
  '',
  `### Chrome, Edge or another Chromium browser (${minChrome} or later)`,
  '',
  `1. Download [${chromeZip}](${download(chromeZip)}) and unzip it into a folder you will keep. The browser loads Cynetrax from there.`,
  '2. Open `chrome://extensions` (in Edge, `edge://extensions`) and turn on **Developer mode**.',
  '3. Choose **Load unpacked** and select the unzipped folder.',
  '',
  'To update: unzip the new version over the same folder, then press the reload button on the Cynetrax card.',
  '',
  `### Firefox`,
  '',
  ...firefoxSteps,
  '',
  `## Using it`,
  '',
  `See [how to use Cynetrax](https://github.com/${repo}/blob/${tag}/docs/HELP.md). Questions or problems: ${SUPPORT}.`,
  '',
];
writeFileSync('release/NOTES.md', notes.join('\n'));

console.log(`Wrote release/NOTES.md${signed ? ' and release/updates.json' : ''} for ${tag}.`);
