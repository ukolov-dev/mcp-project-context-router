import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { dirname, join, resolve, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const version = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const output = join(dirname(fileURLToPath(import.meta.url)), 'dist');
const files = readdirSync(output, { recursive: true }).filter(file => file.endsWith('.html'));
assert.equal(files.length, 17, 'Expected root, two landing pages, two release archives and twelve docs');
const decode = value => value.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
for (const file of files) {
  const html = readFileSync(join(output, file), 'utf8');
  assert(!/javascript:|file:\/\/|\/Users\/|\.project-context\/records/i.test(html), `Unsafe output: ${file}`);
  if (file !== 'index.html') {
    const lang = file.split(sep)[0];
    assert(html.includes(`<html lang="${lang}">`), `Wrong locale: ${file}`);
    assert.equal((html.match(/<h1[ >]/g) ?? []).length, 1, `Expected one h1: ${file}`);
    if (file.endsWith(`${sep}index.html`)) {
      assert(html.includes('class="release-link" href="releases.html"'), `Missing release archive: ${file}`);
      assert(html.includes(`mcp-project-context-router-${version}.tgz`), `Wrong install version: ${file}`);
      assert(html.includes('ZCode') && html.includes('DeepSeek Harness'), `Missing supported clients: ${file}`);
      assert.equal((html.match(/class="doc-row"/g) ?? []).length, 6, `Missing documentation entry points: ${file}`);
      assert(html.includes('href="#workflow"') && html.includes('id="workflow"'), `Missing workflow navigation: ${file}`);
      assert(/<img class="route-map" src="..\/assets\/router-map\.svg" [^>]*alt="[^"]+"/.test(html), `Missing localized route map: ${file}`);
      assert(html.includes('href="#demo"') && html.includes('id="demo"'), `Missing example navigation: ${file}`);
      assert(html.includes('src/auth/session.ts') && html.includes('<dl>'), `Missing readable context example: ${file}`);
      for (const [stage, tool] of ['trace', 'checkpoint', 'verify'].entries()) {
        assert(html.includes(`for="stage-${stage}"`) && html.includes(`id="stage-${stage}"`), `Unlabelled stage ${stage}: ${file}`);
        assert(html.includes(`aria-controls="panel-${stage}"`) && html.includes(`id="panel-${stage}"`) && html.includes(`${tool}(`), `Missing ${tool} example: ${file}`);
      }
      assert(html.includes('href="docs/reference.html#autonomous"'), `Missing autonomous profile guide: ${file}`);
      assert(html.includes('JavaScript'), `Missing JavaScript support: ${file}`);
    }
    if (file.endsWith(`${sep}reference.html`)) {
      for (const name of ['orient', 'explore', 'trace', 'remember', 'checkpoint', 'verify', 'review']) {
        assert(html.includes(`<td><code>${name}</code></td>`), `Missing autonomous tool ${name}: ${file}`);
      }
    }
    if (file.endsWith(`${sep}context-pack.html`)) {
      assert(html.includes(`assets/context-pack-${lang}.svg`) && /<img[^>]+alt="[^"]+"/.test(html), `Missing accessible localized diagram: ${file}`);
      for (const field of ['build_context_pack', 'routing.modules', 'playbookDetails', 'exceedsLimit', 'retrieve_project_context']) {
        assert(html.includes(field), `Missing context-pack guidance ${field}: ${file}`);
      }
      const diagram = readFileSync(join(output, 'assets', `context-pack-${lang}.svg`), 'utf8');
      assert(diagram.includes(`lang="${lang}"`) && diagram.includes('<title') && diagram.includes('<desc'), `Missing diagram description: ${file}`);
      assert(!/<script|<foreignObject|https?:|onload=/i.test(diagram.replace('http://www.w3.org/2000/svg', '')), `Unexpected active diagram content: ${file}`);
    }
    if (file.endsWith(`${sep}releases.html`)) {
      assert(html.includes(`id="v${version}" class="release-entry latest"`), `Wrong latest version: ${file}`);
      for (const asset of [`mcp-project-context-router-${version}.tgz`, 'SHA256SUMS']) {
        assert(html.includes(`/releases/download/v${version}/${asset}`), `Missing ${asset}: ${file}`);
      }
      const tags = [...html.matchAll(/<article id="v([\d.]+)"/g)].map(match => match[1]);
      assert.equal(new Set(tags).size, tags.length, `Duplicate release: ${file}`);
      for (const tag of tags) {
        assert(html.includes(`href="#v${tag}"`) && html.includes(`/releases/tag/v${tag}"`), `Missing links for ${tag}: ${file}`);
      }
    }
    const other = lang === 'en' ? 'ru' : 'en';
    const paired = relative(dirname(join(output, file)), join(output, file.replace(lang + sep, other + sep))).split(sep).join('/');
    assert(html.includes(`hreflang="${other}" href="${paired}"`), `Missing matching translation: ${file}`);
  }
  for (const [, raw] of html.matchAll(/(?:href|src)="([^" ]+)"/g)) {
    const value = decode(raw);
    if (/^https:\/\//.test(value)) continue;
    assert(!/^(?:[a-z]+:|\/)/i.test(value), `Unsupported URL: ${value}`);
    const [pathname, fragment] = value.split('#');
    let target = pathname ? resolve(dirname(join(output, file)), decodeURIComponent(pathname)) : join(output, file);
    assert(target.startsWith(output + sep) || target === output, `Link escapes site: ${value}`);
    assert(existsSync(target), `Broken link in ${file}: ${value}`);
    if (statSync(target).isDirectory()) target = join(target, 'index.html');
    assert(existsSync(target), `Missing index: ${value}`);
    if (fragment) assert(readFileSync(target, 'utf8').includes(`id="${decodeURIComponent(fragment)}"`), `Broken anchor: ${file} → ${value}`);
  }
}
console.log(`Checked ${files.length} pages: locale pairs, headings, local assets, links and anchors.`);
