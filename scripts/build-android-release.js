#!/usr/bin/env node
/* eslint-env node */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const CHANNELS = ['direct', 'bazaar', 'myket'];
const ABI_NAMES = { 'arm64-v8a': 'arm64', 'armeabi-v7a': 'armv7' };
const root = path.resolve(__dirname, '..');

function parseArgs(args) {
  const options = { channel: 'direct', format: 'apk' };
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i];
    if (!['--channel', '--format'].includes(key) || !args[i + 1]) {
      throw new Error('Usage: node scripts/build-android-release.js --channel direct|bazaar|myket|stores --format apk|aab');
    }
    options[key.slice(2)] = args[i + 1];
  }
  if (![...CHANNELS, 'stores'].includes(options.channel) || !['apk', 'aab'].includes(options.format)) {
    throw new Error('Unsupported release channel or format');
  }
  return { channels: options.channel === 'stores' ? ['bazaar', 'myket'] : [options.channel], format: options.format };
}

function readVersion(projectRoot) {
  const gradle = fs.readFileSync(path.join(projectRoot, 'android/app/build.gradle'), 'utf8');
  const config = fs.readFileSync(path.join(projectRoot, 'src/app/config/version.ts'), 'utf8');
  const versionName = /versionName\s+"([^"]+)"/.exec(gradle)?.[1];
  const versionCode = Number(/versionCode\s+(\d+)/.exec(gradle)?.[1]);
  const packageVersion = JSON.parse(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8')).version;
  if (
    !versionName ||
    !versionCode ||
    /APP_VERSION\s*=\s*'([^']+)'/.exec(config)?.[1] !== versionName ||
    packageVersion !== versionName
  ) {
    throw new Error('versionName, APP_VERSION and package.json version must match; versionCode must be set');
  }
  return { versionName, versionCode };
}

function gradleTasks(channels, format) {
  return channels.flatMap(channel => {
    const variant = `${channel[0].toUpperCase()}${channel.slice(1)}Release`;
    return [`:app:${format === 'apk' ? 'assemble' : 'bundle'}${variant}`, `:app:lint${variant}`];
  });
}

function apkFiles(metadata, channel, version) {
  if (metadata.applicationId !== 'ir.maliai.app' || metadata.variantName !== `${channel}Release`) {
    throw new Error(`Wrong APK channel or application ID: expected ${channel}Release`);
  }
  const elements = metadata.elements;
  if (!Array.isArray(elements)) throw new Error('Missing APK output metadata');
  const result = [];
  for (const abi of [undefined, ...Object.keys(ABI_NAMES)]) {
    const matches = elements.filter(item => Array.isArray(item.filters) && (abi
      ? item.filters.length === 1 && item.filters[0].filterType === 'ABI' && item.filters[0].value === abi
      : item.filters.length === 0));
    if (matches.length !== 1) throw new Error(`Missing or duplicate APK for ${abi ?? 'universal'}`);
    const item = matches[0];
    if (item.versionName !== version.versionName || item.versionCode !== version.versionCode ||
      typeof item.outputFile !== 'string' || path.basename(item.outputFile) !== item.outputFile || !item.outputFile.endsWith('.apk')) {
      throw new Error('Stale or invalid APK output metadata');
    }
    result.push({ source: item.outputFile, name: `Polt-${channel}${abi ? `-${ABI_NAMES[abi]}` : ''}.apk`, abi: abi ?? 'universal' });
  }
  return result;
}

function verifyApkLibraries(entries, abi) {
  const libraries = new Map();
  for (const entry of entries) {
    const match = /^lib\/([^/]+)\/([^/]+\.so)$/.exec(entry);
    if (!match) continue;
    if (!libraries.has(match[1])) libraries.set(match[1], new Set());
    libraries.get(match[1]).add(match[2]);
  }
  const expected = abi === 'universal' ? Object.keys(ABI_NAMES) : [abi];
  if (libraries.size !== expected.length || expected.some(a => !libraries.has(a))) {
    throw new Error(`APK contains unsupported or missing architectures: ${[...libraries.keys()].join(', ')}`);
  }
  for (const names of libraries.values()) {
    if (['libappmodules.so', 'libreactnative.so', 'libhermes.so'].some(name => !names.has(name))) {
      throw new Error('APK is missing required native runtime libraries');
    }
  }
}

function packageRelease(projectRoot, channel, format, version) {
  const outputs = path.join(projectRoot, 'android/app/build/outputs');
  const sourceDir = format === 'apk' ? path.join(outputs, 'apk', channel, 'release') : path.join(outputs, 'bundle', `${channel}Release`);
  const files = format === 'apk'
    ? apkFiles(JSON.parse(fs.readFileSync(path.join(sourceDir, 'output-metadata.json'), 'utf8')), channel, version)
    : [{ source: `app-${channel}-release.aab`, name: `Polt-${channel}.aab` }];
  // Validate all files before copying; never fall back to another channel's APK.
  for (const file of files) {
    const source = path.join(sourceDir, file.source);
    if (!fs.existsSync(source)) throw new Error(`Missing release artifact: ${file.source}`);
    if (format === 'apk') {
      const jar = process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin', 'jar') : 'jar';
      const listing = spawnSync(jar, ['tf', source], { encoding: 'utf8' });
      if (listing.error || listing.status !== 0) throw new Error('Cannot inspect APK libraries; use a working JDK 17 (JAVA_HOME)');
      verifyApkLibraries(listing.stdout.split(/\r?\n/), file.abi);
    }
  }
  const destination = path.join(projectRoot, 'release', version.versionName, channel);
  fs.mkdirSync(destination, { recursive: true });
  const artifacts = files.map(file => {
    const data = fs.readFileSync(path.join(sourceDir, file.source));
    fs.writeFileSync(path.join(destination, file.name), data);
    return { file: file.name, abi: file.abi, bytes: data.length, sha256: crypto.createHash('sha256').update(data).digest('hex') };
  });
  const manifest = { channel, ...version, applicationId: 'ir.maliai.app', builtAt: new Date().toISOString(), artifacts };
  fs.writeFileSync(path.join(destination, `artifacts-${format}.json`), `${JSON.stringify(manifest, null, 2)}\n`);
  if (channel === 'direct') {
    const preview = path.join(projectRoot, 'preview');
    fs.mkdirSync(preview, { recursive: true });
    for (const artifact of artifacts) {
      const name = format === 'aab' ? 'mali-ai.aab' : artifact.abi === 'universal' ? 'mali-ai.apk' : `mali-ai-${ABI_NAMES[artifact.abi]}.apk`;
      fs.copyFileSync(path.join(destination, artifact.file), path.join(preview, name));
    }
    // An AAB build must not relabel the previously copied APK.
    if (format === 'apk') fs.writeFileSync(path.join(preview, 'build-info.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  }
  return destination;
}

function main() {
  const { channels, format } = parseArgs(process.argv.slice(2));
  const version = readVersion(root);
  const result = spawnSync(path.join(root, 'android', process.platform === 'win32' ? 'gradlew.bat' : 'gradlew'),
    [...gradleTasks(channels, format), '--max-workers=2', '--console=plain'], { cwd: path.join(root, 'android'), stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
  for (const channel of channels) process.stdout.write(`Release artifacts: ${packageRelease(root, channel, format, version)}\n`);
}

if (require.main === module) {
  try { main(); } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
module.exports = { parseArgs, readVersion, gradleTasks, apkFiles, verifyApkLibraries, packageRelease };
