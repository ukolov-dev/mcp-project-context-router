import { mkdirSync, readFileSync, writeFileSync, cpSync, rmSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Marked } from 'marked';

const source = dirname(fileURLToPath(import.meta.url));
const output = join(source, 'dist');
const repo = 'https://github.com/ukolov-dev/mcp-project-context-router';
const version = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const notes = JSON.parse(readFileSync(join(source, 'content/releases.json'), 'utf8'));
const changelog = readFileSync(join(source, '../CHANGELOG.md'), 'utf8');
const releases = [...changelog.matchAll(/^## \[(\d+\.\d+\.\d+)\] - (\d{4}-\d{2}-\d{2})$/gm)]
  .map(([, tag, date]) => ({ tag, date }));
if (releases[0]?.tag !== version) throw new Error(`Expected ${version} at the top of CHANGELOG.md`);
const packageUrl = `${repo}/releases/download/v${version}/mcp-project-context-router-${version}.tgz`;
const pages = ['quickstart', 'configuration', 'context-pack', 'workflow', 'reference', 'upgrading'];
const text = {
  en: { docs: 'Documentation', topics: ['Quick start', 'Project configuration', 'Context packs', 'Agent workflow', 'Tools and records', 'Upgrading and troubleshooting'],
    title: 'Project memory<br><span>for coding agents.</span>', map: 'Code, decisions and tests connect through Router to the CLI and MCP server.', demo: 'See an example', intro: 'Give your agent the decisions behind the code, the last checkpoint and the tests that still need to run. A local CLI and MCP server, backed by files in your repository.', start: 'Get started', seeWorkflow: 'Choose a profile', releaseNotes: 'Release notes', latest: 'Latest release', download: 'Download .tgz', history: 'All versions', upgrade: 'How to upgrade',
    illustration: 'Example · autonomous', problem: 'Why am I signed out after 15 minutes?', phase: 'Inspect a stage of the example',
    panels: [
      ['Sources', 'trace({ symbol: "isExpired" })', [['Linked decision', 'Sign out after 30 minutes of inactivity.'], ['Source file', 'src/auth/session.ts'], ['What the agent finds', 'The code uses 15 minutes.']]],
      ['Resume', 'checkpoint({ runId: "RUN-42" })', [['Last session', 'Updated the timeout to 30 minutes.'], ['Next step', 'Test expiry at exactly 30 minutes.'], ['Open question', 'Does activity reset the timer?']]],
      ['Checks', 'verify({ runId: "RUN-42" })', [['Recorded check', 'npm test'], ['Evidence', 'stale'], ['Next step', 'The code changed. Run the tests again and record the new results.']]],
    ],
    workflow: 'Which profile fits your task?',
    profiles: [['core', 'Default', 'Start a task', 'Read the project map, collect relevant files and define the checks your change needs.', 'Explore context packs'], ['autonomous', 'Opt-in', 'Resume a longer task', 'Trace linked decisions, read a checkpoint and check the latest evidence. Use the CLI or another role for approval.', 'Meet the seven tools']],
    local: 'Markdown & YAML in Git · Rebuildable SQLite index', languages: 'Source languages',
    install: 'Try it in your repository.', installIntro: 'Use Node.js 22.13+ and npm in a Git repository with package.json. Replace src with your source directory. Connect your MCP client separately.', guide: 'Connect your agent',
    explore: 'Find your next step.', topicDescriptions: ['Install and connect an MCP client.','Choose modules, stacks and verification commands.','Follow the diagram, try a request and read the result.','Tasks, context packs, skills and hooks.','Understand tools and durable project memory.','Update safely and check your configuration.'],
    copy: 'Copy', copied: 'Copied', failed: 'Select and copy the code manually', skip: 'Skip to content', toc: 'On this page', next: 'Next', source: 'Edit this page', overview: 'Project overview' },
  ru: { docs: 'Документация', topics: ['Быстрый старт', 'Настройка проекта', 'Пакет контекста', 'Работа с агентом', 'Инструменты и записи', 'Обновление и диагностика'],
    title: 'Память проекта<br><span>для ИИ-агентов.</span>', map: 'Router связывает код, решения команды и тесты с CLI и MCP-сервером.', demo: 'Пример работы', intro: 'Агент видит, почему код устроен именно так, где остановилась работа и какие тесты пора повторить. Локальные CLI и MCP-сервер читают файлы вашего репозитория.', start: 'Быстрый старт', seeWorkflow: 'Выбрать профиль', releaseNotes: 'Что нового', latest: 'Последний релиз', download: 'Скачать .tgz', history: 'Все версии', upgrade: 'Как обновиться',
    illustration: 'Пример · autonomous', problem: 'Почему через 15 минут нужно снова входить?', phase: 'Выберите этап примера',
    panels: [
      ['Источники', 'trace({ symbol: "isExpired" })', [['Решение команды', 'Завершать сеанс после 30 минут бездействия.'], ['Связанный файл', 'src/auth/session.ts'], ['Что нашёл агент', 'В коде задан порог в 15 минут.']]],
      ['Продолжение', 'checkpoint({ runId: "RUN-42" })', [['Прошлая сессия', 'Порог изменили на 30 минут.'], ['Следующий шаг', 'Проверить истечение сеанса ровно на 30-й минуте.'], ['Открытый вопрос', 'Сбрасывает ли активность таймер?']]],
      ['Проверки', 'verify({ runId: "RUN-42" })', [['Записанная проверка', 'npm test'], ['Статус результата', 'stale'], ['Следующий шаг', 'Код изменился. Повторите тесты и сохраните новые результаты.']]],
    ],
    workflow: 'Какой профиль выбрать?',
    profiles: [['core', 'По умолчанию', 'Начать задачу', 'Изучите карту проекта, соберите нужные файлы и определите, как проверить изменения.', 'Как собрать контекст'], ['autonomous', 'По выбору', 'Продолжить работу', 'Найдите связанные решения, прочитайте контрольную точку и проверьте актуальность тестов. Для приёмки нужен CLI или другая роль.', 'Семь инструментов профиля']],
    local: 'Markdown и YAML в Git · Пересоздаваемый индекс SQLite', languages: 'Языки исходников',
    install: 'Попробуйте в своём проекте.', installIntro: 'Нужны Node.js 22.13+, npm и Git-репозиторий с package.json. Замените src на путь к исходникам. MCP-клиент подключается отдельно.', guide: 'Подключить агента',
    explore: 'Выберите следующий шаг.', topicDescriptions: ['Установка и подключение MCP-клиента.','Модули, стеки и команды проверки.','Схема сборки, примеры запросов и разбор ответа.','Задачи, пакеты контекста, skills и хуки.','Инструменты и долговечная память проекта.','Безопасное обновление и диагностика конфигурации.'],
    copy: 'Копировать', copied: 'Скопировано', failed: 'Выделите и скопируйте код вручную', skip: 'Перейти к содержимому', toc: 'На этой странице', next: 'Далее', source: 'Редактировать страницу', overview: 'О проекте' },
};
const escape = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]);
const arrow = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>';
const copyIcon = '<svg aria-hidden="true" viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h3"/></svg>';
const href = (from, to) => posix.relative(posix.dirname(from), to) || 'index.html';
const code = (body, lang, label='') => `<div class="code-block">${label ? `<div class="code-label">${escape(label)}</div>` : ''}<button class="copy" type="button" aria-label="${text[lang].copy}">${copyIcon}<span>${text[lang].copy}</span></button><pre><code>${escape(body)}</code></pre></div>`;
function shell(lang, file, title, body, description) {
  const t = text[lang], other = lang === 'en' ? 'ru' : 'en';
  const paired = file.replace(new RegExp(`^${lang}/`), `${other}/`);
  const releaseLink = `<a href="${href(file, `${lang}/releases.html`)}">${t.releaseNotes}</a>`;
  const header = `<header class="header"><div class="header-inner"><a class="brand" href="${href(file, `${lang}/index.html`)}">Project Context Router</a><nav aria-label="${t.docs}"><a href="${href(file, `${lang}/docs/quickstart.html`)}">${t.docs}</a>${releaseLink}<a href="${repo}">GitHub</a><div class="languages" aria-label="Language"><a lang="en" hreflang="en" ${lang === 'en' ? 'aria-current="page"' : ''} href="${href(file, file.replace(/^ru\//, 'en/'))}">EN</a><span aria-hidden="true">/</span><a lang="ru" hreflang="ru" ${lang === 'ru' ? 'aria-current="page"' : ''} href="${href(file, file.replace(/^en\//, 'ru/'))}">RU</a></div></nav></div></header>`;
  const footer = `<footer class="footer"><a class="brand" href="${href(file, `${lang}/index.html`)}">Project Context Router</a><div><a href="${href(file, `${lang}/docs/quickstart.html`)}">${t.docs}</a>${releaseLink}<a href="${repo}">GitHub</a><a lang="en" href="${href(file, file.replace(/^ru\//,'en/'))}">English</a><a lang="ru" href="${href(file, file.replace(/^en\//,'ru/'))}">Русский</a></div></footer>`;
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(title)} · Project Context Router</title><meta name="description" content="${escape(description)}"><link rel="alternate" hreflang="${other}" href="${href(file,paired)}"><link rel="stylesheet" href="${href(file,'assets/site.css')}"><link rel="icon" href="${href(file,'assets/favicon.svg')}"><script src="${href(file,'assets/site.js')}" defer></script></head><body data-copy="${t.copy}" data-copied="${t.copied}" data-copy-failed="${t.failed}"><a class="skip" href="#content">${t.skip}</a>${header}${body}${footer}<span class="sr-only" role="status" aria-live="polite" id="copy-status"></span></body></html>`;
}
function home(lang) {
  const t=text[lang], file=`${lang}/index.html`;
  const clients = Object.entries({ Codex: 'codex', OpenCode: 'opencode', ZCode: 'zcode', 'DeepSeek Harness': 'deepseek-harness' })
    .map(([name, slug]) => `<a href="${repo}/blob/main/docs/install/${slug}${lang === 'ru' && slug !== 'codex' ? '.ru' : ''}.md">${name}</a>`).join(' · ');
  const example = `<section class="preview" id="demo" aria-labelledby="problem">
    <div><p class="preview-caption">${t.illustration}</p><h2 id="problem">${t.problem}</h2><a class="profile-link" href="#workflow">${t.seeWorkflow}${arrow}</a></div>
    <fieldset><legend class="sr-only">${t.phase}</legend>
      ${t.panels.map(([label, call, rows], i) => `
        <input class="sr-only" type="radio" name="stage" id="stage-${i}" ${i === 0 ? 'checked' : ''} aria-controls="panel-${i}">
        <label for="stage-${i}">${label}</label>
        <div class="stage" id="panel-${i}" role="region" aria-label="${label}">
          <code class="call">${escape(call)}</code>
          <dl>${rows.map(([key, value]) => `<div><dt>${key}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl>
        </div>`).join('')}
    </fieldset></section>`;
  const profiles = t.profiles.map(([name, status, title, intro, link]) => `
    <article><p class="profile-name"><code>${name}</code> ${status}</p>
      <h3>${title}</h3><p>${intro}</p>
      <a href="docs/${name === 'core' ? 'context-pack.html' : 'reference.html#autonomous'}">${link}${arrow}</a>
    </article>`).join('');
  // Display wraps the command visually; copy remains a valid single shell line.
  const commands=`npm install --save-dev --save-exact ${packageUrl}\nnpx project-context init --name "Example Project" --module app:src\nnpx project-context index\nnpx project-context doctor --json`;
  const body=`<main id="content" tabindex="-1" class="home">
    <section class="hero"><div><a class="release-link" href="releases.html">v${escape(version)} · ${t.releaseNotes}${arrow}</a><h1>${t.title}</h1><p class="hero-intro">${t.intro}</p><div class="actions"><a class="button" href="#install">${t.start}${arrow}</a><a class="text-action" href="#demo">${t.demo}${arrow}</a></div><p class="clients">${clients}</p></div>
      <img class="route-map" src="../assets/router-map.svg" width="660" height="480" alt="${t.map}">
    </section>
    <div class="stacks"><p>${t.local}</p><p aria-label="${t.languages}">TypeScript / JavaScript · Java · C# · Python · Go · Rust · Markdown</p></div>
    ${example}
    <section class="workflow" id="workflow"><h2>${t.workflow}</h2><div class="profiles">${profiles}</div></section>
    <section class="getting-started" id="install"><div><h2>${t.install}</h2><p>${t.installIntro}</p><a class="guide-link" href="docs/quickstart.html">${t.guide}${arrow}</a></div>${code(commands,lang,'bash')}</section>
    <section class="explore"><h2>${t.explore}</h2><nav aria-label="${t.docs}">${pages.map((page,i)=>`<a class="doc-row" href="docs/${page}.html"><span class="number" aria-hidden="true">0${i+1}</span><span class="doc-title">${t.topics[i]}${arrow}</span><span class="doc-description">${t.topicDescriptions[i]}</span></a>`).join('')}</nav></section>
  </main>`;
  return shell(lang,file,t.overview,body,t.intro);
}
function releaseArchive(lang) {
  const t = text[lang];
  const format = new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeZone: 'UTC' });
  const navigation = releases.map(({ tag }) => `<a href="#v${tag}">v${tag}</a>`).join('');
  const entries = releases.map(({ tag, date }) => {
    const entry = notes[tag]?.[lang];
    if (!Array.isArray(entry) || entry.length < 2 || entry.some(line => typeof line !== 'string' || !line.trim())) {
      throw new Error(`Missing ${lang} release notes for ${tag} in site/content/releases.json`);
    }
    const [title, ...changes] = entry;
    const latest = tag === version;
    const actions = latest ? `<a class="button" href="${packageUrl}">${t.download}</a>
      <a href="${repo}/releases/download/v${version}/SHA256SUMS">SHA256SUMS</a>
      <a href="docs/upgrading.html">${t.upgrade}</a>` : '';
    return `<article id="v${tag}" class="release-entry${latest ? ' latest' : ''}">
      <div class="release-meta"><a href="#v${tag}">v${tag}</a>
        <time datetime="${date}">${format.format(new Date(date))}</time>${latest ? `<strong>${t.latest}</strong>` : ''}</div>
      <h2>${escape(title)}</h2>
      ${changes.map(line => `<p>${escape(line)}</p>`).join('')}
      <div class="release-actions">${actions}<a href="${repo}/releases/tag/v${tag}">GitHub ↗</a></div>
    </article>`;
  }).join('');
  const body = `<main id="content" tabindex="-1" class="archive">
    <h1>${t.releaseNotes}</h1>
    <nav aria-label="${t.history}"><h2>${t.history}</h2>${navigation}</nav>
    <div>${entries}</div></main>`;
  return shell(lang, `${lang}/releases.html`, t.releaseNotes, body, notes[version][lang][0]);
}
function document(lang,id,index) {
  const t=text[lang], file=`${lang}/docs/${id}.html`;
  const md=readFileSync(join(source,'content',lang,`${id}.md`),'utf8');
  const headings=[]; const ids=new Map();
  const marked=new Marked({ renderer: {
    heading({ tokens, depth }) {
      const label=this.parser.parseInline(tokens);
      const base=label.replace(/<[^>]+>/g,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-|-$/g,'');
      const occurrence=ids.get(base)??0;ids.set(base,occurrence+1);const anchor=occurrence ? `${base}-${occurrence}` : base;
      if(depth===2)headings.push({label,anchor});
      return `<h${depth} id="${escape(anchor)}">${label}</h${depth}>`;
    },
    code({text: body}) { return code(body,lang); },
    html({text: raw}) { return escape(raw); },
  }});
  const article=marked.parse(md);
  const sidebar=`<aside class="sidebar"><nav aria-label="${t.docs}"><h2>${t.docs}</h2>${pages.map((page,i)=>`<a ${page===id ? 'aria-current="page"' : ''} href="${page}.html">${t.topics[i]}</a>`).join('')}</nav></aside>`;
  const toc=`<aside class="toc"><nav aria-label="${t.toc}"><p>${t.toc}</p>${headings.map(h=>`<a href="#${escape(h.anchor)}">${h.label}</a>`).join('')}</nav></aside>`;
  const next=index<pages.length-1 ? `<a class="next" href="${pages[index+1]}.html">${t.next}: ${t.topics[index+1]}${arrow}</a>` : `<a class="next" href="../index.html">${t.overview}${arrow}</a>`;
  return shell(lang,file,t.topics[index],`<main id="content" tabindex="-1" class="docs-layout">${sidebar}<article class="article">${article}<div class="article-bottom"><a href="${repo}/blob/main/site/content/${lang}/${id}.md">${t.source}</a>${next}</div></article>${toc}</main>`,`${t.topics[index]} — Project Context Router`);
}
rmSync(output,{recursive:true,force:true});mkdirSync(output,{recursive:true});cpSync(join(source,'assets'),join(output,'assets'),{recursive:true});
cpSync(join(source, '../docs/router-map.svg'), join(output, 'assets/router-map.svg'));
for(const lang of ['en','ru']) {
  mkdirSync(join(output,lang,'docs'),{recursive:true});writeFileSync(join(output,lang,'index.html'),home(lang));
  writeFileSync(join(output,lang,'releases.html'),releaseArchive(lang));
  for(const [index,id] of pages.entries())writeFileSync(join(output,lang,'docs',`${id}.html`),document(lang,id,index));
}
writeFileSync(join(output,'index.html'),'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Project Context Router</title><meta http-equiv="refresh" content="0;url=en/"></head><body><a href="en/">English</a> · <a href="ru/">Русский</a></body></html>');
writeFileSync(join(output,'.nojekyll'),'');
console.log(`Built 2 landing pages, 2 release archives and ${pages.length * 2} localized documentation pages in site/dist.`);
