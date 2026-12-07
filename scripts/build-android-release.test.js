/* eslint-env jest, node */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { parseArgs, readVersion, gradleTasks, apkFiles, verifyApkLibraries, packageRelease } = require('./build-android-release');

jest.mock('child_process', () => ({ spawnSync: jest.fn() }));
const nativeEntries = abi => ['libappmodules.so', 'libreactnative.so', 'libhermes.so'].map(name => `lib/${abi}/${name}`);

it('rejects a universal APK containing incomplete x86 runtimes from dependencies', () => {
  const entries = [...nativeEntries('arm64-v8a'), ...nativeEntries('armeabi-v7a')];
  expect(() => verifyApkLibraries(entries, 'universal')).not.toThrow();
  expect(() => verifyApkLibraries([...entries, 'lib/x86/libhermes.so'], 'universal')).toThrow(/unsupported/);
  expect(() => verifyApkLibraries(['lib/arm64-v8a/libhermes.so'], 'arm64-v8a')).toThrow(/missing required/);
});

const version = { versionName: '1.23.0', versionCode: 34 };
function metadata(channel = 'bazaar') {
  return { applicationId: 'ir.maliai.app', variantName: `${channel}Release`, elements: [undefined, 'arm64-v8a', 'armeabi-v7a'].map(abi => ({
    ...version, filters: abi ? [{ filterType: 'ABI', value: abi }] : [], outputFile: `app-${channel}-${abi ?? 'universal'}-release.apk`,
  })) };
}

it('builds and lints both store variants without publishing or building direct', () => {
  expect(parseArgs(['--channel', 'stores', '--format', 'apk'])).toEqual({ channels: ['bazaar', 'myket'], format: 'apk' });
  expect(gradleTasks(['bazaar', 'myket'], 'apk')).toEqual([':app:assembleBazaarRelease', ':app:lintBazaarRelease', ':app:assembleMyketRelease', ':app:lintMyketRelease']);
  expect(() => parseArgs(['--channel', 'unknown'])).toThrow();
});
it('requires the universal and both ABI APKs for the right store and version', () => {
  expect(apkFiles(metadata(), 'bazaar', version).map(f => f.name)).toEqual(['Polt-bazaar.apk', 'Polt-bazaar-arm64.apk', 'Polt-bazaar-armv7.apk']);
  expect(() => apkFiles(metadata('myket'), 'bazaar', version)).toThrow(/channel/);
  expect(() => apkFiles(metadata(), 'bazaar', { ...version, versionCode: 35 })).toThrow(/Stale/);
  const missing = metadata(); missing.elements.shift();
  expect(() => apkFiles(missing, 'bazaar', version)).toThrow(/universal/);
});
it('refuses traversal paths from build metadata', () => {
  const data = metadata(); data.elements[0].outputFile = '../other-store.apk';
  expect(() => apkFiles(data, 'bazaar', version)).toThrow(/invalid/);
});

describe('release packaging', () => {
  let dir;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'polt-release-test-'));
    spawnSync.mockImplementation((_command, args) => ({ status: 0, stdout: (args[1].includes('universal')
      ? [...nativeEntries('arm64-v8a'), ...nativeEntries('armeabi-v7a')]
      : nativeEntries(args[1].includes('arm64') ? 'arm64-v8a' : 'armeabi-v7a')).join('\n') }));
  });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });
  function fixture(channel) {
    const data = metadata(channel);
    const source = path.join(dir, 'android/app/build/outputs/apk', channel, 'release');
    fs.mkdirSync(source, { recursive: true });
    fs.writeFileSync(path.join(source, 'output-metadata.json'), JSON.stringify(data));
    for (const item of data.elements) fs.writeFileSync(path.join(source, item.outputFile), item.outputFile);
    return source;
  }
  it('keeps store packages out of the direct-download preview', () => {
    fixture('bazaar');
    const out = packageRelease(dir, 'bazaar', 'apk', version);
    const info = JSON.parse(fs.readFileSync(path.join(out, 'artifacts-apk.json'), 'utf8'));
    expect(info.channel).toBe('bazaar');
    expect(info.artifacts).toHaveLength(3);
    expect(info.artifacts[0].sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(fs.existsSync(path.join(dir, 'preview'))).toBe(false);
  });
  it('copies the universal direct APK and writes preview metadata from the build', () => {
    const source = fixture('direct');
    packageRelease(dir, 'direct', 'apk', version);
    expect(fs.readFileSync(path.join(dir, 'preview/mali-ai.apk'), 'utf8')).toBe(fs.readFileSync(path.join(source, 'app-direct-universal-release.apk'), 'utf8'));
    expect(fs.existsSync(path.join(dir, 'preview/mali-ai-armv7.apk'))).toBe(true);
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'preview/build-info.json'), 'utf8'))).toMatchObject({ ...version, channel: 'direct' });
  });
  it('does not produce a partial package when an ABI file is missing', () => {
    const source = fixture('bazaar');
    fs.unlinkSync(path.join(source, 'app-bazaar-armeabi-v7a-release.apk'));
    expect(() => packageRelease(dir, 'bazaar', 'apk', version)).toThrow(/Missing/);
    expect(fs.existsSync(path.join(dir, 'release'))).toBe(false);
  });
  it('packages an AAB without relabelling the existing APK preview', () => {
    fixture('direct');
    packageRelease(dir, 'direct', 'apk', version);
    const infoPath = path.join(dir, 'preview/build-info.json');
    const info = fs.readFileSync(infoPath, 'utf8');
    const source = path.join(dir, 'android/app/build/outputs/bundle/directRelease');
    fs.mkdirSync(source, { recursive: true });
    fs.writeFileSync(path.join(source, 'app-direct-release.aab'), 'bundle');
    packageRelease(dir, 'direct', 'aab', version);
    expect(fs.readFileSync(path.join(dir, 'preview/mali-ai.aab'), 'utf8')).toBe('bundle');
    expect(fs.readFileSync(infoPath, 'utf8')).toBe(info);
  });
  it('rejects inconsistent app versions before invoking Gradle', () => {
    fs.mkdirSync(path.join(dir, 'android/app'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'src/app/config'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'android/app/build.gradle'), 'versionName "1.23.0"\nversionCode 34');
    fs.writeFileSync(path.join(dir, 'src/app/config/version.ts'), "export const APP_VERSION = '1.22.0';");
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ version: '1.23.0' }));
    expect(() => readVersion(dir)).toThrow(/must match/);
  });
  it('rejects a package.json version that lags behind the release', () => {
    fs.mkdirSync(path.join(dir, 'android/app'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'src/app/config'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'android/app/build.gradle'), 'versionName "1.25.0"\nversionCode 36');
    fs.writeFileSync(path.join(dir, 'src/app/config/version.ts'), "export const APP_VERSION = '1.25.0';");
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ version: '0.1.0' }));
    expect(() => readVersion(dir)).toThrow(/must match/);
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ version: '1.25.0' }));
    expect(readVersion(dir)).toEqual({ versionName: '1.25.0', versionCode: 36 });
  });
});
